import { requestJson } from '../api/client';
import {
  ApiError,
  createAuthSession,
  NetworkError,
  REFRESH_STORAGE_KEY,
  type TokenStorage,
} from '../auth/session';

const BASE = 'https://api.test';
const NOW = Date.parse('2026-12-02T10:00:00.000Z');
const meta = { requestId: 'r', timestamp: '2026-12-02T10:00:00.000Z' };

function jwt(expSecondsFromNow: number): string {
  const enc = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${enc({ alg: 'HS256' })}.${enc({ sub: 1, exp: Math.floor(NOW / 1000) + expSecondsFromNow })}.sig`;
}

function tokenBody(access: string, refreshChar = 'R') {
  return {
    success: true,
    data: {
      user: { id: 1, email: 'a@b.vn', role: 'user', name: null },
      accessToken: access,
      refreshToken: refreshChar.repeat(43),
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    },
    meta,
  };
}

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

class MemoryStorage implements TokenStorage {
  items = new Map<string, string>();
  async getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  async deleteItem(key: string) {
    this.items.delete(key);
  }
}

type Handler = (url: string, init: RequestInit) => Promise<Response> | Response;

function setup(handler: Handler, storage = new MemoryStorage()) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = jest.fn(async (input: string, init: RequestInit = {}) => {
    calls.push({ url: input, init });
    return handler(input, init);
  });
  const session = createAuthSession({
    baseUrl: BASE,
    fetchFn,
    storage,
    now: () => NOW,
  });
  const count = (path: string) => calls.filter((c) => c.url === BASE + path).length;
  return { session, storage, calls, count };
}

const storedRefresh = (char = 'R') =>
  JSON.stringify({
    refreshToken: char.repeat(43),
    refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
  });

let consoleSpies: jest.SpyInstance[];
beforeEach(() => {
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
    jest.spyOn(console, m).mockImplementation(() => undefined),
  );
});
afterEach(() => {
  // R19: the auth layer never logs tokens, passwords or auth payloads.
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

describe('login and register', () => {
  it('sends a trimmed lower-case email and keeps the access token out of storage', async () => {
    const access = jwt(900);
    const { session, storage, calls } = setup(() => json(201, tokenBody(access)));

    await session.login({ email: '  Learner@Example.VN ', password: 'secret123' });

    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      email: 'learner@example.vn',
      password: 'secret123',
    });
    expect(calls[0].url).toBe(`${BASE}/api/v1/auth/login`);
    expect(session.getStatus()).toBe('signed-in');
    expect([...storage.items.keys()]).toEqual([REFRESH_STORAGE_KEY]);
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh());
    expect(storage.items.get(REFRESH_STORAGE_KEY)).not.toContain(access);
  });

  it('sends acceptedDocuments on register only when given', async () => {
    const { session, calls } = setup(() => json(201, tokenBody(jwt(900))));
    const doc = { type: 'terms' as const, version: 'v1', sha256: 'a'.repeat(64) };

    await session.register({ email: 'A@B.vn', password: 'longpass1' });
    await session.register({
      email: 'A@B.vn',
      password: 'longpass1',
      acceptedDocuments: [doc],
    });

    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      email: 'a@b.vn',
      password: 'longpass1',
    });
    expect(JSON.parse(String(calls[1].init.body)).acceptedDocuments).toEqual([doc]);
  });

  it('turns an error envelope into ApiError with status and code', async () => {
    const { session } = setup(() =>
      json(400, {
        success: false,
        error: { code: 'LEGAL_CONSENT_REQUIRED', message: 'x' },
        meta,
      }),
    );
    await expect(
      session.register({ email: 'a@b.vn', password: 'longpass1' }),
    ).rejects.toMatchObject({ status: 400, code: 'LEGAL_CONSENT_REQUIRED' });
    expect(session.getStatus()).not.toBe('signed-in');
  });

  it('reports a network failure as NetworkError', async () => {
    const { session } = setup(() => {
      throw new TypeError('Network request failed');
    });
    await expect(
      session.login({ email: 'a@b.vn', password: 'secret123' }),
    ).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('refresh', () => {
  it('single-flight: concurrent requests needing a refresh send exactly one POST /auth/refresh', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    const fresh = jwt(900);
    const { session, count, calls } = setup(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        await refreshGate;
        return json(200, tokenBody(fresh, 'N'));
      }
      expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${fresh}`);
      return json(200, { success: true, data: null, meta });
    }, storage);

    const pending = Array.from({ length: 5 }, () => session.request('/auth/me'));
    releaseRefresh();
    const responses = await Promise.all(pending);

    expect(count('/api/v1/auth/refresh')).toBe(1);
    expect(count('/api/v1/auth/me')).toBe(5);
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ refreshToken: 'R'.repeat(43) });
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh('N'));
  });

  it('refreshes proactively when the access token has under 2 minutes left', async () => {
    const { session, count } = setup((url) =>
      url.endsWith('/auth/login')
        ? json(201, tokenBody(jwt(119)))
        : url.endsWith('/auth/refresh')
          ? json(200, tokenBody(jwt(900), 'N'))
          : json(200, { success: true, data: null, meta }),
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    await session.request('/auth/me');
    expect(count('/api/v1/auth/refresh')).toBe(1);
  });

  it('does not refresh while the access token has 2 minutes or more left', async () => {
    const { session, count } = setup((url) =>
      url.endsWith('/auth/login')
        ? json(201, tokenBody(jwt(121)))
        : json(200, { success: true, data: null, meta }),
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    await session.request('/auth/me');
    expect(count('/api/v1/auth/refresh')).toBe(0);
  });

  it('on 401 refreshes once and retries the request once, then stops', async () => {
    const { session, count } = setup((url) =>
      url.endsWith('/auth/login')
        ? json(201, tokenBody(jwt(900)))
        : url.endsWith('/auth/refresh')
          ? json(200, tokenBody(jwt(900), 'N'))
          : json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' }, meta }),
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });

    const response = await session.request('/auth/me');

    expect(response.status).toBe(401);
    expect(count('/api/v1/auth/me')).toBe(2);
    expect(count('/api/v1/auth/refresh')).toBe(1);
  });

  it('refresh 401 clears storage and moves to the expired state', async () => {
    const { session, storage } = setup((url) =>
      url.endsWith('/auth/login')
        ? json(201, tokenBody(jwt(900)))
        : url.endsWith('/auth/refresh')
          ? json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid refresh token' }, meta })
          : json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' }, meta }),
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    const statuses: string[] = [];
    session.subscribe(() => statuses.push(session.getStatus()));

    const response = await session.request('/auth/me');

    expect(response.status).toBe(401);
    expect(storage.items.size).toBe(0);
    expect(session.getStatus()).toBe('expired');
    expect(statuses).toEqual(['expired']);
  });

  it('refresh 401 still moves to the expired state when the stored token cannot be deleted', async () => {
    const storage = new MemoryStorage();
    const { session } = setup(
      (url) =>
        url.endsWith('/auth/login')
          ? json(201, tokenBody(jwt(900)))
          : json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid refresh token' }, meta }),
      storage,
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    jest.spyOn(storage, 'deleteItem').mockRejectedValue(new Error('keychain unavailable'));

    const response = await session.request('/auth/me');

    expect(response.status).toBe(401);
    expect(session.getStatus()).toBe('expired');
  });

  it.each([
    ['a network error', () => {
      throw new TypeError('Network request failed');
    }],
    ['a 503', () => json(503, { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'x' }, meta })],
  ])('keeps the session on %s during refresh and does not retry', async (_label, failRefresh) => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session, count } = setup(
      (url) => (url.endsWith('/auth/refresh') ? failRefresh() : json(200, {})),
      storage,
    );

    await expect(session.request('/auth/me')).rejects.toBeInstanceOf(Error);

    expect(count('/api/v1/auth/refresh')).toBe(1);
    expect(count('/api/v1/auth/me')).toBe(0);
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh());
    expect(session.getStatus()).not.toBe('expired');
  });
});

describe('restore at start-up', () => {
  it('signs in with a stored refresh token', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(() => json(200, tokenBody(jwt(900), 'N')), storage);
    await expect(session.restore()).resolves.toBe('signed-in');
  });

  it('is signed out without a stored token and sends nothing', async () => {
    const { session, calls } = setup(() => json(500, {}));
    await expect(session.restore()).resolves.toBe('signed-out');
    expect(calls).toHaveLength(0);
  });

  it('is signed out (welcome) and cleared when the stored token is refused', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(
      () => json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid refresh token' }, meta }),
      storage,
    );
    await expect(session.restore()).resolves.toBe('signed-out');
    expect(storage.items.size).toBe(0);
  });

  it('keeps the stored token and reports unavailable on a network error', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(() => {
      throw new TypeError('Network request failed');
    }, storage);
    await expect(session.restore()).resolves.toBe('unavailable');
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh());
  });
});

describe('races', () => {
  it('a refresh that lands after logout does not bring the session back', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    let releaseRefresh!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    const { session } = setup(async (url) => {
      if (url.endsWith('/auth/refresh')) {
        await gate;
        return json(200, tokenBody(jwt(900), 'N'));
      }
      return json(200, { success: true, data: null, meta });
    }, storage);

    const pending = session.request('/auth/me').catch((error: unknown) => error);
    await session.logout();
    releaseRefresh();
    await pending;

    expect(storage.items.size).toBe(0);
    expect(session.getStatus()).toBe('signed-out');
    await expect(session.restore()).resolves.toBe('signed-out');
  });

  it('a refused refresh that lands after a new sign-in keeps the new session', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh('O'));
    let releaseRefresh!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    const { session } = setup(async (url) => {
      if (url.endsWith('/auth/refresh')) {
        await gate;
        return json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' }, meta });
      }
      if (url.endsWith('/auth/login')) return json(201, tokenBody(jwt(900), 'N'));
      return json(200, { success: true, data: null, meta });
    }, storage);

    const restoring = session.restore();
    await session.login({ email: 'a@b.vn', password: 'secret12' });
    releaseRefresh();
    await restoring;

    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh('N'));
    expect(session.getStatus()).toBe('signed-in');
    const me = await session.request('/auth/me');
    expect(me.status).toBe(200);
  });

  it('retries with a token another caller already rotated instead of refreshing again', async () => {
    const first = jwt(900);
    const rotated = jwt(901);
    let meCalls = 0;
    let releaseFirstMe!: () => void;
    const firstMeGate = new Promise<void>((resolve) => {
      releaseFirstMe = resolve;
    });
    const { session, count } = setup(async (url, init) => {
      if (url.endsWith('/auth/login')) return json(201, tokenBody(first));
      if (url.endsWith('/auth/refresh')) return json(200, tokenBody(rotated, 'N'));
      meCalls += 1;
      const bearer = new Headers(init.headers).get('authorization');
      if (meCalls === 1) {
        await firstMeGate;
        return json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' }, meta });
      }
      if (bearer === `Bearer ${first}`) {
        return json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' }, meta });
      }
      return json(200, { success: true, data: null, meta });
    });
    await session.login({ email: 'a@b.vn', password: 'secret123' });

    const slow = session.request('/auth/me');
    await session.request('/other'); // 401 → refresh → rotated
    releaseFirstMe();
    const response = await slow;

    expect(response.status).toBe(200);
    expect(count('/api/v1/auth/refresh')).toBe(1);
  });

  it('a refused refresh before restore finished signs the session out', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(
      () => json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid refresh token' }, meta }),
      storage,
    );
    await expect(session.request('/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(session.getStatus()).toBe('signed-out');
  });
});

describe('request headers', () => {
  it('asks for JSON unless the caller asks for something else (the AI chat reads an event stream)', async () => {
    const { session, calls } = setup((url) => (url.endsWith('/auth/login') ? json(201, tokenBody(jwt(900))) : json(200, {})));
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    await session.request('/learning/home');
    await session.request('/ai/chat', { method: 'POST', headers: { Accept: 'text/event-stream' } });
    expect(calls.slice(1).map((call) => new Headers(call.init.headers).get('accept'))).toEqual(['application/json', 'text/event-stream']);
  });
});

describe('logout when the keychain refuses the delete (A2)', () => {
  const signedIn = async (storage: MemoryStorage) => {
    const made = setup((url) => (url.endsWith('/auth/login') ? json(201, tokenBody(jwt(900))) : json(204, undefined)), storage);
    await made.session.login({ email: 'a@b.vn', password: 'secret123' });
    return made;
  };

  it('overwrites the stored token, so the next start of the app finds no session', async () => {
    const storage = new MemoryStorage();
    const { session } = await signedIn(storage);
    jest.spyOn(storage, 'deleteItem').mockRejectedValue(new Error('keychain unavailable'));
    await session.logout();
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe('');

    const next = setup(() => json(500, {}), storage);
    expect(await next.session.restore()).toBe('signed-out');
    expect(next.calls).toHaveLength(0);
  });

  it('still ends the session in memory when the overwrite fails too', async () => {
    const storage = new MemoryStorage();
    const { session, calls } = await signedIn(storage);
    jest.spyOn(storage, 'deleteItem').mockRejectedValue(new Error('keychain unavailable'));
    jest.spyOn(storage, 'setItem').mockRejectedValue(new Error('keychain unavailable'));
    await expect(session.logout()).resolves.toBeUndefined();
    expect(session.getStatus()).toBe('signed-out');
    const before = calls.length;
    await expect(session.request('/learning/home')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(before);
  });
});

describe('logout', () => {
  it('calls POST /auth/logout with the bearer and clears everything', async () => {
    const access = jwt(900);
    const { session, storage, calls } = setup((url) =>
      url.endsWith('/auth/login') ? json(201, tokenBody(access)) : json(204, undefined),
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });

    await session.logout();

    const logout = calls.find((c) => c.url.endsWith('/auth/logout'));
    expect(logout?.init.method).toBe('POST');
    expect(new Headers(logout?.init.headers).get('authorization')).toBe(`Bearer ${access}`);
    expect(storage.items.size).toBe(0);
    expect(session.getStatus()).toBe('signed-out');
  });

  it('clears storage and memory even when logout fails on the network', async () => {
    const { session, storage, count } = setup((url) => {
      if (url.endsWith('/auth/login')) return json(201, tokenBody(jwt(900)));
      throw new TypeError('Network request failed');
    });
    await session.login({ email: 'a@b.vn', password: 'secret123' });

    await session.logout();

    expect(count('/api/v1/auth/logout')).toBe(1);
    expect(storage.items.size).toBe(0);
    expect(session.getStatus()).toBe('signed-out');
    await expect(session.request('/auth/me')).rejects.toBeInstanceOf(ApiError);
  });

  it('ends the session even when the stored refresh token cannot be deleted', async () => {
    const access = jwt(900);
    const storage = new MemoryStorage();
    const { session, calls } = setup(
      (url) => (url.endsWith('/auth/login') ? json(201, tokenBody(access)) : json(204, undefined)),
      storage,
    );
    await session.login({ email: 'a@b.vn', password: 'secret123' });
    jest.spyOn(storage, 'deleteItem').mockRejectedValue(new Error('keychain unavailable'));

    await expect(session.logout()).resolves.toBeUndefined();

    expect(session.getStatus()).toBe('signed-out');
    const sentAtLogout = calls.length;
    await expect(session.request('/auth/me')).rejects.toMatchObject({ name: 'ApiError', status: 401 });
    // The old bearer went out once, on the sign-out itself, and never again.
    expect(calls).toHaveLength(sentAtLogout);
    const withBearer = calls.filter((c) => new Headers(c.init.headers).get('authorization') === `Bearer ${access}`);
    expect(withBearer.map((c) => c.url)).toEqual([`${BASE}/api/v1/auth/logout`]);
  });
});

// M7.7b-UI B: a request the network never answers must fail after 15 s instead of hanging.
describe('request timeout', () => {
  // Never settles unless aborted, like a TCP connection the OS silently drops.
  const hang: Handler = (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('fails login with NetworkError after 15 seconds, not before', async () => {
    const { session } = setup(hang);
    let settled: unknown = 'pending';
    session.login({ email: 'a@b.vn', password: 'secret1' }).catch((e: unknown) => {
      settled = e;
    });
    await jest.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe('pending');
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toBeInstanceOf(NetworkError);
  });

  it('fails register and authenticated requests the same way', async () => {
    const { session } = setup(hang);
    const register = session.register({ email: 'a@b.vn', password: 'longpass1' });
    const assertion = expect(register).rejects.toBeInstanceOf(NetworkError);
    await jest.advanceTimersByTimeAsync(15_000);
    await assertion;
  });

  it('keeps the stored token when the refresh times out (like a network error)', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(hang, storage);
    const restore = session.restore();
    await jest.advanceTimersByTimeAsync(15_000);
    await expect(restore).resolves.toBe('unavailable');
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toBe(storedRefresh());
  });
  // Review: headers arrive, then the body stalls. The timer must stay armed until the body is read.
  const stalledBody: Handler = (_url, init) =>
    Promise.resolve({
      ok: true,
      status: 201,
      json: () =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    } as Response);

  it('fails login with NetworkError when the body stalls after the headers', async () => {
    const { session } = setup(stalledBody);
    const login = session.login({ email: 'a@b.vn', password: 'secret1' });
    const assertion = expect(login).rejects.toBeInstanceOf(NetworkError);
    await jest.advanceTimersByTimeAsync(15_000);
    await assertion;
  });

  it('fails an authenticated JSON read the same way', async () => {
    const storage = new MemoryStorage();
    storage.items.set(REFRESH_STORAGE_KEY, storedRefresh());
    const { session } = setup(stalledBody, storage);
    const assertion = expect(requestJson(session, '/learning/home', (b) => b)).rejects.toBeInstanceOf(NetworkError);
    await jest.advanceTimersByTimeAsync(60_000);
    await assertion;
  });
});
