import { afterEach, describe, expect, it, vi } from 'vitest';

import { readSse, SSE_IDLE_MS } from './ai-sse';

const bytes = (text: string) => new TextEncoder().encode(text);

/** A body whose chunks the test pushes; `cancelled` once the reader gives up. */
function pushed() {
  let push!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => void (push = controller),
    cancel,
  });
  return { body, push: (chunk: Uint8Array) => push.enqueue(chunk), cancel };
}

const streamOf = (...chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });

async function all(
  body: ReadableStream<Uint8Array>,
  signal = new AbortController().signal,
) {
  const events = [];
  for await (const event of readSse(body, signal)) events.push(event);
  return events;
}

afterEach(() => void vi.useRealTimers());

describe('readSse', () => {
  it('joins an event split across two chunks', async () => {
    expect(
      await all(
        streamOf(bytes('event: delta\nda'), bytes('ta: {"text":"a"}\n\n')),
      ),
    ).toEqual([{ event: 'delta', data: { text: 'a' } }]);
  });

  it.each(['学', 'ệ'])(
    'keeps %s when its bytes are split across chunks',
    async (char) => {
      const all8 = bytes(`event: delta\ndata: {"text":"${char}"}\n\n`);
      const cut = all8.indexOf(bytes(char)[0]!) + 1;
      expect(await all(streamOf(all8.slice(0, cut), all8.slice(cut)))).toEqual([
        { event: 'delta', data: { text: char } },
      ]);
    },
  );

  it('reads CRLF lines, also when CRLF CRLF is split', async () => {
    expect(
      await all(
        streamOf(
          bytes('event: done\r\ndata: {"refused":false}\r\n\r'),
          bytes('\nevent: delta\r\ndata: {"text":"b"}\r\n\r\n'),
        ),
      ),
    ).toEqual([
      { event: 'done', data: { refused: false } },
      { event: 'delta', data: { text: 'b' } },
    ]);
  });

  it('skips comments and unknown events, joins data lines with a newline', async () => {
    expect(
      await all(
        streamOf(
          bytes(': keep-alive\n\nevent: ping\ndata: {}\n\n'),
          bytes('event: delta\n: note\ndata: {"text":\ndata: "c"}\n\n'),
        ),
      ),
    ).toEqual([{ event: 'delta', data: { text: 'c' } }]);
  });

  it('yields two events of one chunk in order', async () => {
    expect(
      await all(
        streamOf(
          bytes(
            'event: meta\ndata: {"conversationId":1}\n\nevent: delta\ndata: {"text":"x"}\n\n',
          ),
        ),
      ),
    ).toEqual([
      { event: 'meta', data: { conversationId: 1 } },
      { event: 'delta', data: { text: 'x' } },
    ]);
  });

  it('ends after 75 s without a byte, the timer restarting at every chunk', async () => {
    vi.useFakeTimers();
    const { body, push, cancel } = pushed();
    const events: unknown[] = [];
    let ended = false;
    void (async () => {
      for await (const event of readSse(body, new AbortController().signal))
        events.push(event);
      ended = true;
    })();
    await vi.advanceTimersByTimeAsync(SSE_IDLE_MS - 1000);
    push(bytes('event: delta\ndata: {"text":"a"}\n\n'));
    await vi.advanceTimersByTimeAsync(SSE_IDLE_MS - 1000);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toEqual([{ event: 'delta', data: { text: 'a' } }]);
    expect(ended).toBe(true);
    expect(cancel).toHaveBeenCalled();
  });

  it('ends at once on abort and cancels the body', async () => {
    const { body, push, cancel } = pushed();
    const controller = new AbortController();
    const events = readSse(body, controller.signal);
    push(bytes('event: delta\ndata: {"text":"a"}\n\n'));
    expect((await events.next()).value).toEqual({
      event: 'delta',
      data: { text: 'a' },
    });
    const next = events.next();
    controller.abort();
    expect(await next).toEqual({ done: true, value: undefined });
    expect(cancel).toHaveBeenCalled();
  });
});
