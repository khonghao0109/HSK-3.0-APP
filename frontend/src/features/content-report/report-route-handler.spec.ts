import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import {
  handleReportAppeal,
  handleReportCreate,
  handleReportList,
  type ReportHandlerDependencies,
} from './report-route-handler';

const appOrigin = 'http://127.0.0.1:3200';
const learnerCookieName = 'hsk_learner_session';
const meta = { requestId: 'r', timestamp: 't' };
const PATH = '/api/learner/content-reports';
const REPORT = {
  id: 4,
  targetType: 'word',
  targetId: 7,
  targetLabel: '借',
  category: 'wrong_meaning',
  description: null,
  status: 'new',
  outcome: null,
  reply: null,
  createdAt: '2026-12-15T03:00:00.000Z',
  closedAt: null,
  updatedAt: '2026-12-15T03:00:00.000Z',
  canAppeal: false,
  appealUntil: null,
  appeal: null,
};
const WORD = { targetType: 'word', targetId: 7, category: 'wrong_meaning' };
const QUESTION = {
  targetType: 'question',
  attemptId: 3,
  questionKey: 'q12',
  category: 'wrong_answer',
};

const deps = (
  requestBackend: ReportHandlerDependencies['requestBackend'] = vi.fn(),
): ReportHandlerDependencies => ({
  appOrigin,
  learnerCookieName,
  production: false,
  requestBackend,
});

function request(
  body?: unknown,
  {
    origin = appOrigin,
    cookie = true,
    path = PATH,
  }: { origin?: string; cookie?: boolean; path?: string } = {},
) {
  const headers = new Headers({ 'content-type': 'application/json', origin });
  if (cookie) headers.set('cookie', `${learnerCookieName}=learner-token`);
  return new NextRequest(
    new URL(path, appOrigin),
    body === undefined
      ? { headers }
      : { method: 'POST', headers, body: JSON.stringify(body) },
  );
}

const failure = (status: number, code?: string) =>
  new BackendRequestError(
    normalizeApiFailure({
      status,
      body: code === undefined ? null : { error: { code } },
    }),
  );

describe('handleReportCreate', () => {
  it.each([WORD, QUESTION, { ...WORD, description: 'Nghĩa là "mượn"' }])(
    'forwards %j',
    async (body) => {
      const requestBackend = vi.fn().mockResolvedValue({
        success: true,
        data: { alreadyReported: false, report: REPORT },
        meta,
      });
      const response = await handleReportCreate(
        request(body),
        deps(requestBackend),
      );
      expect(response.status).toBe(201);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect((await response.json()).data.alreadyReported).toBe(false);
      expect(requestBackend).toHaveBeenCalledWith('/api/v1/content-reports', {
        token: 'learner-token',
        method: 'POST',
        body,
      });
    },
  );

  it.each([
    [
      'a category the content does not take',
      { ...WORD, category: 'wrong_answer' },
    ],
    ['an unknown target', { ...WORD, targetType: 'story' }],
    ['a question id', { ...QUESTION, targetId: 9 }],
    ['a question without its key', { ...QUESTION, questionKey: undefined }],
    ['a long description', { ...WORD, description: 'x'.repeat(1001) }],
    ['an extra field', { ...WORD, userId: 1 }],
  ])('refuses %s without calling the backend', async (_, body) => {
    const requestBackend = vi.fn();
    const response = await handleReportCreate(
      request(body),
      deps(requestBackend),
    );
    expect(response.status).toBe(400);
    expect(requestBackend).not.toHaveBeenCalled();
  });

  it('refuses another origin and a missing session', async () => {
    expect(
      (
        await handleReportCreate(
          request(WORD, { origin: 'https://evil.example' }),
          deps(),
        )
      ).status,
    ).toBe(403);
    expect(
      (await handleReportCreate(request(WORD, { cookie: false }), deps()))
        .status,
    ).toBe(401);
  });

  it('tells the daily limit from the throttle', async () => {
    const codeOf = async (error: unknown) => {
      const response = await handleReportCreate(
        request(WORD),
        deps(vi.fn().mockRejectedValue(error)),
      );
      return [response.status, (await response.json()).error.code];
    };
    expect(await codeOf(failure(429, 'CONTENT_REPORT_DAILY_LIMIT'))).toEqual([
      429,
      'CONTENT_REPORT_DAILY_LIMIT',
    ]);
    expect(await codeOf(failure(429, 'TOO_MANY_REQUESTS'))).toEqual([
      429,
      undefined,
    ]);
    expect(
      await codeOf(failure(404, 'CONTENT_REPORT_TARGET_NOT_FOUND')),
    ).toEqual([404, undefined]);
    expect(await codeOf(new Error('down'))).toEqual([503, undefined]);
  });

  it('a lost session clears the cookie; the consent 403 keeps it', async () => {
    const answer = (error: unknown) =>
      handleReportCreate(request(WORD), deps(vi.fn().mockRejectedValue(error)));
    const lost = await answer(failure(401));
    expect(lost.headers.getSetCookie().join()).toContain(
      `${learnerCookieName}=;`,
    );
    const consent = await answer(failure(403, 'CONSENT_REQUIRED'));
    expect(consent.headers.get('x-hsk-consent')).toBe('required');
    expect(consent.headers.getSetCookie()).toEqual([]);
  });
});

describe('handleReportList', () => {
  it('reads one page', async () => {
    const requestBackend = vi.fn().mockResolvedValue({
      success: true,
      data: [REPORT],
      meta: {
        ...meta,
        pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
      },
    });
    const response = await handleReportList(
      request(undefined, { path: `${PATH}?page=2` }),
      deps(requestBackend),
    );
    expect((await response.json()).data).toMatchObject({
      items: [{ id: 4 }],
      total: 11,
    });
    expect(requestBackend).toHaveBeenCalledWith(
      '/api/v1/content-reports?page=2&limit=10',
      { token: 'learner-token' },
    );
  });

  it.each(['0', '-1', 'x', '1&limit=100'])('refuses page=%s', async (page) => {
    const response = await handleReportList(
      request(undefined, {
        path: `${PATH}?page=${encodeURIComponent(page)}`,
      }),
      deps(),
    );
    expect(response.status).toBe(400);
  });
});

describe('handleReportAppeal', () => {
  it('forwards the reason and explains the two conflicts', async () => {
    const requestBackend = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: REPORT, meta })
      .mockRejectedValueOnce(failure(409, 'CONTENT_REPORT_APPEAL_EXPIRED'));
    const sent = await handleReportAppeal(
      request({ reason: ' Vẫn sai ' }),
      '4',
      deps(requestBackend),
    );
    expect(sent.status).toBe(201);
    expect(requestBackend).toHaveBeenCalledWith(
      '/api/v1/content-reports/4/appeal',
      { token: 'learner-token', method: 'POST', body: { reason: 'Vẫn sai' } },
    );
    const expired = await handleReportAppeal(
      request({ reason: 'x' }),
      '4',
      deps(requestBackend),
    );
    expect(expired.status).toBe(409);
    expect((await expired.json()).error.code).toBe(
      'CONTENT_REPORT_APPEAL_EXPIRED',
    );
  });

  it.each([
    ['a blank reason', '4', { reason: '  ' }, 400],
    ['a bad id', '4/../x', { reason: 'x' }, 404],
  ])('refuses %s', async (_, id, body, status) => {
    const requestBackend = vi.fn();
    const response = await handleReportAppeal(
      request(body),
      id,
      deps(requestBackend),
    );
    expect(response.status).toBe(status);
    expect(requestBackend).not.toHaveBeenCalled();
  });
});
