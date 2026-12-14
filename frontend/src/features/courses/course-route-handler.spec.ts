import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import {
  backendCourseDetailSchema,
  backendCourseListSchema,
} from './course-contract';
import {
  handleCourseAction,
  handleCourseCreate,
  handleCourseUpdate,
  handleUnitAction,
  handleUnitCreate,
  handleUnitUpdate,
} from './course-route-handler';

const ORIGIN = 'http://127.0.0.1:3200';
const meta = { requestId: 'r', timestamp: '2026-12-11T09:00:00.000Z' };
const updatedAt = '2026-12-11T09:00:00.000Z';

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

const course = {
  id: 5,
  code: 'BIZ_101',
  kind: 'specialty',
  curriculumVersion: null,
  title: 'Tiếng Trung thương mại',
  description: null,
  orderIndex: 9,
  status: 'draft',
  keyTextVisible: true,
  publishedAt: null,
  deletedAt: null,
  createdAt: updatedAt,
  updatedAt,
};
const unit = {
  id: 7,
  courseId: 5,
  orderIndex: 1,
  gradeNumber: 3,
  volume: 'upper',
  title: 'Đơn vị 1',
  levelId: null,
  status: 'draft',
  deletedAt: null,
  createdAt: updatedAt,
  updatedAt,
};

beforeEach(() => backendRequest.mockReset());

describe('Course contract (M5.4)', () => {
  it('parses the list page and the detail with units', () => {
    const list = backendCourseListSchema.parse({
      success: true,
      data: [course],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
    expect(list.meta.total).toBe(1);
    expect(list.data[0]?.keyTextVisible).toBe(true);
    const detail = backendCourseDetailSchema.parse({
      success: true,
      data: { ...course, units: [unit] },
      meta,
    });
    expect(detail.data.units[0]?.volume).toBe('upper');
  });

  it('rejects an unknown kind or a missing keyTextVisible (drift)', () => {
    expect(() =>
      backendCourseDetailSchema.parse({
        success: true,
        data: { ...course, kind: 'other', units: [] },
        meta,
      }),
    ).toThrow();
    expect(() =>
      backendCourseDetailSchema.parse({
        success: true,
        data: { ...course, keyTextVisible: undefined, units: [] },
        meta,
      }),
    ).toThrow();
  });
});

describe('Course BFF (M5.4)', () => {
  it('POST courses forwards the body with the session and returns the course', async () => {
    backendRequest.mockResolvedValueOnce({ success: true, data: course, meta });
    const body = {
      code: 'BIZ_101',
      kind: 'specialty',
      title: 'X',
      orderIndex: 9,
    };
    const response = await handleCourseCreate(
      request('POST', `${ORIGIN}/api/admin/courses`, { body }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/cms/courses', {
      token: 'test-token',
      method: 'POST',
      body,
    });
    expect((await response.json()).data.id).toBe(5);
  });

  it('PATCH course forwards expectedUpdatedAt + keyTextVisible', async () => {
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: { ...course, keyTextVisible: false },
      meta,
    });
    const body = { expectedUpdatedAt: updatedAt, keyTextVisible: false };
    const response = await handleCourseUpdate(
      request('PATCH', `${ORIGIN}/api/admin/courses/5`, { body }),
      '5',
    );
    expect(response.status).toBe(200);
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/cms/courses/5', {
      token: 'test-token',
      method: 'PATCH',
      body,
    });
  });

  it.each([
    ['missing origin', { origin: null }, 403],
    ['cross origin', { origin: 'https://attacker.example' }, 403],
    ['no session', { session: false }, 401],
  ] as const)('rejects %s before the backend', async (_n, init, status) => {
    const response = await handleCourseUpdate(
      request('PATCH', `${ORIGIN}/api/admin/courses/5`, {
        ...init,
        body: { expectedUpdatedAt: updatedAt },
      }),
      '5',
    );
    expect(response.status).toBe(status);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('rejects a non-numeric id and an unknown action with 400', async () => {
    for (const response of [
      await handleCourseUpdate(
        request('PATCH', `${ORIGIN}/api/admin/courses/x`, { body: {} }),
        'x',
      ),
      await handleCourseAction(
        request('POST', `${ORIGIN}/api/admin/courses/5/delete`),
        '5',
        'delete',
      ),
      await handleCourseAction(
        request('POST', `${ORIGIN}/api/admin/courses/5/lessons`),
        '5',
        'lessons',
      ),
      await handleUnitAction(
        request('POST', `${ORIGIN}/api/admin/course-units/7/delete`),
        '7',
        'delete',
      ),
    ]) {
      expect(response.status).toBe(400);
    }
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('keeps the backend error code (409 concurrent update, 400 unit shape)', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'x',
        retryable: false,
        code: 'CONTENT_CONCURRENT_UPDATE',
      }),
    );
    const conflict = await handleCourseUpdate(
      request('PATCH', `${ORIGIN}/api/admin/courses/5`, {
        body: { expectedUpdatedAt: updatedAt, title: 'Mới' },
      }),
      '5',
    );
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe(
      'CONTENT_CONCURRENT_UPDATE',
    );

    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 400,
        kind: 'invalid_request',
        message: 'x',
        retryable: false,
        code: 'COURSE_UNIT_LEVEL_REQUIRED',
      }),
    );
    const invalid = await handleUnitCreate(
      request('POST', `${ORIGIN}/api/admin/course-units`, {
        body: { courseId: 5, orderIndex: 1, title: 'A' },
      }),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe(
      'COURSE_UNIT_LEVEL_REQUIRED',
    );
  });

  it('publishes/archives a course and a unit through the idempotent proxy', async () => {
    backendRequest.mockResolvedValue({
      success: true,
      data: { course, idempotent: false },
      meta,
    });
    expect(
      (
        await handleCourseAction(
          request('POST', `${ORIGIN}/api/admin/courses/5/publish`),
          '5',
          'publish',
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handleUnitAction(
          request('POST', `${ORIGIN}/api/admin/course-units/7/archive`),
          '7',
          'archive',
        )
      ).status,
    ).toBe(200);
    expect(backendRequest.mock.calls.map((call) => call[0])).toEqual([
      '/api/v1/admin/cms/courses/5/publish',
      '/api/v1/admin/cms/course-units/7/archive',
    ]);
  });

  it('PATCH unit and POST a lesson into a unit forward their bodies', async () => {
    backendRequest.mockResolvedValueOnce({ success: true, data: unit, meta });
    const patch = { expectedUpdatedAt: updatedAt, levelId: 3 };
    expect(
      (
        await handleUnitUpdate(
          request('PATCH', `${ORIGIN}/api/admin/course-units/7`, {
            body: patch,
          }),
          '7',
        )
      ).status,
    ).toBe(200);
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: { lesson: { id: 55 }, revision: { id: 1 }, idempotent: false },
      meta,
    });
    const lesson = { title: 'Bài 1', orderIndex: 1, slug: 'bai-1' };
    const response = await handleUnitAction(
      request('POST', `${ORIGIN}/api/admin/course-units/7/lessons`, {
        body: lesson,
      }),
      '7',
      'lessons',
    );
    expect(response.status).toBe(200);
    expect((await response.json()).data.lesson.id).toBe(55);
    expect(backendRequest.mock.calls).toEqual([
      [
        '/api/v1/admin/cms/course-units/7',
        { token: 'test-token', method: 'PATCH', body: patch },
      ],
      [
        '/api/v1/admin/cms/course-units/7/lessons',
        { token: 'test-token', method: 'POST', body: lesson },
      ],
    ]);
  });
});
