import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import {
  handleContentCreate,
  handleContentRevisionAction,
} from '@/features/content/content-route-handler';

import { handleLevelAction, handleLevelUpdate } from './level-route-handler';

const ORIGIN = 'http://127.0.0.1:3200';
const meta = { requestId: 'r', timestamp: '2026-12-11T09:00:00.000Z' };

function request(
  method: 'POST' | 'PATCH',
  url: string,
  init?: { origin?: string | null; body?: unknown; session?: boolean },
) {
  const headers = new Headers();
  const origin = init?.origin === undefined ? ORIGIN : init.origin;
  if (origin) headers.set('origin', origin);
  if (init?.session !== false)
    headers.set('cookie', 'hsk_admin_session=test-token');
  return new NextRequest(url, {
    method,
    headers,
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}

const level = {
  id: 3,
  name: 'Sơ trung cấp',
  code: 'HSK3',
  orderIndex: 3,
  minBand: 3,
  maxBand: 3,
  status: 'published',
  publishedAt: null,
  deletedAt: null,
  updatedAt: '2026-12-11T09:00:00.000Z',
};

beforeEach(() => backendRequest.mockReset());

describe('Level BFF (M5.4)', () => {
  it('PATCH forwards the body with the session token and returns the level', async () => {
    backendRequest.mockResolvedValueOnce({ success: true, data: level, meta });
    const body = { expectedUpdatedAt: level.updatedAt, name: 'Mới' };
    const response = await handleLevelUpdate(
      request('PATCH', `${ORIGIN}/api/admin/levels/3`, { body }),
      '3',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/cms/levels/3', {
      token: 'test-token',
      method: 'PATCH',
      body,
    });
    expect(await response.json()).toEqual({ success: true, data: level });
  });

  it.each([
    ['missing origin', { origin: null }, 403],
    ['cross origin', { origin: 'https://attacker.example' }, 403],
    ['no session', { session: false }, 401],
  ] as const)(
    'PATCH rejects %s before the backend',
    async (_name, init, status) => {
      const response = await handleLevelUpdate(
        request('PATCH', `${ORIGIN}/api/admin/levels/3`, { ...init, body: {} }),
        '3',
      );
      expect(response.status).toBe(status);
      expect(backendRequest).not.toHaveBeenCalled();
    },
  );

  it('rejects a non-numeric id with 400', async () => {
    const response = await handleLevelAction(
      request('POST', `${ORIGIN}/api/admin/levels/x/publish`),
      'x',
      'publish',
    );
    expect(response.status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('PATCH keeps the 409 code for the client', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'x',
        retryable: false,
        code: 'CONTENT_CONCURRENT_UPDATE',
      }),
    );
    const response = await handleLevelUpdate(
      request('PATCH', `${ORIGIN}/api/admin/levels/3`, { body: {} }),
      '3',
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe(
      'CONTENT_CONCURRENT_UPDATE',
    );
  });

  it('archive forwards to the backend and passes details.children of a 409', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'x',
        retryable: false,
        code: 'LEVEL_HAS_PUBLISHED_CHILDREN',
        details: { children: { lessons: 2, stories: 1 } },
      }),
    );
    const response = await handleLevelAction(
      request('POST', `${ORIGIN}/api/admin/levels/3/archive`),
      '3',
      'archive',
    );
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/levels/3/archive',
      { token: 'test-token', method: 'POST' },
    );
    expect(response.status).toBe(409);
    const payload = await response.json();
    expect(payload.error.code).toBe('LEVEL_HAS_PUBLISHED_CHILDREN');
    expect(payload.error.details).toEqual({
      children: { lessons: 2, stories: 1 },
    });
  });
});

describe('Story BFF on the shared content handler (M5.4)', () => {
  it('create and publish forward to /admin/cms/stories', async () => {
    backendRequest.mockResolvedValue({
      success: true,
      data: { idempotent: false, story: { id: 9 } },
      meta,
    });
    const created = await handleContentCreate(
      request('POST', `${ORIGIN}/api/admin/content/stories`, {
        body: { title: 'x' },
      }),
      'stories',
    );
    expect(created.status).toBe(200);
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/stories',
      { token: 'test-token', method: 'POST', body: { title: 'x' } },
    );
    await handleContentRevisionAction(
      request(
        'POST',
        `${ORIGIN}/api/admin/content/stories/9/revisions/4/publish`,
      ),
      'stories',
      '9',
      '4',
      'publish',
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/stories/9/revisions/4/publish',
      { token: 'test-token', method: 'POST' },
    );
  });
});
