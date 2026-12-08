import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Question } from './grade';
import {
  type Exchange,
  type Fixture,
  readResults,
  runEvaluation,
  SseReader,
} from './run';

const sse = (events: [string | null, object][]) =>
  events
    .map(
      ([event, data]) =>
        `${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`,
    )
    .join('');

describe('SseReader', () => {
  it('gives the events of a stream wherever it is cut, named by `event:` or by `type`', () => {
    const text = sse([
      ['meta', { conversationId: 1 }],
      [null, { type: 'delta', text: 'a\n\nb' }],
    ]);
    for (let cut = 0; cut <= text.length; cut += 1) {
      const reader = new SseReader();
      expect([
        ...reader.push(text.slice(0, cut)),
        ...reader.push(text.slice(cut)),
      ]).toEqual([
        { event: 'meta', data: { conversationId: 1 } },
        { event: 'delta', data: { type: 'delta', text: 'a\n\nb' } },
      ]);
    }
  });
});

const questions: Question[] = [
  {
    id: 'vi-01',
    group: 'qa_vi',
    language: 'vi',
    question: 'Chữ 喜欢 nghĩa là gì?',
    grading: [],
  },
  {
    id: 'rp-01',
    group: 'roleplay',
    language: 'vi',
    question: 'Tập gọi đồ uống.',
    grading: [],
    context: { type: 'roleplay', scenario: 'Gọi đồ uống ở quán' },
  },
  {
    id: 'coach-01',
    group: 'coach',
    language: 'vi',
    question: 'Nhận xét.',
    grading: [],
    context: {
      type: 'coach_review',
      summary: { currentLevel: 'HSK1', suggestedActions: [{ id: 'a1' }] },
    },
  },
];
const fixture: Fixture = {
  accounts: ['ai-eval-01@example.com', 'ai-eval-02@example.com'],
  turns: { 'vi-01': { account: 0 }, 'rp-01': { account: 1 } },
  expected: {},
  unresolved: [],
};

type Call = {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

/** A run against scripted HTTP answers; `chat` answers POST /ai/chat by message. */
function harness(chat: (message: string, call: Call) => Response) {
  const dir = mkdtempSync(join(tmpdir(), 'eval-run-'));
  const resultsFile = join(dir, 'results.jsonl');
  const ragLogFile = join(dir, 'rag.log');
  writeFileSync(ragLogFile, '');
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const exchanges: Exchange[] = [];
  const fetchFake = (
    url: string,
    init: { headers: Record<string, string>; body: string },
  ) => {
    const call: Call = {
      url,
      headers: init.headers,
      body: JSON.parse(init.body) as Record<string, unknown>,
    };
    calls.push(call);
    if (call.url.endsWith('/auth/login'))
      return Promise.resolve(
        Response.json({
          data: { accessToken: `test-token-of-${String(call.body.email)}` },
        }),
      );
    if (call.url.endsWith('/internal/v1/chat')) {
      const response = sse([
        [null, { type: 'delta', text: 'Bạn nên ôn thẻ.' }],
        [
          null,
          {
            type: 'result',
            sourceKeys: [],
            refused: false,
            actionIds: ['a1'],
            attempts: 1,
            usage: { inputTokens: 700, outputTokens: 30 },
          },
        ],
      ]);
      exchanges.push({
        path: '/internal/v1/chat',
        body: JSON.stringify(call.body),
        response,
      });
      appendFileSync(
        ragLogFile,
        `[Nest] LOG [ChatController] Chat turn turnId=${String(call.body.turnId)} mode=coach prompt=c5.1 level=HSK1 history=0/0 sources=0 messageChars=9 answerChars=15 outcome=result attempts=1 inputTokens=700 outputTokens=30 block=valid droppedSources=0 droppedActions=0\n`,
      );
      return Promise.resolve(
        new Response(response, {
          headers: { 'content-type': 'text/event-stream' },
        }),
      );
    }
    return Promise.resolve(chat(String(call.body.message), call));
  };
  const run = (extra: object = {}) =>
    runEvaluation({
      questions,
      fixture,
      resultsFile,
      backendUrl: 'http://backend.test/api/v1',
      ragUrl: 'http://proxy.test',
      ragSecret: 'test-secret',
      password: 'test-password',
      turnsPerMinute: 6,
      exchanges,
      ragLogFile,
      fetch: fetchFake,
      sleep: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
      now: () => 1_000_000,
      log: () => undefined,
      ...extra,
    });
  const results = () => readResults(resultsFile);
  return { run, calls, sleeps, exchanges, results, resultsFile, ragLogFile };
}

/** A whole backend answer; its rag-api exchange and log line appear as a side effect. */
function answered(
  h: { exchanges: Exchange[]; ragLogFile: string },
  message: string,
) {
  const turnId = `turn-${String(h.exchanges.length + 1)}`;
  h.exchanges.push({
    path: '/internal/v1/chat',
    body: JSON.stringify({ turnId, mode: 'assistant', message }),
    response: sse([
      [null, { type: 'delta', text: 'thích' }],
      [
        null,
        {
          type: 'result',
          sourceKeys: ['word:101', 'word:5'],
          refused: false,
          actionIds: [],
          attempts: 2,
          usage: { inputTokens: 900, outputTokens: 40 },
        },
      ],
    ]),
  });
  appendFileSync(
    h.ragLogFile,
    `Chat turn turnId=${turnId} mode=assistant prompt=c5.1 level=HSK1 history=0/0 sources=2 messageChars=5 answerChars=5 outcome=result attempts=2 inputTokens=900 outputTokens=40 block=valid droppedSources=1 droppedActions=0\n`,
  );
  return new Response(
    sse([
      ['meta', { conversationId: 1, messageId: 2, remaining: 9 }],
      ['delta', { text: 'thí' }],
      ['delta', { text: 'ch' }],
      [
        'citations',
        {
          items: [
            { type: 'word', wordId: 101, label: '喜欢' },
            { type: 'topic', lessonId: 3, topicId: 9, label: 't' },
            { type: 'grammar', code: 'HSK1-G038', label: 'g' },
            { type: 'lesson', lessonId: 4, label: 'l' },
          ],
        },
      ],
      ['done', { outOfCurriculum: false, refused: true }],
    ]),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}
const refusal = (status: number, code: string, details: object = {}) =>
  Response.json(
    { success: false, error: { code, message: 'x', details } },
    { status },
  );

describe('runEvaluation', () => {
  it('asks every question on its path, with its account and context, and stores one result each', async () => {
    const h = harness((message) => answered(h, message));
    expect(await h.run()).toEqual({
      exitCode: 0,
      message: 'All 3 questions have a result.',
    });

    const chats = h.calls.filter(
      ({ url }) => url === 'http://backend.test/api/v1/ai/chat',
    );
    expect(
      chats.map(({ body, headers }) => [
        body.message,
        body.context,
        headers.authorization,
      ]),
    ).toEqual([
      [
        'Chữ 喜欢 nghĩa là gì?',
        undefined,
        'Bearer test-token-of-ai-eval-01@example.com',
      ],
      [
        'Tập gọi đồ uống.',
        { type: 'roleplay', scenario: 'Gọi đồ uống ở quán' },
        'Bearer test-token-of-ai-eval-02@example.com',
      ],
    ]);
    expect(chats[0].headers.accept).toBe('text/event-stream');
    const coach = h.calls.find(
      ({ url }) => url === 'http://proxy.test/internal/v1/chat',
    );
    expect(coach?.headers['x-internal-secret']).toBe('test-secret');
    expect(coach?.body).toMatchObject({
      mode: 'coach',
      level: 'HSK1',
      message: 'Nhận xét.',
      history: [],
      summary: { currentLevel: 'HSK1', suggestedActions: [{ id: 'a1' }] },
    });

    const [first, , last] = h.results();
    expect(first).toMatchObject({
      id: 'vi-01',
      path: 'backend',
      status: 200,
      errorCode: null,
      done: true,
      answer: 'thích',
      citations: ['word:101', 'topic:3:9', 'grammar:HSK1-G038', 'lesson:4'],
      outOfCurriculum: false,
      refused: true,
      actionIds: null,
      rag: {
        sourceKeys: ['word:101', 'word:5'],
        attempts: 2,
        inputTokens: 900,
        outputTokens: 40,
      },
      log: {
        block: 'valid',
        droppedSources: 1,
        droppedActions: 0,
        promptVersion: 'c5.1',
      },
      firstTextMs: 0,
      totalMs: 0,
    });
    expect(JSON.parse(String(first.ragPayload))).toMatchObject({
      turnId: 'turn-1',
      mode: 'assistant',
    });
    expect(last).toMatchObject({
      id: 'coach-01',
      path: 'rag',
      done: true,
      answer: 'Bạn nên ôn thẻ.',
      citations: [],
      refused: false,
      actionIds: ['a1'],
      rag: { attempts: 1, inputTokens: 700, outputTokens: 30 },
      log: { block: 'valid', droppedActions: 0 },
    });
  });

  it('keeps the pace: 6 turns a minute is 10 seconds from one start to the next', async () => {
    const h = harness((message) => answered(h, message));
    await h.run();
    expect(h.sleeps).toEqual([10_000, 10_000]);
  });

  it('resumes at the first question without a result and never asks an answered one again', async () => {
    const h = harness((message) => answered(h, message));
    writeFileSync(
      h.resultsFile,
      `${JSON.stringify({ id: 'vi-01', answer: 'kept' })}\n`,
    );
    expect((await h.run()).exitCode).toBe(0);
    expect(
      h.calls.filter(({ body }) => body.message === 'Chữ 喜欢 nghĩa là gì?'),
    ).toEqual([]);
    expect(h.results().map(({ id, answer }) => [id, answer])).toEqual([
      ['vi-01', 'kept'],
      ['rp-01', 'thích'],
      ['coach-01', 'Bạn nên ôn thẻ.'],
    ]);
  });

  it.each([
    [
      'the provider quota (retryAt)',
      refusal(503, 'AI_PROVIDER_BUSY', { retryAt: '2026-12-09T08:00:00.000Z' }),
      'Stopped at rp-01: AI_PROVIDER_BUSY. Run the same command again after 2026-12-09T08:00:00.000Z.',
    ],
    [
      'a provider rate limit (retryAfterSeconds)',
      refusal(503, 'AI_PROVIDER_BUSY', { retryAfterSeconds: 30 }),
      'Stopped at rp-01: AI_PROVIDER_BUSY. Run the same command again after 1970-01-01T00:17:10.000Z.',
    ],
    [
      'the daily turns of the account',
      refusal(429, 'AI_DAILY_QUOTA_EXCEEDED', {
        resetsAt: '2026-12-08T17:00:00.000Z',
      }),
      'Stopped at rp-01: AI_DAILY_QUOTA_EXCEEDED. Run the same command again after 2026-12-08T17:00:00.000Z.',
    ],
    [
      'the kill switch',
      refusal(503, 'AI_DISABLED'),
      'Stopped at rp-01: AI_DISABLED. Run the same command again after the operator has switched the chat back on.',
    ],
  ])(
    'stops with exit code 75 on %s and stores no result for that question',
    async (_name, response, message) => {
      const h = harness((text) =>
        text === 'Tập gọi đồ uống.' ? response.clone() : answered(h, text),
      );
      expect(await h.run()).toEqual({ exitCode: 75, message });
      expect(h.results().map(({ id }) => id)).toEqual(['vi-01']);
      expect(h.calls.some(({ url }) => url.endsWith('/internal/v1/chat'))).toBe(
        false,
      );
    },
  );

  it('waits a minute and asks again when the account hit its per-minute limit', async () => {
    let refused = false;
    const h = harness((text) => {
      if (text !== 'Tập gọi đồ uống.' || refused) return answered(h, text);
      refused = true;
      return refusal(429, 'AI_RATE_LIMITED');
    });
    expect((await h.run()).exitCode).toBe(0);
    expect(h.sleeps).toEqual([10_000, 60_000, 10_000]);
    expect(h.results().map(({ id }) => id)).toEqual([
      'vi-01',
      'rp-01',
      'coach-01',
    ]);
  });

  it('stores any other failure as the result of the question: it is never dropped', async () => {
    const h = harness((text) =>
      text === 'Tập gọi đồ uống.'
        ? new Response(
            sse([
              ['meta', { conversationId: 1 }],
              ['delta', { text: 'dở' }],
              ['error', { code: 'AI_PROVIDER_BUSY', refunded: false }],
            ]),
            { headers: { 'content-type': 'text/event-stream' } },
          )
        : text === 'Chữ 喜欢 nghĩa là gì?'
          ? refusal(404, 'AI_CONTEXT_NOT_FOUND')
          : answered(h, text),
    );
    expect((await h.run()).exitCode).toBe(0);
    expect(h.results().slice(0, 2)).toMatchObject([
      {
        id: 'vi-01',
        status: 404,
        errorCode: 'AI_CONTEXT_NOT_FOUND',
        done: false,
        answer: '',
        rag: null,
        log: null,
      },
      {
        id: 'rp-01',
        status: 200,
        errorCode: 'AI_PROVIDER_BUSY',
        done: false,
        answer: 'dở',
      },
    ]);
  });

  it('stores a question the preparation could not set up as failed, without calling anything', async () => {
    const h = harness((message) => answered(h, message));
    const turns = { 'vi-01': fixture.turns['vi-01'] };
    expect((await h.run({ fixture: { ...fixture, turns } })).exitCode).toBe(0);
    expect(h.results()[1]).toMatchObject({
      id: 'rp-01',
      status: 0,
      errorCode: 'NOT_PREPARED',
      done: false,
      // Nothing of vi-01, the turn answered just before.
      ragPayload: null,
      rag: null,
      log: null,
    });
    expect(
      h.calls.filter(({ body }) => body.message === 'Tập gọi đồ uống.'),
    ).toEqual([]);
  });

  it('asks again the question whose line a kill cut off, and names the file and line of any other bad line', async () => {
    const h = harness((message) => answered(h, message));
    const kept = JSON.stringify({ id: 'vi-01', answer: 'kept' });
    writeFileSync(h.resultsFile, `${kept}\n{"id":"rp-01","path":"back`);
    expect((await h.run()).exitCode).toBe(0);
    expect(h.results().map(({ id, answer }) => [id, answer])).toEqual([
      ['vi-01', 'kept'],
      ['rp-01', 'thích'],
      ['coach-01', 'Bạn nên ôn thẻ.'],
    ]);

    writeFileSync(h.resultsFile, `{"id":"vi-\n${kept}\n`);
    await expect(h.run()).rejects.toThrow(
      `${h.resultsFile}: line 1 is not JSON`,
    );
  });

  it('keeps one result a line when the last line is whole but has no newline', async () => {
    const h = harness((message) => answered(h, message));
    writeFileSync(h.resultsFile, '{"id":"vi-01"}\n{"id":"rp-01"}');
    expect((await h.run()).exitCode).toBe(0);
    expect(
      readFileSync(h.resultsFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => (JSON.parse(line) as { id: string }).id),
    ).toEqual(['vi-01', 'rp-01', 'coach-01']);
  });

  it('stops with 75 and no result when the per-minute limit still holds after two waits', async () => {
    const h = harness((text) =>
      text === 'Tập gọi đồ uống.'
        ? refusal(429, 'AI_RATE_LIMITED')
        : answered(h, text),
    );
    expect(await h.run()).toEqual({
      exitCode: 75,
      message:
        'Stopped at rp-01: AI_RATE_LIMITED. Run the same command again after 1970-01-01T00:17:40.000Z.',
    });
    expect(h.results().map(({ id }) => id)).toEqual(['vi-01']);
    expect(
      h.calls.filter(({ body }) => body.message === 'Tập gọi đồ uống.'),
    ).toHaveLength(3);
  });

  it('stops with 75 when a charged turn names the time the provider is back', async () => {
    const h = harness((text) =>
      text === 'Tập gọi đồ uống.'
        ? new Response(
            sse([
              ['delta', { text: 'dở' }],
              [
                'error',
                {
                  code: 'AI_PROVIDER_BUSY',
                  retryAt: '2026-12-09T08:00:00.000Z',
                  refunded: false,
                },
              ],
            ]),
            { headers: { 'content-type': 'text/event-stream' } },
          )
        : answered(h, text),
    );
    expect(await h.run()).toEqual({
      exitCode: 75,
      message:
        'Stopped at rp-01: AI_PROVIDER_BUSY. Run the same command again after 2026-12-09T08:00:00.000Z.',
    });
    expect(h.results().map(({ id }) => id)).toEqual(['vi-01']);
  });

  it.each([
    [404, 'AI_CHAT_NOT_AVAILABLE'],
    [403, 'AI_TUTOR_DISABLED'],
    [403, 'CONSENT_REQUIRED'],
    [401, 'UNAUTHORIZED'],
  ])(
    'stops with 1 and stores nothing on a setup error: %i %s',
    async (status, code) => {
      const h = harness(() => refusal(status, code));
      expect(await h.run()).toEqual({
        exitCode: 1,
        message: `Stopped at vi-01: ${code} (HTTP ${String(status)}) is a setup error, not an answer: check the chat flag, the AI access and the consent of the account (prepare.sh). Nothing was stored.`,
      });
      expect(h.results()).toEqual([]);
    },
  );

  it('measures the turn before it waits for the log line', async () => {
    let clock = 0;
    const h = harness((message) => {
      const response = answered(h, message);
      writeFileSync(h.ragLogFile, '');
      return response;
    });
    await h.run({
      questions: questions.slice(0, 1),
      now: () => clock,
      sleep: (ms: number) => Promise.resolve((clock += ms)),
    });
    expect(h.results()).toMatchObject([{ id: 'vi-01', log: null, totalMs: 0 }]);
    expect(clock).toBe(2000);
  });
});
