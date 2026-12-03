// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import {
  BackendRequestError,
  CONSENT_REQUIRED_CODE,
} from '@/lib/api/api-error';
import { createBackendClient } from '@/lib/api/backend-client';
import type { OnboardingHandlerDependencies } from '@/features/onboarding/onboarding-route-handler';

import { PLACEMENT_FORBIDDEN_KEYS } from './placement-forbidden-keys';
import {
  handlePlacementAbandon,
  handlePlacementAnswer,
  handlePlacementCurrent,
  handlePlacementStart,
} from './placement-route-handler';

const APP_ORIGIN = 'http://127.0.0.1:3200';
const COOKIE = 'hsk_learner_session';
const TOKEN = 'learner-secret-token';
const KEY = '3f0f5b6e-8a2a-4d3e-9a52-0f2f1f9b7a11';

type Call = {
  path: string;
  options?: { token?: string; method?: string; body?: unknown };
};

function deps(respond: (call: Call) => Promise<unknown>) {
  const calls: Call[] = [];
  const value: OnboardingHandlerDependencies = {
    appOrigin: APP_ORIGIN,
    learnerCookieName: COOKIE,
    production: false,
    requestBackend: (async (path: string, options?: Call['options']) => {
      const call = { path, options };
      calls.push(call);
      return respond(call);
    }) as OnboardingHandlerDependencies['requestBackend'],
  };
  return { value, calls };
}

function request(
  path: string,
  init: {
    method?: string;
    origin?: string | null;
    body?: unknown;
    cookie?: boolean;
  } = {},
): NextRequest {
  const headers = new Headers();
  if (init.cookie !== false) headers.set('cookie', `${COOKIE}=${TOKEN}`);
  const origin = init.origin === undefined ? APP_ORIGIN : init.origin;
  if (origin !== null) headers.set('origin', origin);
  if (init.body !== undefined) headers.set('content-type', 'application/json');
  return new NextRequest(`${APP_ORIGIN}${path}`, {
    method: init.method ?? 'POST',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

function envelope(data: unknown) {
  return {
    success: true,
    data,
    meta: { requestId: 'req-1', timestamp: '2026-12-03T10:00:00.000Z' },
  };
}

function question(extra: Record<string, unknown> = {}) {
  return {
    key: 'pq_0123456789abcdef01234567',
    index: 1,
    type: 'mcq',
    skill: 'reading',
    content: '他在哪儿？',
    answers: {
      options: [
        { id: 'a', text: '学校' },
        { id: 'b', text: '商店' },
      ],
    },
    image: null,
    ...extra,
  };
}

function view(extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    status: 'in_progress',
    startedAt: '2026-12-03T10:00:00.000Z',
    expiresAt: '2026-12-04T10:00:00.000Z',
    serverNow: '2026-12-03T10:00:01.000Z',
    answeredCount: 0,
    maxQuestions: 20,
    question: question(),
    ...extra,
  };
}

function answerView(extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    accepted: true,
    replayed: false,
    answeredCount: 1,
    status: 'in_progress',
    nextQuestion: question({ index: 2 }),
    ...extra,
  };
}

function failure(status: number, code?: string): BackendRequestError {
  return new BackendRequestError({
    status,
    kind: 'unknown',
    message: 'backend detail that must stay on the server',
    retryable: false,
    ...(code === undefined ? {} : { code }),
  });
}

const answerBody = {
  questionKey: 'pq_0123456789abcdef01234567',
  answer: { choice: 'a' },
  idempotencyKey: KEY,
};

const writes = [
  {
    name: 'start',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementStart(r, d),
    body: { idempotencyKey: KEY },
    ok: () => envelope(view()),
    path: '/api/v1/onboarding/placements',
    sent: { idempotencyKey: KEY },
  },
  {
    name: 'answer',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementAnswer(r, '7', d),
    body: answerBody,
    ok: () => envelope(answerView()),
    path: '/api/v1/onboarding/placements/7/answers',
    sent: answerBody,
  },
  {
    name: 'abandon',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementAbandon(r, '7', d),
    body: {},
    ok: () => envelope({ id: 7, status: 'abandoned' }),
    path: '/api/v1/onboarding/placements/7/abandon',
    sent: {},
  },
];

describe.each(writes)('placement BFF $name', (route) => {
  it('attaches the learner token server-side and never returns it', async () => {
    const d = deps(async () => route.ok());
    const response = await route.run(
      request('/x', { body: route.body }),
      d.value,
    );

    expect(response.status).toBe(200);
    expect(d.calls).toEqual([
      {
        path: route.path,
        options: { token: TOKEN, method: 'POST', body: route.sent },
      },
    ]);
    const text = await response.text();
    expect(text).not.toContain(TOKEN);
    expect(JSON.stringify([...response.headers])).not.toContain(TOKEN);
    expect(text).not.toContain('requestId');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses a foreign or missing Origin before calling the backend', async () => {
    for (const origin of ['https://evil.test', null]) {
      const d = deps(async () => route.ok());
      const response = await route.run(
        request('/x', { body: route.body, origin }),
        d.value,
      );
      expect(response.status).toBe(403);
      expect(d.calls).toEqual([]);
    }
  });

  it('answers 401 without a learner cookie', async () => {
    const d = deps(async () => route.ok());
    const response = await route.run(
      request('/x', { body: route.body, cookie: false }),
      d.value,
    );
    expect(response.status).toBe(401);
    expect(d.calls).toEqual([]);
  });

  it('clears the session on a backend 401 and keeps it on consent', async () => {
    const expired = await route.run(
      request('/x', { body: route.body }),
      deps(async () => Promise.reject(failure(401))).value,
    );
    expect(expired.status).toBe(401);
    expect(expired.headers.get('set-cookie')).toContain(`${COOKIE}=;`);

    const consent = await route.run(
      request('/x', { body: route.body }),
      deps(async () => Promise.reject(failure(403, CONSENT_REQUIRED_CODE)))
        .value,
    );
    expect(consent.status).toBe(403);
    expect(consent.headers.get('x-hsk-consent')).toBe('required');
    expect(consent.headers.get('set-cookie')).toBeNull();
  });

  it('keeps 404 and 429, and turns anything unexpected into 503', async () => {
    for (const [backend, expected] of [
      [404, 404],
      [429, 429],
      [500, 503],
      [418, 503],
    ] as const) {
      const response = await route.run(
        request('/x', { body: route.body }),
        deps(async () => Promise.reject(failure(backend))).value,
      );
      expect(response.status).toBe(expected);
      expect(await response.text()).not.toContain('stay on the server');
    }
  });

  it('answers 503 for a malformed success envelope', async () => {
    const response = await route.run(
      request('/x', { body: route.body }),
      deps(async () => envelope({ nope: true })).value,
    );
    expect(response.status).toBe(503);
  });
});

describe('placement BFF input validation', () => {
  it('rejects a bad start body, extra fields and non-JSON', async () => {
    for (const body of [
      {},
      { idempotencyKey: 'not-a-uuid' },
      { idempotencyKey: KEY, userId: 1 },
    ]) {
      const d = deps(async () => envelope(view()));
      const response = await handlePlacementStart(
        request('/x', { body }),
        d.value,
      );
      expect(response.status).toBe(400);
      expect(d.calls).toEqual([]);
    }
  });

  it('rejects bad attempt ids and bad answer bodies without a backend call', async () => {
    for (const id of ['0', '07', 'abc', '2147483648', '1/../2']) {
      const d = deps(async () => envelope(answerView()));
      const response = await handlePlacementAnswer(
        request('/x', { body: answerBody }),
        id,
        d.value,
      );
      expect(response.status).toBe(404);
      const abandoned = await handlePlacementAbandon(
        request('/x', { body: {} }),
        id,
        d.value,
      );
      expect(abandoned.status).toBe(404);
      expect(d.calls).toEqual([]);
    }
    for (const body of [
      { ...answerBody, answer: null },
      { ...answerBody, answer: { choice: 'a', isCorrect: true } },
      { ...answerBody, answer: { order: [] } },
      { ...answerBody, questionKey: '' },
      { ...answerBody, questionKey: 'k'.repeat(65) },
      { ...answerBody, idempotencyKey: 'x' },
      { ...answerBody, score: 20 },
    ]) {
      const d = deps(async () => envelope(answerView()));
      const response = await handlePlacementAnswer(
        request('/x', { body }),
        '7',
        d.value,
      );
      expect(response.status).toBe(400);
      expect(d.calls).toEqual([]);
    }
  });

  it('accepts the four answer shapes of A.6b', async () => {
    for (const answer of [
      { choice: 'a' },
      { value: false },
      { text: '喝' },
      { order: ['t2', 't1'] },
    ]) {
      const d = deps(async () => envelope(answerView()));
      const response = await handlePlacementAnswer(
        request('/x', { body: { ...answerBody, answer } }),
        '7',
        d.value,
      );
      expect(response.status).toBe(200);
      expect(d.calls[0]?.options?.body).toEqual({ ...answerBody, answer });
    }
  });
});

describe('placement BFF conflicts', () => {
  it('forwards only the machine code of the 409s the screen can act on', async () => {
    const cases = [
      [
        'answer',
        [
          'PLACEMENT_QUESTION_MISMATCH',
          'PLACEMENT_NOT_IN_PROGRESS',
          'PLACEMENT_EXPIRED',
          'IDEMPOTENCY_KEY_REUSED',
        ],
      ],
      ['start', ['PLACEMENT_BANK_UNAVAILABLE']],
      ['abandon', ['PLACEMENT_NOT_IN_PROGRESS']],
    ] as const;
    for (const [name, codes] of cases) {
      const route = writes.find((w) => w.name === name);
      if (!route) throw new Error(name);
      for (const code of codes) {
        const response = await route.run(
          request('/x', { body: route.body }),
          deps(async () => Promise.reject(failure(409, code))).value,
        );
        expect(response.status).toBe(409);
        const body = (await response.json()) as {
          error: Record<string, unknown>;
        };
        expect(body.error.code).toBe(code);
        expect(body.error).not.toHaveProperty('details');
      }
      const unknown = await route.run(
        request('/x', { body: route.body }),
        deps(async () => Promise.reject(failure(409, 'SOMETHING_ELSE'))).value,
      );
      expect(unknown.status).toBe(503);
    }
  });

  it('keeps a 400 from the backend as 400', async () => {
    const response = await handlePlacementAnswer(
      request('/x', { body: answerBody }),
      '7',
      deps(async () => Promise.reject(failure(400, 'PLACEMENT_ANSWER_INVALID')))
        .value,
    );
    expect(response.status).toBe(400);
  });
});

describe('placement BFF current', () => {
  it('reads the live attempt without an Origin check and passes null through', async () => {
    for (const data of [view(), null]) {
      const d = deps(async () => envelope(data));
      const response = await handlePlacementCurrent(
        request('/x', { method: 'GET', origin: null }),
        d.value,
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, data });
      expect(d.calls).toEqual([
        {
          path: '/api/v1/onboarding/placements/current',
          options: { token: TOKEN, method: 'GET' },
        },
      ]);
    }
  });
});

describe('placement BFF current errors', () => {
  const read = (backend: BackendRequestError, cookie = true) =>
    handlePlacementCurrent(
      request('/x', { method: 'GET', cookie }),
      deps(async () => Promise.reject(backend)).value,
    );

  it('maps backend failures like the writes do', async () => {
    expect((await read(failure(404), false)).status).toBe(401);
    const expired = await read(failure(401));
    expect(expired.status).toBe(401);
    expect(expired.headers.get('set-cookie')).toContain(`${COOKIE}=;`);
    for (const [backend, expected] of [
      [404, 404],
      [429, 429],
      [500, 503],
      [409, 503],
    ] as const) {
      const response = await read(failure(backend));
      expect(response.status).toBe(expected);
      expect(await response.text()).not.toContain('stay on the server');
    }
  });
});

describe('placement BFF never leaks answers (R1, R11)', () => {
  it('lists the same forbidden keys as the backend e2e', () => {
    expect([...PLACEMENT_FORBIDDEN_KEYS].sort()).toEqual(
      [
        'correctAnswer',
        'explanation',
        'acceptedTexts',
        'caseSensitive',
        'tokenIds',
        'optionId',
        'isCorrect',
        'contentHash',
        'questionId',
        'questionVersion',
        'rung',
        'levelId',
        'levelCode',
        'score',
        'correctCount',
        'recommendedLevelId',
        'detailSnapshot',
        'seed',
      ].sort(),
    );
  });

  it.each(PLACEMENT_FORBIDDEN_KEYS)(
    'fails closed when the backend sends %s',
    async (key) => {
      const leaked = question({ [key]: 'LEAKED-VALUE' });
      const responses = await Promise.all([
        handlePlacementStart(
          request('/x', { body: { idempotencyKey: KEY } }),
          deps(async () => envelope(view({ question: leaked }))).value,
        ),
        handlePlacementCurrent(
          request('/x', { method: 'GET' }),
          deps(async () => envelope(view({ [key]: 'LEAKED-VALUE' }))).value,
        ),
        handlePlacementAnswer(
          request('/x', { body: answerBody }),
          '7',
          deps(async () => envelope(answerView({ nextQuestion: leaked })))
            .value,
        ),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain('LEAKED-VALUE');
      }
    },
  );

  it('forwards only the allow-listed fields of the view', async () => {
    const response = await handlePlacementStart(
      request('/x', { body: { idempotencyKey: KEY } }),
      deps(async () =>
        envelope(
          view({
            internalNote: 'x',
            question: question({ teacherNote: 'y' }),
          }),
        ),
      ).value,
    );
    expect(await response.json()).toEqual({ success: true, data: view() });
  });
});

describe('backend client allow-list', () => {
  it('lets the four A.6b paths through and nothing next to them', async () => {
    const seen: string[] = [];
    const client = createBackendClient({
      baseUrl: 'http://backend.invalid',
      timeoutMs: 1000,
      fetchImpl: (async (url: URL | string) => {
        seen.push(new URL(String(url)).pathname);
        return new Response(JSON.stringify(envelope(null)), {
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch,
    });
    const allowed = [
      '/api/v1/onboarding/placements',
      '/api/v1/onboarding/placements/current',
      '/api/v1/onboarding/placements/7/answers',
      '/api/v1/onboarding/placements/7/abandon',
    ];
    for (const path of allowed) await client.request(path);
    expect(seen).toEqual(allowed);
    for (const path of [
      '/api/v1/onboarding/placements/7',
      '/api/v1/onboarding/placements/7/apply',
      '/api/v1/onboarding/placements/current?x=1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        status: 400,
      });
    }
    expect(seen).toEqual(allowed);
  });
});
