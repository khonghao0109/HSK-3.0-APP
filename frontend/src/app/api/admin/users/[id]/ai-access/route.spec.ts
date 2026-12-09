import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({
  backendRequest: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import { GET, PUT } from './route';

const ORIGIN = 'http://127.0.0.1:3200';
const URL = `${ORIGIN}/api/admin/users/21/ai-access`;
const SESSION_COOKIE = 'hsk_admin_session=test-token';
const BACKEND_PATH = '/api/v1/admin/users/21/ai-access';
const GRANT = {
  granted: true,
  kind: 'internal_test',
  confirmAdultTestAccount: true,
};

function request(
  method: 'GET' | 'PUT',
  options: {
    body?: string;
    origin?: string | null;
    cookie?: string | null;
  } = {},
) {
  const headers = new Headers();
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  const cookie = options.cookie === undefined ? SESSION_COOKIE : options.cookie;
  if (origin !== null) headers.set('origin', origin);
  if (cookie !== null) headers.set('cookie', cookie);
  return new NextRequest(URL, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: options.body }),
  });
}

function put(body: unknown, options: { origin?: string; cookie?: null } = {}) {
  return request('PUT', { ...options, body: JSON.stringify(body) });
}

const params = (id = '21') => ({ params: Promise.resolve({ id }) });

const access = {
  userId: 21,
  granted: true,
  kind: 'internal_test',
  grantedAt: '2026-12-09T03:00:00.000Z',
  revokedAt: null,
};
const okEnvelope = {
  success: true,
  data: access,
  meta: { requestId: 'req-1', timestamp: '2026-12-09T03:00:00.000Z' },
};

function backendError(status: number, code: string) {
  return new BackendRequestError({
    status,
    kind: 'conflict',
    code,
    message: code,
    retryable: false,
  });
}

beforeEach(() => {
  backendRequest.mockReset();
  backendRequest.mockResolvedValue(okEnvelope);
});

describe('GET /api/admin/users/:id/ai-access (M7.4d1)', () => {
  it.each(['0', '-1', '1.5', 'abc', '2147483648'])(
    'rejects invalid id %s with 400 and no backend call',
    async (id) => {
      const response = await GET(request('GET'), params(id));
      expect(response.status).toBe(400);
      expect(backendRequest).not.toHaveBeenCalled();
    },
  );

  it('rejects a request without the session cookie with 401', async () => {
    const response = await GET(request('GET', { cookie: null }), params());
    expect(response.status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('returns the access state with no-store and without backend meta', async () => {
    const response = await GET(request('GET', { origin: null }), params());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith(BACKEND_PATH, {
      token: 'test-token',
      method: 'GET',
    });
    expect(await response.json()).toEqual({ success: true, data: access });
  });

  it('keeps the backend status and error code', async () => {
    backendRequest.mockRejectedValue(backendError(404, 'USER_NOT_FOUND'));
    const response = await GET(request('GET'), params());
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('USER_NOT_FOUND');
  });

  it('fails closed with 503 when the backend shape is unexpected', async () => {
    backendRequest.mockResolvedValue({ ...okEnvelope, data: { userId: 21 } });
    const response = await GET(request('GET'), params());
    expect(response.status).toBe(503);
  });
});

describe('PUT /api/admin/users/:id/ai-access (M7.4d1)', () => {
  it('rejects a cross-origin request with 403 and no backend call', async () => {
    const response = await PUT(
      put(GRANT, { origin: 'https://attacker.example' }),
      params(),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects invalid id abc with 400 and no backend call', async () => {
    const response = await PUT(put(GRANT), params('abc'));
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects a request without the session cookie with 401', async () => {
    const response = await PUT(put(GRANT, { cookie: null }), params());
    expect(response.status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['an array body', [GRANT]],
    ['a null body', null],
    ['a string body', 'granted'],
    ['granted missing', { kind: 'internal_test' }],
    ['granted of the wrong type', { ...GRANT, granted: 'true' }],
    [
      'a grant without confirmAdultTestAccount',
      { ...GRANT, confirmAdultTestAccount: undefined },
    ],
    [
      'a grant with confirmAdultTestAccount false',
      { ...GRANT, confirmAdultTestAccount: false },
    ],
    [
      'a grant with confirmAdultTestAccount "true"',
      { ...GRANT, confirmAdultTestAccount: 'true' },
    ],
    ['a grant without kind', { granted: true, confirmAdultTestAccount: true }],
    ['a grant with an unknown kind', { ...GRANT, kind: 'learner' }],
  ])('rejects %s with 400 and no backend call', async (_label, body) => {
    const response = await PUT(put(body), params());
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects a non-JSON body with 400 and no backend call', async () => {
    const response = await PUT(
      request('PUT', { body: 'granted=true' }),
      params(),
    );
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('forwards a grant rebuilt from the accepted keys only', async () => {
    const response = await PUT(
      put({ ...GRANT, kind: 'committee_demo', userId: 1, role: 'admin' }),
      params(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledTimes(1);
    expect(backendRequest).toHaveBeenCalledWith(BACKEND_PATH, {
      token: 'test-token',
      method: 'PUT',
      body: {
        granted: true,
        kind: 'committee_demo',
        confirmAdultTestAccount: true,
      },
    });
    expect(await response.json()).toEqual({ success: true, data: access });
  });

  it('forwards a revoke as { granted: false } only', async () => {
    const revoked = {
      ...access,
      granted: false,
      revokedAt: '2026-12-09T04:00:00.000Z',
    };
    backendRequest.mockResolvedValue({ ...okEnvelope, data: revoked });
    const response = await PUT(
      put({ granted: false, kind: 'internal_test', note: 'x' }),
      params(),
    );
    expect(response.status).toBe(200);
    expect(backendRequest).toHaveBeenCalledWith(BACKEND_PATH, {
      token: 'test-token',
      method: 'PUT',
      body: { granted: false },
    });
    expect(await response.json()).toEqual({ success: true, data: revoked });
  });

  it.each([
    [409, 'USER_NOT_ACTIVE'],
    [404, 'USER_NOT_FOUND'],
  ])('keeps the backend status %i and code %s', async (status, code) => {
    backendRequest.mockRejectedValue(backendError(status, code));
    const response = await PUT(put(GRANT), params());
    expect(response.status).toBe(status);
    const body = (await response.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe(code);
  });
});
