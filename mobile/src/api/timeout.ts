/** Requests the network never answers fail after this long (M7.7b-UI: Android hung on "Đang tạo…"). */
export const REQUEST_TIMEOUT_MS = 15_000;
/**
 * An event stream (AI chat) starts with the first word of the answer, and the backend waits up to
 * 60 s for it (`ragTimeoutMs`). Giving up sooner would cost the learner a charged turn (chat-spec §4).
 */
export const STREAM_START_TIMEOUT_MS = 70_000;
/** A stream that has started and then sends nothing for this long is taken to be dead (the backend ends a turn within 60 s). */
export const STREAM_IDLE_TIMEOUT_MS = 75_000;

/** True for the rejection an aborted fetch or body read produces. */
export const isAbortError = (error: unknown) => error instanceof Error && error.name === 'AbortError';

/**
 * `fetchFn` aborted after `REQUEST_TIMEOUT_MS` (`STREAM_START_TIMEOUT_MS` when it asks for an event stream), or earlier when `init.signal` aborts. Both stay
 * armed until the body is read, because fetch resolves on the headers and a body can still stall.
 */
export async function fetchWithTimeout(
  fetchFn: (input: string, init?: RequestInit) => Promise<Response>,
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const giveUp = () => controller.abort();
  const stream = new Headers(init.headers).get('accept')?.includes('text/event-stream');
  const timer = setTimeout(giveUp, stream ? STREAM_START_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
  if (init.signal?.aborted) giveUp();
  else init.signal?.addEventListener('abort', giveUp);
  const clear = () => {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', giveUp);
  };
  try {
    const response = await fetchFn(input, { ...init, signal: controller.signal });
    // An event stream (AI chat) is read for as long as the answer is written: this clock stops at its
    // headers. From there its reader gives up after `STREAM_IDLE_TIMEOUT_MS` without a byte
    // (ai-api `readStream`), and the caller's signal still ends it.
    if (response.headers?.get('content-type')?.includes('text/event-stream')) {
      clearTimeout(timer);
      return response;
    }
    const json = response.json.bind(response);
    const text = response.text?.bind(response);
    response.json = () => json().finally(clear);
    if (text) response.text = () => text().finally(clear);
    return response;
  } catch (error) {
    clear();
    throw error;
  }
}
