import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import { handleReportTransition } from './admin-reports-route-handler';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({ backend: { request: vi.fn() } }));
vi.mock('@/lib/config/server-env', () => ({
  serverEnv: {
    APP_ORIGIN: 'http://127.0.0.1:3200',
    SESSION_COOKIE_NAME: 'hsk_admin_session',
  },
}));

function request(
  body: unknown,
  { origin = 'http://127.0.0.1:3200', cookie = true } = {},
) {
  const headers = new Headers({ origin, 'content-type': 'application/json' });
  if (cookie) headers.set('cookie', 'hsk_admin_session=admin-token');
  return new NextRequest(
    'http://127.0.0.1:3200/api/admin/content-reports/4/status',
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    },
  );
}
const CLAIM = { status: 'in_progress' };
const DETAIL = {
  success: true,
  data: {
    targetType: 'word',
    targetId: 1,
    targetLabel: '借',
    category: 'wrong_meaning',
    priority: 'normal',
    reporterCount: 1,
    reports: [],
  },
  meta: { requestId: 'r', timestamp: 't' },
};

describe('handleReportTransition', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(backend.request).mockResolvedValue(DETAIL);
  });

  it.each([
    ['report', '/api/v1/admin/content-reports/4/status'],
    ['appeal', '/api/v1/admin/content-reports/4/appeal/status'],
  ] as const)('%s → %s', async (kind, path) => {
    const response = await handleReportTransition(request(CLAIM), '4', kind);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backend.request).toHaveBeenCalledWith(path, {
      token: 'admin-token',
      method: 'PATCH',
      body: CLAIM,
    });
  });

  it.each([
    [403, '4', CLAIM, { origin: 'https://evil.example' }],
    [400, '4/../5', CLAIM, {}],
    [401, '4', CLAIM, { cookie: false }],
    [400, '4', { status: 'rejected', outcome: 'not_an_error' }, {}],
  ])('%i without calling the backend', async (status, id, body, options) => {
    const response = await handleReportTransition(
      request(body, options),
      id,
      'report',
    );
    expect(response.status).toBe(status);
    expect(backend.request).not.toHaveBeenCalled();
  });

  it('keeps the conflict code for the page to explain', async () => {
    vi.mocked(backend.request).mockRejectedValue(
      new BackendRequestError(
        normalizeApiFailure({
          status: 409,
          body: { error: { code: 'CONTENT_REPORT_STATE_CONFLICT' } },
        }),
      ),
    );
    const response = await handleReportTransition(
      request(CLAIM),
      '4',
      'report',
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe(
      'CONTENT_REPORT_STATE_CONFLICT',
    );
  });
});
