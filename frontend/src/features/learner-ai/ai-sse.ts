// The chat answer as server-sent events (chat-spec §6.1). Client-safe: no Zod.

/** Mobile `STREAM_IDLE_TIMEOUT_MS`: 75 s without a byte ends the answer. */
export const SSE_IDLE_MS = 75_000;

const EVENTS = new Set(['meta', 'delta', 'citations', 'done', 'error']);

export type SseEvent = { event: string; data: unknown };

function parse(block: string): SseEvent | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith(':')) continue;
    const at = line.indexOf(':');
    const field = at < 0 ? line : line.slice(0, at);
    const value = at < 0 ? '' : line.slice(at + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  return EVENTS.has(event) && data.length > 0
    ? { event, data: JSON.parse(data.join('\n')) as unknown }
    : null;
}

/**
 * The known events of `body`, in order. Ends (never throws) when the body
 * ends, breaks, stays silent for `idleMs` or `signal` aborts; throws only on
 * data that is not JSON. The body is cancelled whenever reading stops.
 */
export async function* readSse(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  idleMs = SSE_IDLE_MS,
): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!signal.aborted) {
      let stop = () => {};
      const quiet = new Promise<null>((resolve) => {
        const end = () => resolve(null);
        const timer = setTimeout(end, idleMs);
        signal.addEventListener('abort', end, { once: true });
        stop = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', end);
        };
      });
      const chunk = await Promise.race([
        reader.read().catch(() => null),
        quiet,
      ]);
      stop();
      if (chunk === null || chunk.done || signal.aborted) return;
      buffer += decoder.decode(chunk.value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const event = parse(block);
        if (event) yield event;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
