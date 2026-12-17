/** A tiny in-memory account server for the Hồ sơ tests (api.md A.2, A.3, A.3b shapes). */
import { createAuthSession, type AuthSession, type TokenStorage } from '../src/auth/session';
import { fail, meta, ok } from './review-fixtures';

export { fail, meta, ok };

export const EMAIL = 'hoc.vien@hanlo.vn';
export const PASSWORD = 'mat-khau-hien-tai-9';

export const ME = '/auth/me';
export const HOME = '/learning/home';
export const CONSENTS = '/users/me/consents';
export const EXPORTS = '/users/me/data-exports';
export const DELETION = '/users/me/deletion-request';
export const consentPath = (type: string) => `${CONSENTS}/optional/${type}`;

export const exportItem = (id: number, over: object = {}) => ({
  id,
  status: 'requested',
  createdAt: '2026-12-07T02:00:00.000Z',
  completedAt: null,
  outputExpiresAt: null,
  downloadable: false,
  ...over,
});

const OPTIONAL = ['analytics', 'marketing', 'pronunciation'] as const;
export type ProfileCall = { method: string; path: string; body: unknown };
type Reply = Response | Error | Promise<Response> | undefined;
type Goal = { reminderEnabled: boolean; reminderTime: string | null; dailyMinutes: number };
type Seed = { name?: string | null; analytics?: boolean; marketing?: boolean; pronunciation?: boolean; exports?: ReturnType<typeof exportItem>[]; placement?: boolean; goal?: Goal | null };

/** GET /onboarding/goals/current (UserGoalView). */
export const goalView = (goal: Goal) => ({
  id: 1,
  targetLevelId: 3,
  targetBand: 3,
  learningPurpose: 'hsk_exam',
  startDate: '2026-12-01',
  targetLevel: { id: 3, code: 'HSK3', name: 'HSK 3', minBand: 3, maxBand: 3 },
  ...goal,
});

/**
 * `route` answers a call or leaves it to the default: an account that keeps what is written to it.
 * Once a deletion is accepted every later call is refused with 401, as the backend revokes the sessions.
 */
export function profileServer(route: (call: ProfileCall) => Reply = () => undefined, seed: Seed = {}) {
  const calls: ProfileCall[] = [];
  const state = {
    analytics: seed.analytics ?? false,
    marketing: seed.marketing ?? false,
    pronunciation: seed.pronunciation ?? false,
    exports: seed.exports ?? [],
    revoked: false,
    goal: seed.goal === undefined ? { reminderEnabled: true, reminderTime: '19:00', dailyMinutes: 15 } : seed.goal,
  };
  const request = jest.fn(async (path: string, init?: RequestInit): Promise<Response> => {
    const call: ProfileCall = {
      method: init?.method ?? 'GET',
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    calls.push(call);
    const given = route(call);
    if (given instanceof Error) throw given;
    if (given) return given;
    if (state.revoked) return fail(401, 'UNAUTHORIZED');
    const at = `${call.method} ${path}`;
    if (at === `GET ${ME}`) return ok({ user: { id: 1, email: EMAIL, role: 'user' } });
    if (at === `GET ${HOME}`) {
      return ok({ nextStep: 'ready', greetingName: seed.name === undefined ? 'Minh Anh' : seed.name, dailyGoal: { targetMinutes: 20, minutesToday: 5 }, streakDays: 3, continueLesson: null, currentCourse: null });
    }
    if (at === 'GET /onboarding/status') {
      return ok({ hasActiveGoal: true, hasActiveLearningPlan: true, hasUsableLearningPlan: true, hasCompletedPlacement: false, placementEnabled: seed.placement ?? true, placementAvailable: true, nextStep: 'ready' });
    }
    if (at === 'GET /onboarding/placements/current' || at === 'GET /onboarding/placements/latest-result') return ok(null);
    if (at === `GET ${CONSENTS}`) {
      const document = { status: 'accepted', version: '1.0', sha256: 'a'.repeat(64), effectiveAt: meta.timestamp, deadline: null };
      return ok({
        documents: [{ type: 'terms', ...document }, { type: 'privacy', ...document }],
        optional: OPTIONAL.map((type) => ({ type, granted: state[type] })),
      });
    }
    const type = OPTIONAL.find((one) => path === consentPath(one));
    if (call.method === 'PUT' && type) {
      state[type] = (call.body as { granted: boolean }).granted;
      return ok({ type, granted: state[type] });
    }
    // M7.3: the goal's reminder (F3, Q468) and the "app reminds" stamp (Q485).
    if (at === 'GET /onboarding/goals/current') return ok(state.goal && goalView(state.goal));
    if (at === 'PUT /onboarding/goals/current/reminder' && state.goal) {
      const sent = call.body as { reminderEnabled: boolean; reminderTime?: string | null };
      state.goal = { ...state.goal, reminderEnabled: sent.reminderEnabled, reminderTime: sent.reminderEnabled ? (sent.reminderTime ?? null) : null };
      return ok(goalView(state.goal));
    }
    if (at === 'PUT /users/me/reminder-device') return ok({ active: (call.body as { active: boolean }).active });
    // An account without the AI chat, as almost every account is (chat-spec §1.3).
    if (at === 'GET /ai/status') return ok({ available: false });
    if (at === `GET ${EXPORTS}`) return ok(state.exports);
    if (at === `POST ${EXPORTS}`) {
      const created = exportItem(state.exports.length + 1);
      state.exports = [created, ...state.exports];
      return ok({ exportId: created.id, status: created.status }, 202);
    }
    if (at === `POST ${DELETION}`) {
      state.revoked = true;
      return ok({ requestId: 1, scheduledAt: '2026-12-14T02:00:00.000Z' }, 202);
    }
    // Q519: an account that sent no report.
    if (at === 'GET /content-reports?page=1&limit=10') {
      return new Response(JSON.stringify({ success: true, data: [], meta: { ...meta, pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } } }));
    }
    throw new Error(`unexpected ${at}`);
  });
  const of = (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path);
  return { request, calls, state, of };
}

/** The session double of the screen tests: signed in, every request goes to `request`. */
export function fakeSession(request: AuthSession['request']): AuthSession {
  return {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(async () => undefined),
    register: jest.fn(async () => undefined),
    request,
    logout: jest.fn(async () => undefined),
  };
}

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

const BASE = 'https://api.test';
const PREFIX = `${BASE}/api/v1`;

/** The real session (tokens, storage, 401 handling) signed in against `server`. */
export async function signedInSession(server: ReturnType<typeof profileServer>) {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const accessToken = `${part({ alg: 'HS256' })}.${part({ sub: 1, exp: Math.floor(Date.now() / 1000) + 900 })}.signature-of-the-access-token`;
  const refreshToken = 'R'.repeat(43);
  const storage = new MemoryStorage();
  const sent: { path: string; authorization: string | null }[] = [];
  const session = createAuthSession({
    baseUrl: BASE,
    storage,
    fetchFn: async (url, init = {}) => {
      const path = url.slice(PREFIX.length);
      sent.push({ path, authorization: new Headers(init.headers).get('authorization') });
      if (path === '/auth/login') return ok({ user: { id: 1, email: EMAIL, role: 'user' }, accessToken, refreshToken, refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z' }, 201);
      if (path === '/auth/refresh') return fail(401, 'UNAUTHORIZED');
      if (path === '/auth/logout') return server.state.revoked ? fail(401, 'UNAUTHORIZED') : new Response(null, { status: 204 });
      return server.request(path, init);
    },
  });
  await session.login({ email: EMAIL, password: PASSWORD });
  return { session, storage, sent, accessToken, refreshToken };
}
