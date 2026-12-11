/**
 * Mobile auth session (M7.7a, ADR-008 §1): bearer tokens straight to the backend.
 * Pure TypeScript, no React Native imports, so tests run without a device.
 *
 * - The refresh token lives only in `TokenStorage` (SecureStore on device); the
 *   access token lives only in memory.
 * - One refresh at a time (single-flight): the backend revokes every session of the
 *   user when a rotated refresh token is reused after 10 s (docs/api/api.md A.2).
 * - Nothing here logs: no token, password or auth body ever reaches the console (R19).
 */
import { fetchWithTimeout, isAbortError } from '../api/timeout';
import {
  parseErrorEnvelope,
  parseTokenResponse,
  type AcceptedDocument,
  type AuthTokens,
} from '../api/auth-contract';

export const REFRESH_STORAGE_KEY = 'hsk.auth.refresh';
const API_PREFIX = '/api/v1';
const PROACTIVE_REFRESH_MS = 2 * 60 * 1000;

export interface TokenStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export type SessionStatus = 'unknown' | 'signed-out' | 'signed-in' | 'expired';
export type RestoreResult = 'signed-in' | 'signed-out' | 'unavailable';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    /** Backend `error.message`; only matched against fixed strings, never shown or logged. */
    readonly serverMessage: string | null = null,
  ) {
    super(`Request failed with status ${status}`);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  constructor() {
    super('Network request failed');
    this.name = 'NetworkError';
  }
}

/** Refresh answered 401: the session is over and storage has been cleared. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Session expired');
    this.name = 'SessionExpiredError';
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface AuthSessionOptions {
  baseUrl: string;
  fetchFn: FetchFn;
  storage: TokenStorage;
  now?: () => number;
}

export interface AuthSession {
  getStatus(): SessionStatus;
  subscribe(listener: () => void): () => void;
  restore(): Promise<RestoreResult>;
  login(input: { email: string; password: string }): Promise<void>;
  register(input: {
    email: string;
    password: string;
    acceptedDocuments?: AcceptedDocument[];
  }): Promise<void>;
  /** Authenticated request to `/api/v1<path>`; 401 → one refresh, one retry. */
  request(path: string, init?: RequestInit): Promise<Response>;
  logout(): Promise<void>;
  /**
   * M2.1e (Q452): asks the server for a Google/Facebook sign-in page to open
   * in the system browser. The binding secret stays in memory (never in a URL).
   * Optional so test doubles need not implement it.
   */
  beginOAuth?(input: {
    provider: OAuthProvider;
    intent: 'signin' | 'signup';
    returnUrl: string;
    acceptedDocuments?: AcceptedDocument[];
  }): Promise<string>;
  /** Trades the one-time code from the deep link, plus the binding, for a session. */
  completeOAuth?(handoffCode: string): Promise<void>;
}

export type OAuthProvider = 'google' | 'facebook';

/** `exp` of a JWT in ms. The signature is not verified: only the server trusts it. */
function readJwtExpiryMs(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    if (typeof claims === 'object' && claims !== null && 'exp' in claims) {
      return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
    }
    return null;
  } catch {
    return null;
  }
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function createAuthSession({
  baseUrl,
  fetchFn,
  storage,
  now = Date.now,
}: AuthSessionOptions): AuthSession {
  let status: SessionStatus = 'unknown';
  let accessToken: string | null = null;
  let refreshInFlight: Promise<string> | null = null;
  // Bumped by sign-in and logout: a refresh started before it must not write its tokens.
  let generation = 0;
  // M2.1e: the secret of the pending Google/Facebook sign-in, memory only.
  let oauthBinding: string | null = null;
  const listeners = new Set<() => void>();

  function setStatus(next: SessionStatus) {
    if (status === next) return;
    status = next;
    for (const listener of listeners) listener();
  }

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchWithTimeout(fetchFn, `${baseUrl}${API_PREFIX}${path}`, init);
    } catch {
      throw new NetworkError();
    }
  }

  async function toApiError(response: Response): Promise<ApiError> {
    const body: unknown = await response.json().catch((error: unknown) => {
      if (isAbortError(error)) throw new NetworkError();
      return null;
    });
    const error = parseErrorEnvelope(body);
    return new ApiError(response.status, error?.code ?? null, error?.message ?? null);
  }

  async function postJson(path: string, body: unknown): Promise<Response> {
    return send(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function acceptTokens(response: Response, startedAt: number): Promise<string> {
    const raw: unknown = await response.json().catch((error: unknown) => {
      throw isAbortError(error) ? new NetworkError() : error;
    });
    const tokens: AuthTokens = parseTokenResponse(raw);
    if (startedAt !== generation) throw new SessionExpiredError();
    await storage.setItem(
      REFRESH_STORAGE_KEY,
      JSON.stringify({
        refreshToken: tokens.refreshToken,
        refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      }),
    );
    accessToken = tokens.accessToken;
    return tokens.accessToken;
  }

  async function clearLocal(): Promise<void> {
    accessToken = null;
    // A keychain that refuses the delete must not keep the session alive, now or at the next start:
    // the token is then overwritten with nothing, which `readStoredRefreshToken` reads as no token.
    await storage.deleteItem(REFRESH_STORAGE_KEY).catch(() => storage.setItem(REFRESH_STORAGE_KEY, '').catch(() => undefined));
  }

  async function readStoredRefreshToken(): Promise<string | null> {
    const raw = await storage.getItem(REFRESH_STORAGE_KEY);
    if (!raw) return null;
    try {
      const value: unknown = JSON.parse(raw);
      if (
        typeof value === 'object' &&
        value !== null &&
        'refreshToken' in value &&
        typeof value.refreshToken === 'string'
      ) {
        return value.refreshToken;
      }
    } catch {
      // Corrupt entry: treated like no session below.
    }
    return null;
  }

  async function doRefresh(): Promise<string> {
    const startedAt = generation;
    const refreshToken = await readStoredRefreshToken();
    if (!refreshToken) {
      await clearLocal();
      throw new SessionExpiredError();
    }
    const response = await postJson('/auth/refresh', { refreshToken });
    if (response.status === 401) {
      // Every 401 of refresh is the same "Invalid refresh token": the session is gone,
      // unless a sign-in meanwhile stored a new token (compare before clearing).
      if ((await readStoredRefreshToken()) === refreshToken) await clearLocal();
      throw new SessionExpiredError();
    }
    if (!response.ok) throw await toApiError(response);
    return acceptTokens(response, startedAt);
  }

  /** Single-flight: every caller during a refresh shares the same promise. */
  function refresh(): Promise<string> {
    refreshInFlight ??= doRefresh().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  function needsRefresh(token: string | null): boolean {
    if (!token) return true;
    const expiry = readJwtExpiryMs(token);
    return expiry === null || expiry - now() < PROACTIVE_REFRESH_MS;
  }

  async function validAccessToken(): Promise<string> {
    if (refreshInFlight) return refreshInFlight;
    if (!needsRefresh(accessToken)) return accessToken as string;
    try {
      return await refresh();
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        // Before restore finished there is no session to "expire": go to welcome instead.
        setStatus(status === 'signed-in' ? 'expired' : 'signed-out');
      }
      throw error;
    }
  }

  function withBearer(init: RequestInit, token: string): RequestInit {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${token}`);
    // The AI chat asks for an event stream; everything else reads JSON.
    if (!headers.has('accept')) headers.set('accept', 'application/json');
    return { ...init, headers };
  }

  async function signIn(path: string, body: unknown): Promise<void> {
    generation += 1;
    const startedAt = generation;
    const response = await postJson(path, body);
    if (response.status !== 201) throw await toApiError(response);
    await acceptTokens(response, startedAt);
    setStatus('signed-in');
  }

  return {
    getStatus: () => status,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async restore() {
      const startedAt = generation;
      if (!(await readStoredRefreshToken())) {
        await clearLocal();
        setStatus('signed-out');
        return 'signed-out';
      }
      try {
        await refresh();
        setStatus('signed-in');
        return 'signed-in';
      } catch (error) {
        // A sign-in or logout during restore has decided the status already.
        if (startedAt !== generation) return status === 'signed-in' ? 'signed-in' : 'signed-out';
        if (error instanceof SessionExpiredError) {
          setStatus('signed-out');
          return 'signed-out';
        }
        return 'unavailable';
      }
    },

    login: ({ email, password }) =>
      signIn('/auth/login', { email: normalizeEmail(email), password }),

    async beginOAuth({ provider, intent, returnUrl, acceptedDocuments }) {
      const response = await postJson(`/auth/oauth/${provider}/authorize`, {
        intent,
        client: 'mobile',
        returnUrl,
        ...(intent === 'signup' ? { acceptedDocuments: acceptedDocuments ?? [] } : {}),
      });
      if (response.status !== 200) throw await toApiError(response);
      const body = (await response.json().catch(() => null)) as {
        data?: { authorizationUrl?: unknown; binding?: unknown };
      } | null;
      const url = body?.data?.authorizationUrl;
      const binding = body?.data?.binding;
      if (typeof url !== 'string' || typeof binding !== 'string' || !/^https?:\/\//.test(url)) {
        throw new ApiError(response.status, 'OAUTH_PROVIDER_ERROR');
      }
      oauthBinding = binding;
      return url;
    },

    async completeOAuth(handoffCode) {
      const binding = oauthBinding;
      // One try per sign-in: a second deep link (or one the app did not start) is refused.
      oauthBinding = null;
      if (!binding) throw new ApiError(400, 'OAUTH_HANDOFF_INVALID');
      await signIn('/auth/oauth/mobile/exchange', { handoffCode, binding });
    },

    register: ({ email, password, acceptedDocuments }) =>
      signIn('/auth/register', {
        email: normalizeEmail(email),
        password,
        ...(acceptedDocuments && acceptedDocuments.length > 0 ? { acceptedDocuments } : {}),
      }),

    async request(path, init = {}) {
      if (status !== 'signed-in' && status !== 'unknown') {
        throw new ApiError(401, 'UNAUTHORIZED');
      }
      let token: string;
      try {
        token = await validAccessToken();
      } catch (error) {
        if (error instanceof SessionExpiredError) throw new ApiError(401, 'UNAUTHORIZED');
        throw error;
      }
      const first = await send(path, withBearer(init, token));
      if (first.status !== 401) return first;

      // Another caller may already have rotated the token; only refresh if not.
      let retryToken: string;
      try {
        retryToken = accessToken && accessToken !== token ? accessToken : await refresh();
      } catch (error) {
        if (error instanceof SessionExpiredError) {
          setStatus('expired');
          return first;
        }
        throw error;
      }
      return send(path, withBearer(init, retryToken));
    },

    async logout() {
      generation += 1;
      try {
        if (accessToken) {
          await send('/auth/logout', withBearer({ method: 'POST' }, accessToken));
        }
      } catch {
        // Logout must end the local session even offline; the server copy expires.
      } finally {
        await clearLocal();
        setStatus('signed-out');
      }
    },
  };
}
