import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchMock, cookie } = vi.hoisted(() => {
  const fetchMock = vi.fn<typeof fetch>();
  globalThis.fetch = fetchMock;
  return { fetchMock, cookie: { value: 'tok' as string | undefined } };
});

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      name === 'hsk_learner_session' && cookie.value ? cookie : undefined,
  }),
}));
vi.mock('@/lib/config/server-env', () => ({
  serverEnv: {
    LEARNER_SESSION_COOKIE_NAME: 'hsk_learner_session',
    BACKEND_API_URL: 'http://backend.example.test',
    BFF_REQUEST_TIMEOUT_MS: 20,
  },
}));
// React's client build makes `cache` a pass-through; a shared promise stands
// in for the per-render memo of the server build.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <T>(fn: () => Promise<T>) => {
    let memo: Promise<T> | undefined;
    return () => (memo ??= fn());
  },
}));

const meta = { requestId: 'r', timestamp: '2026-12-09T00:00:00Z' };
const status = (data: unknown, code = 200) =>
  Response.json({ success: code === 200, data, meta }, { status: code });
const open = { available: true, tutorEnabled: true, used: 1, limit: 10 };
const available = { ...open, remaining: 9, resetsAt: '2026-12-09T17:00:00Z' };
const neverAnswers: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) =>
    init?.signal?.addEventListener('abort', () => reject(new Error('abort'))),
  );

async function load() {
  return (await import('./ai-status-server')).readAiAvailable;
}

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  cookie.value = 'tok';
});

describe('readAiAvailable', () => {
  it('is true for a valid available status, read with the learner token', async () => {
    fetchMock.mockResolvedValue(status(available));

    await expect((await load())()).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('http://backend.example.test/api/v1/ai/status');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer tok');
  });

  it.each<[string, typeof fetch]>([
    ['not available', async () => status({ available: false })],
    ['a 503', async () => status(null, 503)],
    ['a 403 consent refusal', async () => status(null, 403)],
    ['malformed data', async () => status(open)],
    ['a non-JSON body', async () => new Response('<html>')],
    ['a network failure', () => Promise.reject(new TypeError('failed'))],
    ['a timeout', neverAnswers],
  ])('is false for %s', async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    await expect((await load())()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is false without a session cookie and asks the backend nothing', async () => {
    cookie.value = undefined;
    await expect((await load())()).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shares one backend read between two callers of the same render', async () => {
    fetchMock.mockImplementation(async () => status(available));
    const read = await load();

    await expect(Promise.all([read(), read()])).resolves.toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
