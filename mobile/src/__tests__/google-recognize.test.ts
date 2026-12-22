/** M7.5d (Q564): handwriting read by Google's input tools. No real request: `fetch` is mocked throughout. */
import { GOOGLE_HANDWRITING_URL, ONLINE_TIMEOUT_MS, recognizeOnline } from '../handwriting/google-recognize';

const BOX = { width: 358.4, height: 300 };
const STROKES: [number, number][][] = [
  [[20.4, 100.6], [180.2, 99.5]],
  [[100, 20], [100.7, 180.3]],
];
const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const SUCCESS = ['SUCCESS', [['ab12', ['你', '尔', 'ni', '你好', '😀', '你', '玺'], [], { is_html_escaped: false }]]];

let fetched: jest.SpyInstance;
beforeEach(() => {
  fetched = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => reply(SUCCESS));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the request', () => {
  it('posts the rounded strokes and the size of the pad, in the format of the input tools', async () => {
    await recognizeOnline(STROKES, BOX);
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://inputtools.google.com/request?itc=zh-t-i0-handwrit&app=translate');
    expect(url).toBe(GOOGLE_HANDWRITING_URL);
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body));
    expect(body.requests).toHaveLength(1);
    const [one] = body.requests;
    expect(one.language).toBe('zh');
    expect(one.writing_guide).toEqual({ writing_area_width: 358, writing_area_height: 300 });
    expect(one.ink).toEqual([
      [[20, 180], [101, 100]],
      [[100, 101], [20, 180]],
    ]);
    expect(one.max_num_results).toBe(10);
  });

  it('sends nothing that names the learner or the phone: no cookie, no account header, a fixed device', async () => {
    await recognizeOnline(STROKES, BOX);
    const [, init] = fetched.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('omit');
    const headers = Object.keys(init.headers ?? {}).map((name) => name.toLowerCase());
    expect(headers).toEqual(['content-type']);
    const body = JSON.parse(String(init.body));
    expect(Object.keys(body).sort()).toEqual(['api_level', 'app_version', 'device', 'input_type', 'options', 'requests']);
    expect(Object.keys(body.requests[0]).sort()).toEqual(['ink', 'language', 'max_completions', 'max_num_results', 'pre_context', 'writing_guide']);
    await recognizeOnline([[[1, 2]]], { width: 10, height: 10 });
    const second = JSON.parse(String((fetched.mock.calls[1] as [string, RequestInit])[1].body));
    expect(second.device).toBe(body.device);
  });
});

describe('the answer', () => {
  it('keeps single Chinese characters only, once each, in Google\'s order', async () => {
    await expect(recognizeOnline(STROKES, BOX)).resolves.toEqual(['你', '尔', '玺']);
  });

  it('keeps at most 10', async () => {
    const many = Array.from('一二三四五六七八九十百千');
    fetched.mockResolvedValueOnce(reply(['SUCCESS', [['x', many, [], {}]]]));
    await expect(recognizeOnline(STROKES, BOX)).resolves.toEqual(many.slice(0, 10));
  });

  it.each([
    ['a refusal', ['FAILED_TO_PARSE_REQUEST_BODY']],
    ['no result list', ['SUCCESS', []]],
    ['candidates that are not a list', ['SUCCESS', [['x', '你', [], {}]]]],
    ['not an array', { status: 'SUCCESS' }],
    ['no JSON', '<html>blocked</html>'],
  ])('fails on %s', async (_name, body) => {
    fetched.mockResolvedValueOnce(reply(body));
    await expect(recognizeOnline(STROKES, BOX)).rejects.toThrow();
  });

  it('fails on an HTTP error', async () => {
    fetched.mockResolvedValueOnce(reply(SUCCESS, 403));
    await expect(recognizeOnline(STROKES, BOX)).rejects.toThrow();
  });

  it('fails when the network does', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(recognizeOnline(STROKES, BOX)).rejects.toThrow();
  });
});

describe('giving up', () => {
  /** A fetch that only ends when its signal is aborted. */
  const hang = () =>
    fetched.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_done, fail) => init.signal?.addEventListener('abort', () => fail(new Error('aborted')))),
    );

  it(`aborts after ${ONLINE_TIMEOUT_MS} ms`, async () => {
    jest.useFakeTimers();
    hang();
    const result = recognizeOnline(STROKES, BOX);
    const signal = (fetched.mock.calls[0] as [string, RequestInit])[1].signal;
    jest.advanceTimersByTime(ONLINE_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(signal?.aborted).toBe(true);
    await expect(result).rejects.toThrow();
    expect(ONLINE_TIMEOUT_MS).toBe(2500);
  });

  it('fails when the answer comes after the timeout, from a fetch that ignored its signal', async () => {
    jest.useFakeTimers();
    let answer: (response: Response) => void = () => undefined;
    fetched.mockImplementationOnce(() => new Promise<Response>((done) => (answer = done)));
    const result = recognizeOnline(STROKES, BOX);
    jest.advanceTimersByTime(ONLINE_TIMEOUT_MS);
    answer(reply(SUCCESS));
    await expect(result).rejects.toThrow();
  });

  it('aborts when the caller does, and leaves no timer behind', async () => {
    jest.useFakeTimers();
    hang();
    const caller = new AbortController();
    const result = recognizeOnline(STROKES, BOX, caller.signal);
    caller.abort();
    expect((fetched.mock.calls[0] as [string, RequestInit])[1].signal?.aborted).toBe(true);
    await expect(result).rejects.toThrow();
    expect(jest.getTimerCount()).toBe(0);
  });
});
