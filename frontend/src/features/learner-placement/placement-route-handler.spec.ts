// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import {
  BackendRequestError,
  CONSENT_REQUIRED_CODE,
} from '@/lib/api/api-error';
import { createBackendClient } from '@/lib/api/backend-client';
import type { OnboardingHandlerDependencies } from '@/features/onboarding/onboarding-route-handler';

import {
  PLACEMENT_FORBIDDEN_KEYS,
  PLACEMENT_RESULT_FORBIDDEN_KEYS,
  PLACEMENT_REVIEW_FORBIDDEN_KEYS,
} from './placement-forbidden-keys';
import {
  handlePlacementAbandon,
  handlePlacementAnswer,
  handlePlacementApply,
  handlePlacementCurrent,
  handlePlacementLatestResult,
  handlePlacementResult,
  handlePlacementReview,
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

function resultView(extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    status: 'completed',
    completedAt: '2026-12-03T10:12:00.000Z',
    durationSeconds: 760,
    recommendedLevel: { id: 2, code: 'HSK2', name: 'HSK 2' },
    recommendedBand: null,
    atLeast: false,
    confidence: 'sufficient',
    confidenceReasons: [],
    finishReason: 'converged',
    answeredCount: 8,
    correctCount: 5,
    skills: [{ skill: 'reading', answered: 6, correct: 4 }],
    applied: { appliedAt: null, learningPlanId: null },
    currentGoal: { id: 12, targetLevelId: 3, targetBand: 3 },
    ...extra,
  };
}

function reviewItem(extra: Record<string, unknown> = {}) {
  return {
    index: 1,
    type: 'mcq',
    skill: 'reading',
    content: '他在哪儿？',
    answers: { options: [{ id: 'a', text: '学校' }] },
    image: { mediaId: 12, kind: 'image' },
    learnerAnswer: { choice: 'a' },
    correctAnswer: { optionId: 'a' },
    isCorrect: true,
    explanation: 'Vì…',
    ...extra,
  };
}

const reads = [
  {
    name: 'latest-result',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementLatestResult(r, d),
    path: '/api/v1/onboarding/placements/latest-result',
    data: () => resultView(),
  },
  {
    name: 'result',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementResult(r, '7', d),
    path: '/api/v1/onboarding/placements/7/result',
    data: () => resultView(),
  },
  {
    name: 'review',
    run: (r: NextRequest, d: OnboardingHandlerDependencies) =>
      handlePlacementReview(r, '7', d),
    path: '/api/v1/onboarding/placements/7/review',
    data: () => ({ id: 7, items: [reviewItem()] }),
  },
];

const get = (cookie = true) =>
  request('/x', { method: 'GET', origin: null, cookie });

describe.each(reads)('placement BFF $name (read)', (route) => {
  it('attaches the learner token, strips unknown fields and never returns it', async () => {
    const d = deps(async () =>
      envelope({ ...route.data(), internalNote: 'x' }),
    );
    const response = await route.run(get(), d.value);

    expect(response.status).toBe(200);
    expect(d.calls).toEqual([
      { path: route.path, options: { token: TOKEN, method: 'GET' } },
    ]);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ success: true, data: route.data() });
    expect(text).not.toContain(TOKEN);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('needs a session, forwards "not completed" without details and maps errors', async () => {
    expect(
      (await route.run(get(false), deps(async () => null).value)).status,
    ).toBe(401);

    const unfinished = await route.run(
      get(),
      deps(async () => Promise.reject(failure(409, 'PLACEMENT_NOT_COMPLETED')))
        .value,
    );
    expect(unfinished.status).toBe(409);
    const body = (await unfinished.json()) as {
      error: Record<string, unknown>;
    };
    expect(body.error.code).toBe('PLACEMENT_NOT_COMPLETED');
    expect(body).not.toHaveProperty('data');
    expect(body.error).not.toHaveProperty('details');

    for (const [backend, expected] of [
      [404, 404],
      [429, 429],
      [500, 503],
    ] as const) {
      const response = await route.run(
        get(),
        deps(async () => Promise.reject(failure(backend))).value,
      );
      expect(response.status).toBe(expected);
    }
  });
});

describe('placement BFF result allow-list (R11)', () => {
  it('forbids the same keys as the running test except the counts the result shows', () => {
    expect(
      PLACEMENT_FORBIDDEN_KEYS.filter(
        (key) => !PLACEMENT_RESULT_FORBIDDEN_KEYS.includes(key),
      ),
    ).toEqual(['correctCount']);
  });

  it.each(PLACEMENT_RESULT_FORBIDDEN_KEYS)(
    'result and latest-result fail closed on %s',
    async (key) => {
      for (const run of [reads[0], reads[1]]) {
        const response = await run!.run(
          get(),
          deps(async () => envelope(resultView({ [key]: 'LEAKED' }))).value,
        );
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain('LEAKED');
      }
    },
  );

  // Written out, so it still holds if the list above ever loses the key.
  it('never lets detailSnapshot through result or latest-result', async () => {
    const leaked = resultView({ detailSnapshot: { items: [] } });
    for (const response of [
      await handlePlacementResult(
        get(),
        '7',
        deps(async () => envelope(leaked)).value,
      ),
      await handlePlacementLatestResult(
        get(),
        deps(async () => envelope(leaked)).value,
      ),
    ]) {
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain('detailSnapshot');
    }
  });

  it('passes null through when there is no completed attempt', async () => {
    const response = await handlePlacementLatestResult(
      get(),
      deps(async () => envelope(null)).value,
    );
    expect(await response.json()).toEqual({ success: true, data: null });
  });

  it('answers 404 for a bad id without a backend call', async () => {
    for (const id of ['0', 'abc', '2147483648']) {
      const d = deps(async () => envelope(resultView()));
      for (const run of [handlePlacementResult, handlePlacementReview]) {
        expect((await run(get(), id, d.value)).status).toBe(404);
      }
      expect(d.calls).toEqual([]);
    }
  });
});

describe('placement BFF review allow-list (Q378)', () => {
  it('carries the key of a completed attempt in every answer shape', async () => {
    const items = [
      reviewItem(),
      reviewItem({
        index: 2,
        type: 'true_false',
        answers: {},
        image: null,
        learnerAnswer: { value: false },
        correctAnswer: { value: true },
        isCorrect: false,
        explanation: null,
      }),
      reviewItem({
        index: 3,
        type: 'fill_blank',
        answers: {},
        learnerAnswer: { text: '喝' },
        correctAnswer: { acceptedTexts: ['喝'], caseSensitive: false },
      }),
      reviewItem({
        index: 4,
        type: 'arrange_sentence',
        answers: { tokens: [{ id: 't1', text: '我' }] },
        learnerAnswer: { order: ['t1'] },
        correctAnswer: { tokenIds: ['t1'] },
      }),
    ];
    const response = await handlePlacementReview(
      get(),
      '7',
      deps(async () => envelope({ id: 7, items })).value,
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { id: 7, items },
    });
  });

  it.each(PLACEMENT_REVIEW_FORBIDDEN_KEYS)(
    'still fails closed on the snapshot key %s',
    async (key) => {
      const response = await handlePlacementReview(
        get(),
        '7',
        deps(async () =>
          envelope({ id: 7, items: [reviewItem({ [key]: 'LEAKED' })] }),
        ).value,
      );
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain('LEAKED');
    },
  );

  it('never lets an unfinished attempt through', async () => {
    // A 409 whose details carry the pending question.
    const refused = await handlePlacementReview(
      get(),
      '7',
      deps(async () => Promise.reject(failure(409, 'PLACEMENT_NOT_COMPLETED')))
        .value,
    );
    expect(refused.status).toBe(409);
    // A backend that answered with the running view instead of a review.
    const running = await handlePlacementReview(
      get(),
      '7',
      deps(async () => envelope(view({ question: question() }))).value,
    );
    expect(running.status).toBe(503);
    expect(await running.text()).not.toContain('他在哪儿');
  });
});

describe('placement BFF apply', () => {
  const body = { idempotencyKey: KEY, expectedGoalId: 12 };
  const applied = {
    placementId: 7,
    goal: { id: 13, targetLevelId: 2, dailyMinutes: 15 },
    learningPlan: { id: 44, items: [{ id: 1 }] },
  };

  it('checks Origin and cookie, rebuilds the body and returns only ids', async () => {
    for (const origin of ['https://evil.test', null]) {
      const d = deps(async () => envelope(applied));
      const response = await handlePlacementApply(
        request('/x', { body, origin }),
        '7',
        d.value,
      );
      expect(response.status).toBe(403);
      expect(d.calls).toEqual([]);
    }
    expect(
      (
        await handlePlacementApply(
          request('/x', { body, cookie: false }),
          '7',
          deps(async () => envelope(applied)).value,
        )
      ).status,
    ).toBe(401);

    const d = deps(async () => envelope(applied));
    const response = await handlePlacementApply(
      request('/x', { body }),
      '7',
      d.value,
    );
    expect(response.status).toBe(200);
    expect(d.calls).toEqual([
      {
        path: '/api/v1/onboarding/placements/7/apply',
        options: { token: TOKEN, method: 'POST', body },
      },
    ]);
    expect(await response.json()).toEqual({
      success: true,
      data: { placementId: 7, goal: { id: 13 }, learningPlan: { id: 44 } },
    });
  });

  it('requires expectedGoalId (or null) and a uuid key, nothing else', async () => {
    for (const bad of [
      { idempotencyKey: KEY },
      { idempotencyKey: KEY, expectedGoalId: 0 },
      { idempotencyKey: KEY, expectedGoalId: '12' },
      { idempotencyKey: 'x', expectedGoalId: 12 },
      { ...body, targetLevelId: 9 },
    ]) {
      const d = deps(async () => envelope(applied));
      const response = await handlePlacementApply(
        request('/x', { body: bad }),
        '7',
        d.value,
      );
      expect(response.status).toBe(400);
      expect(d.calls).toEqual([]);
    }
    const d = deps(async () => envelope(applied));
    await handlePlacementApply(
      request('/x', { body: { ...body, expectedGoalId: null } }),
      '7',
      d.value,
    );
    expect(d.calls[0]?.options?.body).toEqual({
      idempotencyKey: KEY,
      expectedGoalId: null,
    });
  });

  it('forwards the apply conflict codes; another 409 stays a bare 409', async () => {
    for (const code of [
      'PLACEMENT_NOT_COMPLETED',
      'PLACEMENT_ALREADY_APPLIED',
      'PLACEMENT_GOAL_CHANGED',
      'PLACEMENT_GOAL_REQUIRED',
      'PLACEMENT_NOT_APPLICABLE',
      'IDEMPOTENCY_KEY_REUSED',
    ]) {
      const response = await handlePlacementApply(
        request('/x', { body }),
        '7',
        deps(async () => Promise.reject(failure(409, code))).value,
      );
      expect(response.status).toBe(409);
      expect(
        ((await response.json()) as { error: { code?: string } }).error.code,
      ).toBe(code);
    }
    // A.6: the recommended level has no ready lesson.
    const bare = await handlePlacementApply(
      request('/x', { body }),
      '7',
      deps(async () => Promise.reject(failure(409, 'CONFLICT'))).value,
    );
    expect(bare.status).toBe(409);
    const text = await bare.text();
    expect(text).not.toContain('CONFLICT"');
    expect(text).not.toContain('stay on the server');
  });

  it('fails closed on a forbidden key in the applied goal or plan', async () => {
    const response = await handlePlacementApply(
      request('/x', { body }),
      '7',
      deps(async () =>
        envelope({
          ...applied,
          learningPlan: { id: 44, detailSnapshot: 'LEAKED' },
        }),
      ).value,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('LEAKED');
  });

  it('keeps consent, 404 and 429, and turns the rest into 503', async () => {
    for (const [error, expected] of [
      [failure(403, CONSENT_REQUIRED_CODE), 403],
      [failure(404), 404],
      [failure(429), 429],
      [failure(500), 503],
    ] as const) {
      const response = await handlePlacementApply(
        request('/x', { body }),
        '7',
        deps(async () => Promise.reject(error)).value,
      );
      expect(response.status).toBe(expected);
    }
  });
});

describe('backend client allow-list', () => {
  it('lets the A.6b paths through and nothing next to them', async () => {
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
      '/api/v1/onboarding/placements/latest-result',
      '/api/v1/onboarding/placements/7/result',
      '/api/v1/onboarding/placements/7/review',
      '/api/v1/onboarding/placements/7/apply',
    ];
    for (const path of allowed) await client.request(path);
    expect(seen).toEqual(allowed);
    for (const path of [
      '/api/v1/onboarding/placements/7',
      '/api/v1/onboarding/placements/7/media-grants',
      '/api/v1/onboarding/placements/current?x=1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        status: 400,
      });
    }
    expect(seen).toEqual(allowed);
  });
});
