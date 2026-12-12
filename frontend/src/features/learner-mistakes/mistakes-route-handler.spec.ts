import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import { createBackendClient } from '@/lib/api/backend-client';

import {
  handleMistakesList,
  handleMistakesSummary,
  type MistakesHandlerDependencies,
} from './mistakes-route-handler';

const cookie = 'hsk_learner_session';
const meta = { requestId: 'r', timestamp: 't' };
const item = {
  source: 'lesson',
  id: 42,
  type: 'fill_blank',
  skill: null,
  preview: '我昨天在＿＿买了一件衣服。',
  wrongCount: 3,
  lastWrongAt: '2026-10-18T08:00:00.000Z',
  fixed: false,
  levelCode: 'HSK3',
  lesson: { id: 7, title: 'Mua sắm', orderIndex: 4 },
  test: null,
  ai: { attemptId: 913, questionKey: null },
};
const summary = {
  total: 5,
  lessons: [{ id: 7, title: 'Mua sắm', orderIndex: 4, count: 3 }],
  levels: [{ levelCode: 'HSK3', count: 5 }],
};

function deps(
  requestBackend: MistakesHandlerDependencies['requestBackend'],
): MistakesHandlerDependencies {
  return {
    learnerCookieName: cookie,
    production: false,
    requestBackend,
  };
}

function get(path: string, token: string | null = 'tok'): NextRequest {
  const request = new NextRequest(`http://127.0.0.1:3200${path}`);
  if (token) request.cookies.set(cookie, token);
  return request;
}

describe('GET /api/learner/mistakes (A.7d)', () => {
  it('rebuilds the query in a fixed order and returns items plus pagination', async () => {
    const backend = vi.fn().mockResolvedValue({
      success: true,
      data: [{ ...item, extra: 'dropped' }],
      meta: {
        ...meta,
        pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
      },
    });
    const response = await handleMistakesList(
      get('/api/learner/mistakes?levelCode=HSK3&status=fixed&limit=20&page=2'),
      deps(backend),
    );
    expect(backend).toHaveBeenCalledWith(
      '/api/v1/learning/mistakes?page=2&limit=20&status=fixed&levelCode=HSK3',
      { token: 'tok' },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({
      success: true,
      data: [item],
      meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
    });
  });

  it('rejects an unknown key, limit above 50 or a bad value before the backend', async () => {
    const backend = vi.fn();
    for (const query of [
      'x=1',
      'limit=51',
      'status=closed',
      'source=quiz',
      'levelCode=HSK10',
      'lessonId=0',
      'page=1&page=2',
    ]) {
      const response = await handleMistakesList(
        get(`/api/learner/mistakes?${query}`),
        deps(backend),
      );
      expect(response.status, query).toBe(400);
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it('answers 401 without a session cookie', async () => {
    const backend = vi.fn();
    const response = await handleMistakesList(
      get('/api/learner/mistakes', null),
      deps(backend),
    );
    expect(response.status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });

  it('maps a malformed body to 503 and keeps the consent 403', async () => {
    const malformed = await handleMistakesList(
      get('/api/learner/mistakes'),
      deps(vi.fn().mockResolvedValue({ success: true, data: [{ id: 1 }] })),
    );
    expect(malformed.status).toBe(503);

    const consent = await handleMistakesList(
      get('/api/learner/mistakes'),
      deps(
        vi.fn().mockRejectedValue(
          new BackendRequestError({
            ...normalizeApiFailure({ status: 403 }),
            code: 'CONSENT_REQUIRED',
          }),
        ),
      ),
    );
    expect(consent.status).toBe(403);
    expect(consent.headers.get('x-hsk-consent')).toBe('required');
  });

  it('clears the session on a backend 401', async () => {
    const response = await handleMistakesList(
      get('/api/learner/mistakes'),
      deps(
        vi
          .fn()
          .mockRejectedValue(
            new BackendRequestError(normalizeApiFailure({ status: 401 })),
          ),
      ),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toContain(`${cookie}=;`);
  });

  it('passes 429 through and turns other failures into 503', async () => {
    const limited = await handleMistakesList(
      get('/api/learner/mistakes'),
      deps(
        vi
          .fn()
          .mockRejectedValue(
            new BackendRequestError(normalizeApiFailure({ status: 429 })),
          ),
      ),
    );
    expect(limited.status).toBe(429);
    const broken = await handleMistakesList(
      get('/api/learner/mistakes'),
      deps(vi.fn().mockRejectedValue(new Error('boom'))),
    );
    expect(broken.status).toBe(503);
  });
});

describe('GET /api/learner/mistakes/summary', () => {
  it('forwards source and status only', async () => {
    const backend = vi
      .fn()
      .mockResolvedValue({ success: true, data: summary, meta });
    const response = await handleMistakesSummary(
      get('/api/learner/mistakes/summary?status=open&source=lesson'),
      deps(backend),
    );
    expect(backend).toHaveBeenCalledWith(
      '/api/v1/learning/mistakes/summary?source=lesson&status=open',
      { token: 'tok' },
    );
    expect(await response.json()).toEqual({ success: true, data: summary });

    const bad = await handleMistakesSummary(
      get('/api/learner/mistakes/summary?page=1'),
      deps(backend),
    );
    expect(bad.status).toBe(400);
  });
});

describe('backend allowlist (M3.6)', () => {
  it('allows the two mistakes reads with their known keys only', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(() =>
        Promise.resolve(Response.json({ success: true })),
      );
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });
    await client.request('/api/v1/learning/mistakes', { token: 't' });
    await client.request(
      '/api/v1/learning/mistakes?page=2&limit=20&status=open&lessonId=7',
      { token: 't' },
    );
    await client.request(
      '/api/v1/learning/mistakes/summary?source=lesson&status=open',
      { token: 't' },
    );
    for (const path of [
      '/api/v1/learning/mistakes?x=1',
      '/api/v1/learning/mistakes/x',
      '/api/v1/learning/mistakes/summary?page=1',
      '/api/v1/learning/mistakes?status=open#x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
