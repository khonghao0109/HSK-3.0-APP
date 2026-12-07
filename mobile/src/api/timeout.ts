/** Requests the network never answers fail after this long (M7.7b-UI: Android hung on "Đang tạo…"). */
export const REQUEST_TIMEOUT_MS = 15_000;

/** True for the rejection an aborted fetch or body read produces. */
export const isAbortError = (error: unknown) => error instanceof Error && error.name === 'AbortError';

/**
 * `fetchFn` aborted after `REQUEST_TIMEOUT_MS`, or earlier when `init.signal` aborts. Both stay
 * armed until the body is read, because fetch resolves on the headers and a body can still stall.
 */
export async function fetchWithTimeout(
  fetchFn: (input: string, init?: RequestInit) => Promise<Response>,
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const giveUp = () => controller.abort();
  const timer = setTimeout(giveUp, REQUEST_TIMEOUT_MS);
  if (init.signal?.aborted) giveUp();
  else init.signal?.addEventListener('abort', giveUp);
  const clear = () => {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', giveUp);
  };
  try {
    const response = await fetchFn(input, { ...init, signal: controller.signal });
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
