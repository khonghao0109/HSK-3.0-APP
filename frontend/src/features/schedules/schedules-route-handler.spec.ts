import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import {
  handleScheduleCancel,
  handleScheduleCreate,
  handleScheduleReschedule,
} from './schedules-route-handler';

const ORIGIN = 'http://127.0.0.1:3200';
const meta = { requestId: 'r', timestamp: '2026-12-11T09:00:00.000Z' };
const row = {
  id: 5,
  entityType: 'story',
  entityId: 4,
  revisionId: 9,
  expectedUpdatedAt: null,
  publishAt: '2026-12-12T03:00:00.000Z',
  status: 'pending',
  requestedById: 7,
  lastError: null,
  attempts: 0,
  completedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-11T03:00:00.000Z',
  updatedAt: '2026-12-11T03:00:00.000Z',
};

function request(
  url: string,
  init: {
    method?: string;
    origin?: string | null;
    body?: string;
    session?: boolean;
  } = {},
) {
  const headers = new Headers({ 'content-type': 'application/json' });
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  if (origin) headers.set('origin', origin);
  if (init.session !== false)
    headers.set('cookie', 'hsk_admin_session=test-token');
  return new NextRequest(url, {
    method: init.method ?? 'POST',
    headers,
    body: init.body ?? '{}',
  });
}

beforeEach(() => backendRequest.mockReset());

describe('scheduled publish BFF (M5.4)', () => {
  it('create forwards body and session, returns the schedule without meta', async () => {
    backendRequest.mockResolvedValueOnce({ success: true, data: row, meta });
    const body = {
      entityType: 'story',
      entityId: 4,
      revisionId: 9,
      publishAt: row.publishAt,
    };
    const response = await handleScheduleCreate(
      request(`${ORIGIN}/api/admin/schedules`, { body: JSON.stringify(body) }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/scheduled-publishes',
      { token: 'test-token', method: 'POST', body },
    );
    const json = await response.json();
    expect(json).toEqual({
      success: true,
      data: expect.objectContaining({ id: 5, status: 'pending' }),
    });
    expect(json.meta).toBeUndefined();
  });

  it('reschedule forwards PATCH with publishAt; cancel posts without body', async () => {
    backendRequest.mockResolvedValue({ success: true, data: row, meta });
    const body = { publishAt: '2026-12-13T03:00:00.000Z' };
    await handleScheduleReschedule(
      request(`${ORIGIN}/api/admin/schedules/5`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
      '5',
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/scheduled-publishes/5',
      { token: 'test-token', method: 'PATCH', body },
    );
    await handleScheduleCancel(
      request(`${ORIGIN}/api/admin/schedules/5/cancel`),
      '5',
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/scheduled-publishes/5/cancel',
      { token: 'test-token', method: 'POST' },
    );
  });

  it.each([
    ['missing origin', { origin: null }, 403],
    ['cross origin', { origin: 'https://attacker.example' }, 403],
    ['no session', { session: false }, 401],
    ['not JSON', { body: '{' }, 400],
  ] as const)(
    'create rejects %s before the backend',
    async (_n, init, status) => {
      const response = await handleScheduleCreate(
        request(`${ORIGIN}/api/admin/schedules`, init),
      );
      expect(response.status).toBe(status);
      expect(backendRequest).not.toHaveBeenCalled();
    },
  );

  it('rejects a non-numeric schedule id before the backend', async () => {
    for (const response of [
      await handleScheduleReschedule(
        request(`${ORIGIN}/api/admin/schedules/x`, { method: 'PATCH' }),
        '5/cancel',
      ),
      await handleScheduleCancel(
        request(`${ORIGIN}/api/admin/schedules/x/cancel`),
        'abc',
      ),
    ]) {
      expect(response.status).toBe(400);
    }
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('passes backend 409 code through, maps unexpected errors to 503', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'x',
        retryable: false,
        code: 'SCHEDULE_ALREADY_PENDING',
      }),
    );
    const conflict = await handleScheduleCreate(
      request(`${ORIGIN}/api/admin/schedules`),
    );
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe('SCHEDULE_ALREADY_PENDING');

    backendRequest.mockResolvedValueOnce({ success: true, data: {}, meta });
    const broken = await handleScheduleCancel(
      request(`${ORIGIN}/api/admin/schedules/5/cancel`),
      '5',
    );
    expect(broken.status).toBe(503);
  });
});
