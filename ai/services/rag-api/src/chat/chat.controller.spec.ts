import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../app';
import { loadConfig } from '../config/env';
import { PG_POOL } from '../database/pg-pool';
import {
  CHAT_PROVIDER,
  type ChatChunk,
  type ChatInput,
  ProviderError,
} from '../provider/chat-provider';
import { FakeProvider } from '../provider/fake.provider';
import { readDataBlock } from './prompt';

const SECRET = 'test-internal-secret-0123456789abcdef';
const config = loadConfig({
  NODE_ENV: 'test',
  AI_RAG_SHARED_SECRET: SECRET,
  AI_PROVIDER: 'fake',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
});

const MESSAGE = '喜欢 nghĩa là gì? test-message-marker';
const base = {
  turnId: 'turn-0001',
  mode: 'assistant',
  level: 'HSK2',
  message: MESSAGE,
  history: [] as { role: string; text: string }[],
};
const question = {
  source: 'exam',
  type: 'single_choice',
  passage: 'test-passage-marker 我喜欢喝茶。',
  content: '他喜欢喝什么？',
  options: ['茶', '水'],
  learnerAnswer: '水',
  correctAnswer: '茶',
  hasUnseenMedia: false,
};
const summary = {
  currentLevel: 'HSK2',
  targetLevel: null,
  lessons: { completed: 7, inProgress: 1, daysSinceLastActivity: 3 },
  exams: [],
  review: { dueToday: 18, frequentLapses: ['几'] },
  weakSkills: ['listening'],
  suggestedActions: [
    {
      id: 'a1',
      label: 'Ôn 18 thẻ test-label-marker',
      target: { type: 'review' },
    },
    { id: 'a2', label: 'Ôn từ hay quên', target: { type: 'review' } },
  ],
};
const roleplay = {
  ...base,
  mode: 'roleplay',
  scenario: 'tập gọi món test-scenario-marker',
};
const explain = { ...base, mode: 'explain', question };
const coach = { ...base, mode: 'coach', summary };
const ROWS = [
  {
    sourceKey: 'word:101',
    title: '喜欢 xǐhuan',
    content: '(động từ) thích test-content-marker',
    citation: { type: 'word', label: '喜欢 xǐhuan', wordId: 101 },
    appPath: '/learn/dictionary/101',
    score: 0.9,
  },
  {
    sourceKey: 'grammar:HSK1-G001',
    title: 'Câu chữ 是',
    content: 'A 是 B',
    citation: { type: 'grammar', label: 'Câu chữ 是', code: 'HSK1-G001' },
    appPath: null,
    score: 0.8,
  },
];
const USAGE = { inputTokens: 321, outputTokens: 45, attempts: 2 };
const block = (sources: string[], refused = false, actions: string[] = []) =>
  `\n\n<<<HSK_RESULT>>>\n${JSON.stringify({ sources, refused, actions })}`;

type Db = {
  query(text: string, values: unknown[]): Promise<{ rows: unknown[] }>;
};

describe('POST /internal/v1/chat (M7.4c5)', () => {
  let app: INestApplication;
  let base_: string;
  let provider: FakeProvider;
  let query: jest.SpiedFunction<Db['query']>;
  let logged: string;

  beforeAll(async () => {
    logged = '';
    const write = (chunk: unknown) => {
      logged += String(chunk);
      return true;
    };
    jest.spyOn(process.stdout, 'write').mockImplementation(write);
    jest.spyOn(process.stderr, 'write').mockImplementation(write);
    app = await createApp(config);
    await app.listen(0, '127.0.0.1');
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base_ = `http://127.0.0.1:${port}`;
    provider = app.get<FakeProvider>(CHAT_PROVIDER);
    query = jest.spyOn(app.get<Db>(PG_POOL), 'query');
  });

  beforeEach(() => {
    provider.script = {};
    provider.chatInputs.length = 0;
    provider.embedCalls = 0;
    query.mockReset().mockResolvedValue({ rows: ROWS });
    logged = '';
  });

  afterAll(async () => {
    // The stub pool has nothing to end.
    query.mockRestore();
    await app.close();
    jest.restoreAllMocks();
  });

  const post = (
    body: unknown,
    init: { secret?: string | null; path?: string; signal?: AbortSignal } = {},
  ) =>
    fetch(`${base_}${init.path ?? '/internal/v1/chat'}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(init.secret === null
          ? {}
          : { 'x-internal-secret': init.secret ?? SECRET }),
      },
      body: JSON.stringify(body),
      signal: init.signal,
    });

  /** The events of a 200 stream, in order. */
  async function events(body: unknown): Promise<unknown[]> {
    const response = await post(body);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'text/event-stream; charset=utf-8',
    );
    const text = await response.text();
    expect(text.endsWith('\n\n')).toBe(true);
    return text
      .split('\n\n')
      .filter((frame) => frame !== '')
      .map((frame) => {
        expect(frame.startsWith('data: ')).toBe(true);
        return JSON.parse(frame.slice(6)) as unknown;
      });
  }
  const lastTurn = () => provider.chatInputs[0].turns.at(-1)?.text ?? '';
  const notCalled = () => {
    expect(provider.chatInputs).toEqual([]);
    expect(provider.embedCalls).toBe(0);
    expect(query).not.toHaveBeenCalled();
  };

  describe('protection', () => {
    it.each([null, 'test-wrong-secret-0123456789abcdefghij'])(
      'answers 401 without the right secret (%s) and never calls the provider',
      async (secret) => {
        const response = await post(base, { secret });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({
          error: { code: 'INTERNAL_SECRET_REQUIRED' },
        });
        notCalled();
      },
    );

    it.each([
      ['at the top level', { ...base, userId: 7 }],
      [
        'in the history',
        { ...base, history: [{ role: 'user', text: 'x', userId: 7 }] },
      ],
      [
        'in the summary',
        {
          ...coach,
          summary: { ...summary, lessons: { ...summary.lessons, user_id: 7 } },
        },
      ],
      [
        'in the question',
        { ...explain, question: { ...question, email: 'x' } },
      ],
    ])('refuses userId %s as an identity field', async (_name, body) => {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: 'IDENTITY_FIELD_NOT_ALLOWED' },
      });
      notCalled();
    });

    it('refuses a query string', async () => {
      const response = await post(base, { path: '/internal/v1/chat?stream=1' });
      expect(response.status).toBe(400);
      notCalled();
    });

    it.each([
      ['an unknown key', { ...base, sessionId: 'test-echo-marker' }],
      [
        'an unknown nested key',
        { ...explain, question: { ...question, questionId: 5 } },
      ],
      ['a wrong type', { ...base, history: 'test-echo-marker' }],
      ['an oversize message', { ...base, message: 'a'.repeat(1401) }],
      ['a summary outside coach', { ...base, summary }],
      ['a question outside explain', { ...roleplay, question }],
      ['a scenario outside roleplay', { ...base, scenario: 'x' }],
      ['explain without a question', { ...base, mode: 'explain' }],
      ['coach without a summary', { ...base, mode: 'coach' }],
      ['a list', [base]],
    ])(
      'answers 400 for %s, echoing nothing, before any provider call',
      async (_name, body) => {
        const response = await post(body);
        expect(response.status).toBe(400);
        const text = await response.text();
        expect(JSON.parse(text)).toEqual({
          error: { code: 'REQUEST_VALIDATION_FAILED' },
        });
        expect(text).not.toContain('marker');
        notCalled();
      },
    );
  });

  describe('body size', () => {
    const history = (chars: number) =>
      Array.from({ length: 6 }, () => ({
        role: 'model',
        text: `test-echo-marker${'字'.repeat(chars - 16)}`,
      }));

    it('answers 413 with the fixed code for a body over the 100 kB of the JSON parser, echoing nothing', async () => {
      const response = await post({ ...roleplay, history: history(6000) });
      expect(response.status).toBe(413);
      const text = await response.text();
      expect(JSON.parse(text)).toEqual({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
      expect(text).not.toContain('marker');
      notCalled();
    });

    it('lets the largest valid body through the JSON parser', async () => {
      // Every cap of chat-request.ts at once: characters of three bytes where
      // the cap counts UTF-16 units, of four where it counts code points (the
      // message); coach with extraSources is the largest of the four modes.
      const wide = '字'.repeat(40);
      const most = Number.MAX_SAFE_INTEGER;
      const body = {
        turnId: 'a'.repeat(64),
        mode: 'coach',
        level: 'HSK7_9',
        message: '𠀀'.repeat(1400),
        history: Array.from({ length: 6 }, () => ({
          role: 'model',
          text: '字'.repeat(2000),
        })),
        summary: {
          currentLevel: 'HSK7_9',
          targetLevel: 'HSK7_9',
          lessons: {
            completed: most,
            inProgress: most,
            daysSinceLastActivity: most,
          },
          exams: Array.from({ length: 10 }, () => ({
            level: 'HSK7_9',
            daysAgo: most,
            skills: Array.from({ length: 10 }, () => ({
              skill: wide,
              score: most,
            })),
          })),
          review: {
            dueToday: most,
            frequentLapses: Array.from({ length: 20 }, () => wide),
          },
          weakSkills: Array.from({ length: 10 }, () => wide),
          suggestedActions: Array.from({ length: 10 }, () => ({
            id: 'a'.repeat(32),
            label: '字'.repeat(200),
            target: { type: 'review' },
          })),
        },
        extraSources: Array.from({ length: 5 }, (_item, index) => ({
          key: `word:${String(index).repeat(27)}`,
          title: '字'.repeat(200),
          text: '字'.repeat(2000),
        })),
      };
      const bytes = Buffer.byteLength(JSON.stringify(body));
      expect(bytes).toBe(102_368);
      expect(bytes).toBeLessThanOrEqual(102_400);
      expect((await post(body)).status).toBe(200);
      // One character more in a history text is no longer a valid body.
      body.history[0].text += '字';
      expect((await post(body)).status).toBe(400);
    });
  });

  describe('assistant', () => {
    it('retrieves without a level filter, offers extra sources first and streams deltas then one result', async () => {
      provider.script = {
        chunks: [
          '喜欢 là ',
          'thích.',
          '\n\n<<<HSK_',
          'RESULT>>>\n{"sources":["word:7","word:999",',
          '"word:101","word:7"],"refused":false,"actions":["a1"]}',
        ],
        usage: USAGE,
      };
      const embed = jest.spyOn(provider, 'embed');
      const extraSources = [
        { key: 'word:7', title: '把 bǎ', text: '把 bǎ: cầm' },
        { key: 'word:101', title: '喜欢 (từ điển)', text: 'thích' },
      ];
      const got = await events({
        ...base,
        history: [
          { role: 'user', text: '你好' },
          { role: 'model', text: 'Xin chào!' },
        ],
        extraSources,
      });
      expect(got).toEqual([
        { type: 'delta', text: '喜欢 là' },
        { type: 'delta', text: ' thích.' },
        {
          type: 'result',
          // word:999 was never offered; actions exist only on a coach turn.
          sourceKeys: ['word:7', 'word:101'],
          refused: false,
          actionIds: [],
          attempts: 2,
          usage: { inputTokens: 321, outputTokens: 45 },
        },
      ]);
      expect(embed.mock.calls.map(([texts, kind]) => [texts, kind])).toEqual([
        [[MESSAGE], 'query'],
      ]);
      embed.mockRestore();
      expect(query).toHaveBeenCalledTimes(1);
      const values = query.mock.calls[0][1];
      // embedding model, levels (Q401: no filter), types, minimum score, topK
      expect(values.slice(1)).toEqual(['fake', null, null, 0.5, 5]);

      expect(provider.chatInputs).toHaveLength(1);
      const [{ system, turns, maxOutputTokens }] = provider.chatInputs;
      expect(maxOutputTokens).toBe(560);
      expect(turns.map(({ role }) => role)).toEqual(['user', 'model', 'user']);
      expect(readDataBlock(lastTurn(), 'message')).toBe(MESSAGE);
      // Exact dictionary matches first; a retrieved duplicate of one is dropped.
      expect(readDataBlock(lastTurn(), 'sources')).toEqual([
        ...extraSources,
        { key: 'grammar:HSK1-G001', title: 'Câu chữ 是', text: 'A 是 B' },
      ]);
      expect(system).not.toContain('marker');
      expect(system).not.toContain('你好');
    });

    it.each(['HSK1', 'HSK7_9'])(
      'retrieves from every level at %s and keeps the level in the prompt (Q401)',
      async (level) => {
        await events({ ...base, level });
        expect(query.mock.calls[0][1][2]).toBeNull();
        expect(provider.chatInputs[0].system).toContain(
          `The learner's current level is ${level}.`,
        );
      },
    );

    it('offers an HSK3 source to a turn at HSK1 (Q401)', async () => {
      query.mockResolvedValue({
        rows: [
          {
            sourceKey: 'grammar:HSK3-G020',
            title: 'Câu chữ 把',
            content: 'S 把 O V',
            citation: {
              type: 'grammar',
              label: 'Câu chữ 把',
              code: 'HSK3-G020',
            },
            appPath: null,
            score: 0.9,
          },
        ],
      });
      provider.script = { reply: `ok${block(['grammar:HSK3-G020'])}` };
      const got = await events({ ...base, level: 'HSK1' });
      expect(query.mock.calls[0][1][2]).toBeNull();
      expect(readDataBlock(lastTurn(), 'sources')).toEqual([
        { key: 'grammar:HSK3-G020', title: 'Câu chữ 把', text: 'S 把 O V' },
      ]);
      expect(got.at(-1)).toMatchObject({
        type: 'result',
        sourceKeys: ['grammar:HSK3-G020'],
      });
    });

    it('cuts the retrieval query to 1000 characters', async () => {
      const embed = jest.spyOn(provider, 'embed');
      await events({ ...base, message: `${'问'.repeat(1000)}尾巴` });
      expect(embed.mock.calls[0][0]).toEqual(['问'.repeat(1000)]);
      embed.mockRestore();
    });

    it.each([
      ['a pair at the cut', `${'x'.repeat(999)}😀`, 'x'.repeat(999)],
      ['a lone high surrogate', 'a\ud83db', 'a\ufffdb'],
      ['a lone low surrogate', '\ude00 好', '\ufffd 好'],
      [
        'a lone surrogate at the cut',
        `${'x'.repeat(999)}\ud83d!`,
        `${'x'.repeat(999)}\ufffd`,
      ],
    ])(
      'embeds a well-formed retrieval query for %s',
      async (_name, message, query_) => {
        const embed = jest.spyOn(provider, 'embed');
        await events({ ...base, message });
        expect(embed.mock.calls[0][0]).toEqual([query_]);
        embed.mockRestore();
      },
    );

    it.each([
      ['a missing block', ['Chưa rõ.'], [{ type: 'delta', text: 'Chưa rõ.' }]],
      [
        'a broken block',
        ['Chưa rõ.\n<<<HSK_RESULT>>>\n{"sources":["word:101"]'],
        [{ type: 'delta', text: 'Chưa rõ.' }],
      ],
      [
        'text that only looks like the sentinel',
        ['a <<<HSK', '_RESULT!'],
        [
          { type: 'delta', text: 'a' },
          { type: 'delta', text: ' <<<HSK_RESULT!' },
        ],
      ],
      [
        'a stream that ends inside the sentinel',
        ['Chưa rõ.\n', '<<<HSK_RES'],
        [{ type: 'delta', text: 'Chưa rõ.' }],
      ],
      [
        'a block inside a code fence',
        ['Chưa rõ.\n```json\n', '<<<HSK_RESULT>>>\n{"sources":[]}\n```'],
        [{ type: 'delta', text: 'Chưa rõ.' }],
      ],
      [
        'empty chunks and no text at all',
        [
          '',
          '  ',
          '<<<HSK_RESULT>>>{"sources":[],"refused":true,"actions":[]}',
        ],
        [],
      ],
    ])(
      'answers %s without sources and never sends an empty delta',
      async (name, chunks, deltas) => {
        provider.script = { chunks, usage: USAGE };
        expect(await events(base)).toEqual([
          ...deltas,
          {
            type: 'result',
            sourceKeys: [],
            refused: name.startsWith('empty'),
            actionIds: [],
            attempts: 2,
            usage: { inputTokens: 321, outputTokens: 45 },
          },
        ]);
      },
    );
  });

  describe('roleplay', () => {
    it('answers without retrieval and without sources', async () => {
      provider.script = {
        reply: `你好！你想吃什么？${block(['word:7'])}`,
        usage: USAGE,
      };
      expect(
        await events({
          ...roleplay,
          extraSources: [{ key: 'word:7', title: '把', text: '把' }],
        }),
      ).toEqual([
        { type: 'delta', text: '你好！你想吃什么？' },
        {
          type: 'result',
          sourceKeys: [],
          refused: false,
          actionIds: [],
          attempts: 2,
          usage: { inputTokens: 321, outputTokens: 45 },
        },
      ]);
      expect(query).not.toHaveBeenCalled();
      expect(provider.embedCalls).toBe(0);
      expect(provider.chatInputs[0].maxOutputTokens).toBe(260);
      expect(readDataBlock(lastTurn(), 'scenario')).toBe(
        'tập gọi món test-scenario-marker',
      );
      expect(readDataBlock(lastTurn(), 'sources')).toBeUndefined();
      expect(provider.chatInputs[0].system).toContain(
        'vocabulary of HSK2 and of lower levels only',
      );
    });
  });

  describe('explain', () => {
    it('retrieves with the message and the question, and may cite', async () => {
      provider.script = {
        reply: `Vì trong bài nói 喝茶.${block(['word:101'])}`,
        usage: USAGE,
      };
      const embed = jest.spyOn(provider, 'embed');
      expect(await events(explain)).toEqual([
        { type: 'delta', text: 'Vì' },
        { type: 'delta', text: ' trong' },
        { type: 'delta', text: ' bài' },
        { type: 'delta', text: ' nói' },
        { type: 'delta', text: ' 喝茶.' },
        {
          type: 'result',
          sourceKeys: ['word:101'],
          refused: false,
          actionIds: [],
          attempts: 2,
          usage: { inputTokens: 321, outputTokens: 45 },
        },
      ]);
      expect(embed.mock.calls[0][0]).toEqual([`${MESSAGE}\n他喜欢喝什么？`]);
      embed.mockRestore();
      // Q401: no level filter for explain either.
      expect(query.mock.calls[0][1][2]).toBeNull();
      expect(readDataBlock(lastTurn(), 'question')).toEqual(question);
      expect(provider.chatInputs[0].maxOutputTokens).toBe(460);
    });
  });

  describe('coach', () => {
    it('answers from the summary without retrieval and keeps only suggested action ids', async () => {
      provider.script = {
        reply: `Bạn nên ôn thẻ.${block(['word:101'], false, ['a2', 'zz', 'a2', 'a1'])}`,
        usage: USAGE,
      };
      const got = await events(coach);
      expect(got.at(-1)).toEqual({
        type: 'result',
        sourceKeys: [],
        refused: false,
        actionIds: ['a2', 'a1'],
        attempts: 2,
        usage: { inputTokens: 321, outputTokens: 45 },
      });
      expect(query).not.toHaveBeenCalled();
      expect(provider.embedCalls).toBe(0);
      expect(readDataBlock(lastTurn(), 'summary')).toEqual(summary);
      expect(provider.chatInputs[0].system).not.toContain('marker');
    });

    it('shows an action end to end with the unscripted fake provider', async () => {
      const got = await events(coach);
      expect(got.at(-1)).toMatchObject({
        type: 'result',
        actionIds: ['a1'],
        refused: false,
      });
    });
  });

  describe('failures', () => {
    it('sends a provider error before the first delta as an error event on the 200 stream', async () => {
      const chat = jest.spyOn(provider, 'chat').mockImplementation(() => {
        throw new ProviderError('rate_limited', 2, 1500);
      });
      expect(await events(roleplay)).toEqual([
        {
          type: 'error',
          code: 'rate_limited',
          attempts: 2,
          retryAfterMs: 1500,
        },
      ]);
      chat.mockRestore();
    });

    it.each([
      [1500.4, 1501],
      [-3, 0],
      [0, 0],
    ])(
      'sends retryAfterMs %d as the non-negative integer %i',
      async (given, sent) => {
        const chat = jest.spyOn(provider, 'chat').mockImplementation(() => {
          throw new ProviderError('rate_limited', 1, given);
        });
        expect(await events(roleplay)).toEqual([
          {
            type: 'error',
            code: 'rate_limited',
            attempts: 1,
            retryAfterMs: sent,
          },
        ]);
        chat.mockRestore();
      },
    );

    it('sends no retryAfterMs when the provider error has none', async () => {
      const chat = jest.spyOn(provider, 'chat').mockImplementation(() => {
        throw new ProviderError('rate_limited', 1);
      });
      const [event] = await events(roleplay);
      expect(event).toEqual({
        type: 'error',
        code: 'rate_limited',
        attempts: 1,
      });
      expect(event).not.toHaveProperty('retryAfterMs');
      chat.mockRestore();
    });

    it.each([
      'quota_exhausted',
      'blocked',
      'timeout',
      'unavailable',
      'misconfigured',
    ] as const)(
      'passes the code of a %s provider error through',
      async (code) => {
        provider.script = { chatError: { code, afterDeltas: 0 } };
        expect(await events(roleplay)).toEqual([
          { type: 'error', code, attempts: 1 },
        ]);
      },
    );

    it('sends a provider error after deltas as the last event', async () => {
      provider.script = {
        reply: 'một hai ba',
        chatError: { code: 'timeout', afterDeltas: 2 },
      };
      expect(await events(roleplay)).toEqual([
        { type: 'delta', text: 'một' },
        { type: 'delta', text: ' hai' },
        { type: 'error', code: 'timeout', attempts: 1 },
      ]);
    });

    it('passes a provider error of the embedding through and asks nothing else', async () => {
      provider.script = {
        embedFailure: { afterCalls: 0, code: 'quota_exhausted' },
      };
      expect(await events(base)).toEqual([
        { type: 'error', code: 'quota_exhausted', attempts: 1 },
      ]);
      expect(query).not.toHaveBeenCalled();
      expect(provider.chatInputs).toEqual([]);
    });

    it('answers a database failure with unavailable and logs only its code and class', async () => {
      query
        .mockReset()
        .mockRejectedValue(
          Object.assign(
            new Error(
              'connect ECONNREFUSED test-db-host.internal as "test-db-user"',
            ),
            { code: 'ECONNREFUSED' },
          ),
        );
      expect(await events(base)).toEqual([
        { type: 'error', code: 'unavailable', attempts: 1 },
      ]);
      expect(provider.chatInputs).toEqual([]);
      expect(logged).toContain('Chat failed (ECONNREFUSED, Error)');
      expect(logged).not.toContain('test-db-');
    });

    it.each([
      [
        'throws something unexpected',
        () => {
          throw new TypeError('test-message-that-must-not-be-logged');
        },
      ],
      [
        'ends without its usage chunk',
        async function* (): AsyncGenerator<ChatChunk> {
          await Promise.resolve();
          yield { type: 'delta', text: 'một' };
        },
      ],
    ])(
      'answers unavailable when the provider %s',
      async (name, implementation) => {
        const chat = jest
          .spyOn(provider, 'chat')
          .mockImplementation(implementation);
        const got = await events(roleplay);
        expect(got.at(-1)).toEqual({
          type: 'error',
          code: 'unavailable',
          attempts: 1,
        });
        expect(got).toHaveLength(name.startsWith('ends') ? 2 : 1);
        expect(logged).toContain('Chat failed (unknown, ');
        expect(logged).not.toContain('test-message-that-must-not-be-logged');
        chat.mockRestore();
      },
    );

    it('aborts the provider call when the caller disconnects and writes nothing more', async () => {
      let aborted: (reason: unknown) => void = () => undefined;
      const stopped = new Promise((resolve) => (aborted = resolve));
      const chat = jest
        .spyOn(provider, 'chat')
        .mockImplementation(async function* (
          _input: ChatInput,
          signal: AbortSignal,
        ): AsyncGenerator<ChatChunk> {
          yield { type: 'delta', text: 'một' };
          await new Promise((_resolve, reject) =>
            signal.addEventListener('abort', () => {
              aborted(signal.reason);
              reject(signal.reason as Error);
            }),
          );
        });
      const caller = new AbortController();
      const response = await post(roleplay, { signal: caller.signal });
      const reader = response.body?.getReader();
      const first = await reader?.read();
      expect(new TextDecoder().decode(first?.value)).toBe(
        'data: {"type":"delta","text":"một"}\n\n',
      );
      caller.abort();
      await stopped;
      // The turn ends as aborted: no error is logged for a caller that left.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(logged).toContain('outcome=aborted');
      expect(logged).not.toContain('Chat failed');
      chat.mockRestore();
    });
  });

  describe('log', () => {
    it('writes one line per turn with the turn id and the prompt version, and no content', async () => {
      provider.script = {
        reply: `test-answer-marker${block(['word:101'])}`,
        usage: USAGE,
      };
      await events({
        ...explain,
        history: [{ role: 'user', text: 'test-history-marker' }],
        extraSources: [
          { key: 'word:7', title: 'test-title-marker', text: 'x' },
        ],
      });
      await events(coach);
      await events(roleplay);
      const lines = logged.trimEnd().split('\n');
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain(
        'Chat turn turnId=turn-0001 mode=explain prompt=c5.6 level=HSK2 history=1/1 sources=3 messageChars=35 answerChars=18 outcome=result attempts=2 inputTokens=321 outputTokens=45 block=valid droppedSources=0 droppedActions=0',
      );
      expect(lines[1]).toContain('turnId=turn-0001 mode=coach prompt=c5.6');
      expect(lines[2]).toContain('turnId=turn-0001 mode=roleplay prompt=c5.6');
      expect(logged).not.toContain('marker');
      for (const content of [
        '喜欢',
        '喝',
        'Ôn 18',
        'listening',
        '几',
        'gọi món',
      ])
        expect(logged).not.toContain(content);
    });

    it('logs the code of a failed turn', async () => {
      provider.script = { chatError: { code: 'blocked', afterDeltas: 0 } };
      await events(roleplay);
      expect(logged).toContain('outcome=blocked attempts=1 fallback=none');
    });

    it('logs the fallback of Q571 by position, never a key', async () => {
      const chat = jest
        .spyOn(provider, 'chat')
        .mockImplementationOnce(async function* (): AsyncGenerator<ChatChunk> {
          await Promise.resolve();
          yield { type: 'delta', text: 'Xin chào' };
          yield {
            type: 'usage',
            inputTokens: 1,
            outputTokens: 2,
            attempts: 2,
            fallback: 'key2',
          };
        })
        .mockImplementationOnce(async function* (): AsyncGenerator<ChatChunk> {
          await Promise.resolve();
          yield* [];
          throw new ProviderError(
            'unavailable',
            2,
            undefined,
            undefined,
            'model',
          );
        });
      await events(roleplay);
      await events(roleplay);
      chat.mockRestore();
      expect(logged).toMatch(/outcome=result attempts=2 .* fallback=key2\b/);
      expect(logged).toContain('outcome=unavailable attempts=2 fallback=model');
    });

    it('prints nothing while the service starts', async () => {
      const before = logged;
      const other = await createApp(config);
      await other.init();
      await other.close();
      expect(logged).toBe(before);
    });
  });
});
