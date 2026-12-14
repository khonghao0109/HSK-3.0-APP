import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

// `server-backend` bind `fetch` lúc import nên thay fetch trước (khuôn
// exercise-admin-service.spec).
const { fetchMock } = vi.hoisted(() => {
  const fetchMock = vi.fn<typeof fetch>();
  globalThis.fetch = fetchMock;
  return { fetchMock };
});

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => ({ value: 'admin-session-token' }),
  }),
  headers: async () => new Headers(),
}));
vi.mock('@/lib/config/server-env', () => ({
  serverEnv: {
    APP_ORIGIN: 'http://127.0.0.1:3200',
    NODE_ENV: 'test',
    BACKEND_API_URL: 'http://backend.example.test',
    BFF_REQUEST_TIMEOUT_MS: 1000,
    SESSION_COOKIE_NAME: 'hsk_admin_session',
  },
}));

import { loadContentSchedule } from './schedules-service';

const meta = { requestId: 'req-1', timestamp: '2026-12-11T10:00:00.000Z' };

function row(id: number, status: string, publishAt: string) {
  return {
    id,
    entityType: 'story',
    entityId: 5,
    revisionId: 9,
    publishAt,
    status,
    requestedById: 1,
    lastError: null,
    attempts: 0,
    updatedAt: publishAt,
  };
}

function respond(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function failure(status: number) {
  return respond(status, {
    success: false,
    error: { code: 'X', message: 'lỗi' },
    meta,
  });
}

describe('loadContentSchedule (M5.4, trang sửa nội dung)', () => {
  it('lấy lịch pending bằng status=pending, không phụ thuộc danh sách chung bị cắt 200 dòng', async () => {
    const pending = row(300, 'pending', '2026-12-20T03:00:00.000Z');
    const done = row(1, 'done', '2026-12-01T03:00:00.000Z');
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('status=pending'))
        return respond(200, { success: true, data: [pending], meta });
      // Danh sách chung (asc, tối đa 200) không còn chứa lịch pending.
      return respond(200, { success: true, data: [done], meta });
    });

    const rows = await loadContentSchedule('story', 5);

    expect(rows).toEqual([pending, done]);
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls).toContain(
      'http://backend.example.test/api/v1/admin/cms/scheduled-publishes?entityType=story&entityId=5&status=pending',
    );
  });

  it('backend 5xx → null để trang sửa vẫn mở được', async () => {
    fetchMock.mockImplementation(async () => failure(503));

    await expect(loadContentSchedule('story', 5)).resolves.toBeNull();
  });

  it('dữ liệu sai contract → null thay vì ném ZodError', async () => {
    fetchMock.mockImplementation(async () =>
      respond(200, { success: true, data: [{ id: 'x' }], meta }),
    );

    await expect(loadContentSchedule('story', 5)).resolves.toBeNull();
  });

  it.each([401, 403])(
    'backend %i vẫn ném để trang chuyển hướng',
    async (status) => {
      fetchMock.mockImplementation(async () => failure(status));

      await expect(loadContentSchedule('story', 5)).rejects.toBeInstanceOf(
        BackendRequestError,
      );
    },
  );
});
