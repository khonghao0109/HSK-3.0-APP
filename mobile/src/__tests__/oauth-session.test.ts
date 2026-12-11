import { ApiError, createAuthSession, REFRESH_STORAGE_KEY, type TokenStorage } from '../auth/session';

const BASE = 'https://api.test';
const meta = { requestId: 'r', timestamp: '2026-12-11T10:00:00.000Z' };
const BINDING = 'b'.repeat(43);
const CODE = 'h'.repeat(43);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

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

function setup() {
  const calls: { url: string; body: unknown }[] = [];
  const storage = new MemoryStorage();
  const fetchFn = jest.fn(async (url: string, init: RequestInit = {}) => {
    const body: unknown = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    if (url.endsWith('/authorize')) {
      return json(200, { success: true, data: { authorizationUrl: 'https://accounts.example/auth?state=s', binding: BINDING }, meta });
    }
    if (url.endsWith('/auth/oauth/mobile/exchange')) {
      return json(201, {
        success: true,
        data: {
          user: { id: 1, email: 'a@gmail.com', role: 'user', name: null },
          accessToken: 'x.eyJleHAiOjk5OTk5OTk5OTl9.y',
          refreshToken: 'R'.repeat(43),
          refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
        },
        meta,
      });
    }
    return json(404, { success: false, error: { code: 'NOT_FOUND', message: 'x' }, meta });
  });
  const session = createAuthSession({ baseUrl: BASE, fetchFn, storage });
  return { session, calls, storage };
}

// M2.1e (Q452): the app keeps the binding in memory and trades it once with the deep-link code.
describe('mobile Google/Facebook sign-in session', () => {
  it('asks for a mobile authorization with the return URL and keeps the binding out of the result', async () => {
    const { session, calls } = setup();
    const url = await session.beginOAuth!({ provider: 'google', intent: 'signin', returnUrl: 'hanlo://auth/oauth' });
    expect(url).toBe('https://accounts.example/auth?state=s');
    expect(url).not.toContain(BINDING);
    expect(calls[0]).toEqual({
      url: `${BASE}/api/v1/auth/oauth/google/authorize`,
      body: { intent: 'signin', client: 'mobile', returnUrl: 'hanlo://auth/oauth' },
    });
  });

  it('sign-up sends the accepted documents', async () => {
    const { session, calls } = setup();
    const documents = [{ type: 'terms' as const, version: '1.0', sha256: 'a'.repeat(64) }];
    await session.beginOAuth!({ provider: 'facebook', intent: 'signup', returnUrl: 'hanlo://auth/oauth', acceptedDocuments: documents });
    expect(calls[0].body).toMatchObject({ intent: 'signup', acceptedDocuments: documents });
  });

  it('exchanges the code with the binding once, then refuses a second deep link without a request', async () => {
    const { session, calls, storage } = setup();
    await session.beginOAuth!({ provider: 'google', intent: 'signin', returnUrl: 'hanlo://auth/oauth' });
    await session.completeOAuth!(CODE);
    expect(calls[1]).toEqual({ url: `${BASE}/api/v1/auth/oauth/mobile/exchange`, body: { handoffCode: CODE, binding: BINDING } });
    expect(session.getStatus()).toBe('signed-in');
    expect(storage.items.get(REFRESH_STORAGE_KEY)).toContain('R'.repeat(43));

    await expect(session.completeOAuth!(CODE)).rejects.toEqual(new ApiError(400, 'OAUTH_HANDOFF_INVALID'));
    expect(calls).toHaveLength(2);
  });

  it('refuses a deep link the app never started', async () => {
    const { session, calls } = setup();
    await expect(session.completeOAuth!(CODE)).rejects.toBeInstanceOf(ApiError);
    expect(calls).toHaveLength(0);
  });
});
