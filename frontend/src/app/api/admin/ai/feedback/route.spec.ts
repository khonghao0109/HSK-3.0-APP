import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import { GET } from './route';

const BASE = 'http://127.0.0.1:3200/api/admin/ai/feedback';
const page = {
  items: [
    {
      id: 9,
      rating: 'report',
      reason: 'wrong',
      note: null,
      questionText: '你好 nghĩa là gì?',
      answerText: 'Xin chào.',
      createdAt: '2026-12-09T03:00:00.000Z',
    },
  ],
  nextCursor: 9,
};
const okEnvelope = {
  success: true,
  data: page,
  meta: { requestId: 'req-1', timestamp: '2026-12-09T03:00:00.000Z' },
};

function get(
  search = '',
  cookie: string | null = 'hsk_admin_session=test-token',
) {
  const headers = new Headers();
  if (cookie !== null) headers.set('cookie', cookie);
  return new NextRequest(`${BASE}${search}`, { headers });
}

beforeEach(() => {
  backendRequest.mockReset();
  backendRequest.mockResolvedValue(okEnvelope);
});

describe('GET /api/admin/ai/feedback (M7.4d1)', () => {
  it('rejects a request without the session cookie with 401', async () => {
    const response = await GET(get('?rating=report', null));
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('forwards only rating, cursor and limit', async () => {
    const response = await GET(
      get('?rating=report&cursor=40&limit=20&userId=7&order=asc'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledTimes(1);
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/ai/feedback?rating=report&cursor=40&limit=20',
      { token: 'test-token' },
    );
    expect(await response.json()).toEqual({ success: true, data: page });
  });

  it('sends no query when none was given', async () => {
    await GET(get());
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/ai/feedback', {
      token: 'test-token',
    });
  });

  it.each([
    '?rating=spam',
    '?rating=',
    '?cursor=abc',
    '?cursor=-1',
    '?cursor=1.5',
    '?limit=0',
    '?limit=101',
    '?limit=ten',
  ])('rejects %s with 400 and no backend call', async (search) => {
    const response = await GET(get(search));
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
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
    const response = await GET(get('?rating=report'));
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('fails closed with 503 when the backend shape is unexpected', async () => {
    backendRequest.mockResolvedValue({
      ...okEnvelope,
      data: { items: [{ id: 9, userId: 3 }], nextCursor: null },
    });
    expect((await GET(get())).status).toBe(503);
  });
});
