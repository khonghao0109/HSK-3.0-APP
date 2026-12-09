import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import { GET, PUT } from './route';

const ORIGIN = 'http://127.0.0.1:3200';
const URL = `${ORIGIN}/api/admin/ai/runtime`;
const COOKIE = 'hsk_admin_session=test-token';
const runtime = {
  enabled: false,
  reason: 'Chi phí tăng',
  blockedUntil: null,
  updatedAt: '2026-12-09T03:00:00.000Z',
};
const okEnvelope = {
  success: true,
  data: runtime,
  meta: { requestId: 'req-1', timestamp: '2026-12-09T03:00:00.000Z' },
};

function request(
  method: 'GET' | 'PUT',
  options: {
    origin?: string | null;
    cookie?: string | null;
    body?: string;
  } = {},
) {
  const headers = new Headers();
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  const cookie = options.cookie === undefined ? COOKIE : options.cookie;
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

beforeEach(() => {
  backendRequest.mockReset();
  backendRequest.mockResolvedValue(okEnvelope);
});

describe('PUT /api/admin/ai/runtime (M7.4d1)', () => {
  it('rejects a cross-origin request with 403 and no backend call', async () => {
    const response = await PUT(
      put({ enabled: false }, { origin: 'https://attacker.example' }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects a request without the session cookie with 401', async () => {
    const response = await PUT(put({ enabled: false }, { cookie: null }));
    expect(response.status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['without enabled', {}],
    ['with a string enabled', { enabled: 'false' }],
    ['that switches off without a reason', { enabled: false }],
    ['with a numeric reason', { enabled: false, reason: 7 }],
    ['with a blank reason', { enabled: false, reason: '   ' }],
    [
      'with a 501 character reason',
      { enabled: false, reason: 'a'.repeat(501) },
    ],
    ['that is an array', [{ enabled: false }]],
    ['that is null', null],
  ])('rejects a body %s with 400 and no backend call', async (_label, body) => {
    const response = await PUT(put(body));
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects a non-JSON body with 400 and no backend call', async () => {
    const response = await PUT(request('PUT', { body: 'enabled=false' }));
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('forwards only enabled and reason, and returns the runtime with no-store', async () => {
    const response = await PUT(
      put({ enabled: false, reason: 'Chi phí tăng', blockedUntil: null, x: 1 }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledTimes(1);
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/ai/runtime', {
      token: 'test-token',
      method: 'PUT',
      body: { enabled: false, reason: 'Chi phí tăng' },
    });
    expect(await response.json()).toEqual({ success: true, data: runtime });
  });

  it('sends no reason key when none was given', async () => {
    await PUT(put({ enabled: true }));
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/ai/runtime', {
      token: 'test-token',
      method: 'PUT',
      body: { enabled: true },
    });
  });

  it('keeps the backend status and error code', async () => {
    backendRequest.mockRejectedValue(
      new BackendRequestError({
        status: 403,
        kind: 'forbidden',
        code: 'FORBIDDEN',
        message: 'Forbidden.',
        retryable: false,
      }),
    );
    const response = await PUT(put({ enabled: false, reason: 'Sự cố' }));
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('fails closed with 503 when the backend shape is unexpected', async () => {
    backendRequest.mockResolvedValue({ ...okEnvelope, data: { enabled: 1 } });
    expect((await PUT(put({ enabled: true }))).status).toBe(503);
  });
});

describe('GET /api/admin/ai/runtime (M7.4d1)', () => {
  it('rejects a request without the session cookie with 401', async () => {
    const response = await GET(request('GET', { origin: null, cookie: null }));
    expect(response.status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('reads the runtime with the session token and returns it with no-store', async () => {
    const response = await GET(request('GET', { origin: null }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/ai/runtime', {
      token: 'test-token',
    });
    expect(await response.json()).toEqual({ success: true, data: runtime });
  });

  it('keeps the backend status on failure', async () => {
    backendRequest.mockRejectedValue(
      new BackendRequestError({
        status: 401,
        kind: 'session_expired',
        message: 'Expired.',
        retryable: false,
      }),
    );
    expect((await GET(request('GET', { origin: null }))).status).toBe(401);
  });
});
