/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  ConsoleLogger,
  INestApplication,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  AI_CHAT_CONFIG,
  type AiChatConfig,
} from '../src/modules/ai/ai-chat-config';
import {
  AI_BLOCKED_ANSWER,
  AI_EMPTY_ANSWER,
  AiChatService,
  aiChatRequestHash,
} from '../src/modules/ai/ai-chat.service';
import { AiChatJsonSink } from '../src/modules/ai/ai-chat.sink';
import { aiQuotaDay, providerQuotaDay } from '../src/modules/ai/ai-quota-day';
import {
  aiCounterKeys,
  lockAccess,
  refundTurn,
} from '../src/modules/ai/ai-turn-ledger';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';
import {
  FakeRagServer,
  type FakeRagStep,
  ragResult,
} from './utils/fake-rag-server';

/**
 * M7.4c3 stage b: `POST /ai/chat` (docs/ai/chat-spec.md §1.2, §4, §5, §6.1,
 * §6.2). Real HTTP against the Nest app on the disposable database; `rag-api`
 * is a local fake HTTP server that plays scripted RagEvent streams and records
 * what it received. Every test registers its own learners and reads only their
 * rows; the single `AiRuntimeState` row is put back.
 */

type ErrorBody = {
  code: string;
  message: string;
  details?: Record<string, unknown>;
};
type Answer = {
  conversationId: number;
  messageId: number;
  remaining: number;
  resetsAt: string;
  text: string;
  citations: unknown[];
  outOfCurriculum: boolean;
  refused: boolean;
  incomplete: boolean;
  error?: Record<string, unknown>;
};
type Reply = { status: number; data: Answer; error: ErrorBody };
type SseEvent = { event: string; data: Record<string, unknown> };
type Learner = { id: number; token: string; email: string; name: string };

const DAILY = 10;
const SECRET = 'test-rag-shared-secret-0123456789abcdef';
const HASH = 'a'.repeat(64);
const delta = (text: string): FakeRagStep => ({ type: 'delta', text });
const ragError = (code: string, extra: object = {}): FakeRagStep => ({
  type: 'error',
  code,
  attempts: 1,
  ...extra,
});
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('POST /ai/chat (M7.4c3b) E2E', () => {
  // Some tests wait for a fresh calendar minute or send twenty messages.
  jest.setTimeout(60_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let config: AiChatConfig;
  let baseConfig: AiChatConfig;
  const fake = new FakeRagServer();
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const mark = (name: string) => `AIC${run}-${name}`;
  const learners: Learner[] = [];
  const testIds: number[] = [];
  let adminId = 0;
  let runtimeBefore: {
    enabled: boolean;
    reason: string | null;
    blockedUntil: Date | null;
    updatedById: number | null;
  } | null = null;

  async function register(label: string): Promise<Learner> {
    const email = `aic${run}-${label}-${learners.length}@example.com`;
    const name = mark(`name-${label}`);
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: 'StrongPassword123!', name })
      .expect(201);
    const learner = {
      id: response.body.data.user.id as number,
      token: response.body.data.accessToken as string,
      email,
      name,
    };
    learners.push(learner);
    return learner;
  }

  /** A fresh account on the allow list (Q393). */
  async function granted(label: string, tutorEnabled = true) {
    const learner = await register(label);
    await prisma.aiChatAccess.create({
      data: {
        userId: learner.id,
        kind: 'internal_test',
        grantedById: adminId,
        tutorEnabled,
      },
    });
    return learner;
  }

  const message = (overrides: object = {}) => ({
    clientEventId: randomUUID(),
    message: mark('question'),
    ...overrides,
  });

  /** JSON variant. Every answer, error or not, must be `no-store`. */
  async function chat(learner: Learner | null, body: object): Promise<Reply> {
    let pending = request(app.getHttpServer()).post('/api/v1/ai/chat');
    if (learner !== null)
      pending = pending.set('Authorization', `Bearer ${learner.token}`);
    const response = await pending.send(body);
    expect(response.headers['cache-control']).toBe('no-store');
    return {
      status: response.status,
      data: response.body.data as Answer,
      error: response.body.error as ErrorBody,
    };
  }

  /** SSE variant: the events in order, or the JSON error envelope. */
  async function stream(learner: Learner, body: object) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${learner.token}`)
      .set('Accept', 'text/event-stream')
      .buffer(true)
      .parse((incoming, done) => {
        let text = '';
        incoming.setEncoding('utf8');
        incoming.on('data', (chunk: string) => (text += chunk));
        incoming.on('end', () => done(null, text));
      })
      .send(body);
    expect(response.headers['cache-control']).toBe('no-store');
    const text = response.body as string;
    const contentType = String(response.headers['content-type']);
    const events: SseEvent[] = contentType.startsWith('text/event-stream')
      ? text
          .split('\n\n')
          .filter((block) => block !== '')
          .map((block) => {
            const [first, second] = block.split('\n');
            return {
              event: first.replace(/^event: /u, ''),
              data: JSON.parse(second.replace(/^data: /u, '')) as Record<
                string,
                unknown
              >,
            };
          })
      : [];
    return {
      status: response.status,
      contentType,
      headers: response.headers,
      events,
      error: events.length === 0 ? (JSON.parse(text).error as ErrorBody) : null,
    };
  }

  async function expectError(
    pending: Promise<Reply>,
    status: number,
    code: string,
  ): Promise<ErrorBody> {
    const reply = await pending;
    expect([reply.status, reply.error?.code]).toEqual([status, code]);
    return reply.error;
  }

  async function expectOk(pending: Promise<Reply>): Promise<Answer> {
    const reply = await pending;
    expect([reply.status, reply.error?.code]).toEqual([200, undefined]);
    return reply.data;
  }

  /** Runs `body` with some settings changed, then restores the defaults. */
  async function withConfig<T>(
    patch: Partial<AiChatConfig>,
    body: () => Promise<T>,
  ): Promise<T> {
    Object.assign(config, patch);
    try {
      return await body();
    } finally {
      Object.assign(config, baseConfig);
    }
  }

  const used = async (learner: Learner) =>
    (
      await prisma.aiUsageDay.aggregate({
        where: { userId: learner.id },
        _sum: { used: true },
      })
    )._sum.used ?? 0;

  const turns = (learner: Learner) =>
    prisma.aiTurn.findMany({
      where: { userId: learner.id },
      orderBy: { id: 'asc' },
    });

  const stored = (learner: Learner) =>
    prisma.aiMessage.findMany({
      where: { conversation: { userId: learner.id } },
      orderBy: { id: 'asc' },
    });

  /** Nothing of the caller was written and the provider was not called. */
  async function expectUntouched(learner: Learner) {
    expect(fake.calls).toHaveLength(0);
    expect(await turns(learner)).toEqual([]);
    expect(await used(learner)).toBe(0);
    expect(
      await prisma.aiConversation.count({ where: { userId: learner.id } }),
    ).toBe(0);
  }

  const today = (timezone = 'Asia/Ho_Chi_Minh') =>
    new Date(`${aiQuotaDay(new Date(), timezone).day}T00:00:00.000Z`);

  /** Uses up the caller's allowance of the local day without any request. */
  const exhaustQuota = (learner: Learner) =>
    prisma.aiUsageDay.upsert({
      where: { userId_day: { userId: learner.id, day: today() } },
      create: { userId: learner.id, day: today(), used: DAILY },
      update: { used: DAILY },
    });

  /** The read that settles stale reservations (chat-spec §4). */
  const statusOf = async (learner: Learner) =>
    (
      await request(app.getHttpServer())
        .get('/api/v1/ai/status')
        .set('Authorization', `Bearer ${learner.token}`)
        .expect(200)
    ).body.data as { used: number };

  const deleteConversation = (learner: Learner, conversationId: number) =>
    request(app.getHttpServer())
      .delete(`/api/v1/ai/conversations/${String(conversationId)}`)
      .set('Authorization', `Bearer ${learner.token}`)
      .expect(200);

  const counter = async (key: string) =>
    (await prisma.rateLimitCounter.findUnique({ where: { key } }))?.points ?? 0;

  /** Keeps a few calls inside one calendar minute (fixed-window counters). */
  async function awayFromMinuteEnd() {
    const seconds = new Date().getSeconds();
    if (seconds >= 50) await sleep((61 - seconds) * 1000);
  }

  async function until(check: () => Promise<boolean> | boolean) {
    for (let waited = 0; waited < 5000; waited += 25) {
      if (await check()) return;
      await sleep(25);
    }
    throw new Error('Condition was not met within 5 seconds.');
  }

  beforeAll(async () => {
    assertDisposableTestDatabase();
    await fake.start();
    process.env.AI_CHAT_ENABLED = 'true';
    process.env.AI_DAILY_TURNS = String(DAILY);
    process.env.AI_PROJECT_DAILY_CAP = '1000000';
    process.env.AI_PROJECT_PER_MINUTE_CAP = '1000000';
    process.env.AI_RAG_URL = fake.url;
    process.env.AI_RAG_SHARED_SECRET = SECRET;
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    config = app.get<AiChatConfig>(AI_CHAT_CONFIG);
    // The per-learner rate has its own test; elsewhere it must not interfere.
    baseConfig = { ...config, userPerMinute: 1000 };
    Object.assign(config, baseConfig);

    runtimeBefore = await prisma.aiRuntimeState.findUnique({
      where: { id: 1 },
      select: {
        enabled: true,
        reason: true,
        blockedUntil: true,
        updatedById: true,
      },
    });
    await prisma.aiRuntimeState.deleteMany();
    adminId = (await register('admin')).id;
  });

  beforeEach(() => fake.reset());

  afterEach(async () => {
    await prisma.aiRuntimeState.deleteMany();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const userIds = learners.map((learner) => learner.id);
        await prisma.aiRuntimeState.deleteMany();
        if (runtimeBefore !== null)
          await prisma.aiRuntimeState.create({ data: runtimeBefore });
        await prisma.examAttempt.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.test.deleteMany({ where: { id: { in: testIds } } });
        await prisma.aiChatAccess.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiConversation.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiTurn.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.aiUsageDay.deleteMany({
          where: { userId: { in: userIds } },
        });
        for (const id of userIds) {
          await prisma.rateLimitCounter.deleteMany({
            where: { key: { startsWith: `ai:user:${String(id)}:` } },
          });
          await prisma.user.delete({ where: { id } }).catch(() => undefined);
        }
      }
    } finally {
      await app?.close();
      await fake.stop();
      for (const name of [
        'AI_CHAT_ENABLED',
        'AI_DAILY_TURNS',
        'AI_PROJECT_DAILY_CAP',
        'AI_PROJECT_PER_MINUTE_CAP',
        'AI_RAG_URL',
        'AI_RAG_SHARED_SECRET',
      ])
        delete process.env[name];
    }
  });

  describe('answers (chat-spec §6.1)', () => {
    it('answers in one JSON envelope and stores the question, the answer and the turn', async () => {
      const learner = await granted('json');
      fake.enqueue(
        delta('把 '),
        delta('là giới từ.'),
        ragResult({ sourceKeys: ['word:12', 'grammar:HSK1-G031', 'bogus'] }),
      );
      const body = message({ message: `  ${mark('json-question')}  ` });

      const answer = await expectOk(chat(learner, body));

      expect(answer).toEqual({
        conversationId: expect.any(Number),
        messageId: expect.any(Number),
        remaining: DAILY - 1,
        resetsAt: aiQuotaDay(
          new Date(),
          'Asia/Ho_Chi_Minh',
        ).resetsAt.toISOString(),
        text: '把 là giới từ.',
        citations: [
          { type: 'word', wordId: 12 },
          { type: 'grammar', code: 'HSK1-G031' },
        ],
        outOfCurriculum: false,
        refused: false,
        incomplete: false,
      });
      const conversation = await prisma.aiConversation.findUniqueOrThrow({
        where: { id: answer.conversationId },
      });
      expect([conversation.userId, conversation.kind]).toEqual([
        learner.id,
        'assistant',
      ]);
      expect(
        (await stored(learner)).map((row) => [
          row.id === answer.messageId,
          row.role,
          row.text,
          row.citations,
          row.incomplete,
        ]),
      ).toEqual([
        [false, 'user', mark('json-question'), null, false],
        [true, 'model', '把 là giới từ.', answer.citations, false],
      ]);
      const [turn] = await turns(learner);
      expect([turn.clientEventId, turn.status, turn.messageId]).toEqual([
        body.clientEventId,
        'answered',
        answer.messageId,
      ]);
      expect(turn.requestHash).toMatch(/^[0-9a-f]{64}$/u);
      expect(turn.day).toEqual(today());
      expect(await used(learner)).toBe(1);
    });

    it('streams meta, delta, citations and done as server-sent events', async () => {
      const learner = await granted('sse');
      fake.enqueue(delta('你'), delta('好'), ragResult());

      const reply = await stream(learner, message());

      expect([reply.status, reply.contentType]).toEqual([
        200,
        'text/event-stream; charset=utf-8',
      ]);
      expect(reply.headers['x-accel-buffering']).toBe('no');
      const [answer] = (await stored(learner)).filter(
        (row) => row.role === 'model',
      );
      expect(reply.events).toEqual([
        {
          event: 'meta',
          data: {
            conversationId: answer.conversationId,
            messageId: answer.id,
            remaining: DAILY - 1,
            resetsAt: expect.any(String),
          },
        },
        { event: 'delta', data: { text: '你' } },
        { event: 'delta', data: { text: '好' } },
        { event: 'citations', data: { items: [] } },
        // An assistant answer without any source is "outside the curriculum".
        { event: 'done', data: { outOfCurriculum: true, refused: false } },
      ]);
      expect([answer.text, answer.outOfCurriculum, answer.incomplete]).toEqual([
        '你好',
        true,
        false,
      ]);
    });

    it('continues a conversation with the last six messages as history, oldest first', async () => {
      const learner = await granted('history');
      let conversationId: number | undefined;
      for (let turn = 1; turn <= 5; turn += 1) {
        fake.enqueue(delta(`answer ${String(turn)}`), ragResult());
        const answer = await expectOk(
          chat(
            learner,
            message({ message: `question ${String(turn)}`, conversationId }),
          ),
        );
        conversationId ??= answer.conversationId;
        expect(answer.conversationId).toBe(conversationId);
      }

      expect(fake.calls.map((call) => call.body)).toEqual(
        [1, 2, 3, 4, 5].map((turn) => ({
          turnId: expect.any(String),
          mode: 'assistant',
          level: 'HSK1',
          message: `question ${String(turn)}`,
          history: [1, 2, 3, 4]
            .filter((earlier) => earlier < turn && earlier >= turn - 3)
            .flatMap((earlier) => [
              { role: 'user', text: `question ${String(earlier)}` },
              { role: 'model', text: `answer ${String(earlier)}` },
            ]),
        })),
      );
      expect(
        await prisma.aiConversation.count({ where: { userId: learner.id } }),
      ).toBe(1);
    });

    it('sends the level of the active goal', async () => {
      const learner = await granted('level');
      const level = await prisma.level.upsert({
        where: { code: 'HSK2' },
        update: {},
        create: {
          code: 'HSK2',
          name: 'HSK2',
          orderIndex: 2,
          minBand: 2,
          maxBand: 2,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      });
      await prisma.userGoal.create({
        data: {
          userId: learner.id,
          targetLevelId: level.id,
          dailyMinutes: 15,
          startDate: today(),
        },
      });

      await expectOk(chat(learner, message()));

      expect(fake.calls[0].body).toMatchObject({ level: 'HSK2' });
    });
  });

  describe('check order (chat-spec §1.2)', () => {
    it('1: answers 404 before authentication while the flag is off, and history can still be deleted', async () => {
      const learner = await granted('flag-off');
      const answer = await expectOk(chat(learner, message()));
      fake.reset();

      await withConfig({ enabled: false }, async () => {
        for (const caller of [null, learner])
          await expectError(
            chat(caller, message()),
            404,
            'AI_CHAT_NOT_AVAILABLE',
          );
        expect(fake.calls).toHaveLength(0);
        expect(await used(learner)).toBe(1);

        await request(app.getHttpServer())
          .delete(`/api/v1/ai/conversations/${String(answer.conversationId)}`)
          .set('Authorization', `Bearer ${learner.token}`)
          .expect(200);
      });
      expect(await stored(learner)).toEqual([]);
    });

    it('2: answers 401 without a token while the flag is on', async () => {
      const reply = await chat(null, message());
      expect(reply.status).toBe(401);
      expect(fake.calls).toHaveLength(0);
    });

    it('3: answers 404 to an account without access, whatever it sends, and writes nothing', async () => {
      const stranger = await register('no-access');
      const revoked = await granted('revoked');
      const answered = message();
      await expectOk(chat(revoked, answered));
      fake.reset();
      await prisma.aiChatAccess.update({
        where: { userId: revoked.id },
        data: { revokedAt: new Date() },
      });

      for (const caller of [stranger, revoked])
        for (const body of [message(), { nonsense: true }])
          await expectError(chat(caller, body), 404, 'AI_CHAT_NOT_AVAILABLE');
      await expectUntouched(stranger);
      // Not even the stored answer of an earlier turn: row 3 comes before row 4.
      await expectError(chat(revoked, answered), 404, 'AI_CHAT_NOT_AVAILABLE');
      expect(fake.calls).toHaveLength(0);
      expect(await turns(revoked)).toHaveLength(1);
      expect(await used(revoked)).toBe(1);
    });

    it('4: replays an answered turn, even with the kill switch on and the allowance used up', async () => {
      const learner = await granted('replay');
      fake.enqueue(delta('bản lưu'), ragResult({ sourceKeys: ['lesson:45'] }));
      const body = message();
      const first = await expectOk(chat(learner, body));

      await exhaustQuota(learner);
      await prisma.aiRuntimeState.create({
        data: { enabled: false, reason: mark('off') },
      });
      const again = await expectOk(chat(learner, body));
      const replayed = await stream(learner, body);

      expect(again).toEqual({ ...first, remaining: 0 });
      expect(replayed.events).toEqual([
        {
          event: 'meta',
          data: {
            conversationId: first.conversationId,
            messageId: first.messageId,
            remaining: 0,
            resetsAt: first.resetsAt,
          },
        },
        { event: 'delta', data: { text: 'bản lưu' } },
        {
          event: 'citations',
          data: { items: [{ type: 'lesson', lessonId: 45 }] },
        },
        { event: 'done', data: { outOfCurriculum: false, refused: false } },
      ]);
      expect(fake.calls).toHaveLength(1);
      expect(await turns(learner)).toHaveLength(1);
      expect(await stored(learner)).toHaveLength(2);
      // A new message is refused by the kill switch all the same.
      await expectError(chat(learner, message()), 503, 'AI_DISABLED');
    });

    it('4: refuses the same clientEventId with other content, before the kill switch', async () => {
      const learner = await granted('reused');
      const body = message();
      const first = await expectOk(chat(learner, body));
      await prisma.aiRuntimeState.create({ data: { enabled: false } });

      for (const changed of [
        { ...body, message: mark('other') },
        { ...body, conversationId: first.conversationId },
        { ...body, context: { type: 'roleplay', scenario: 'gọi món' } },
        // Not even a valid body: still the same event with other content.
        { clientEventId: body.clientEventId },
      ])
        await expectError(chat(learner, changed), 409, 'AI_EVENT_REUSED');

      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
      expect(await stored(learner)).toHaveLength(2);
    });

    it('4: refuses to replay a turn whose stored answer was deleted', async () => {
      const learner = await granted('deleted');
      const body = message();
      const answer = await expectOk(chat(learner, body));
      await request(app.getHttpServer())
        .delete(`/api/v1/ai/conversations/${String(answer.conversationId)}`)
        .set('Authorization', `Bearer ${learner.token}`)
        .expect(200);

      await expectError(chat(learner, body), 409, 'AI_EVENT_REUSED');

      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('4: answers 409 while the same turn is still running', async () => {
      const learner = await granted('running');
      fake.enqueue({ wait: 700 }, delta('chậm'), ragResult());
      const body = message();
      const first = chat(learner, body);
      await until(() => fake.calls.length === 1);

      await expectError(chat(learner, body), 409, 'AI_TURN_IN_PROGRESS');

      expect((await expectOk(first)).text).toBe('chậm');
      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('4: answers simultaneous sends of one turn once: one call, one charge, the others "in progress"', async () => {
      const learner = await granted('twins');
      fake.fallback = [{ wait: 1000 }, delta('một lần'), ragResult()];
      const body = message();
      let replies: Reply[];
      try {
        replies = await Promise.all([
          chat(learner, body),
          chat(learner, body),
          chat(learner, body),
        ]);
      } finally {
        fake.fallback = [delta('你好'), ragResult()];
      }
      expect(
        replies.map((reply) => reply.error?.code ?? reply.status).sort(),
      ).toEqual([200, 'AI_TURN_IN_PROGRESS', 'AI_TURN_IN_PROGRESS']);
      const [winner] = replies.filter((reply) => reply.status === 200);
      expect(winner.data.text).toBe('một lần');
      expect(fake.calls).toHaveLength(1);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'answered',
      ]);
      expect(await used(learner)).toBe(1);

      // Sending it once more replays the stored answer and calls nobody.
      expect(await expectOk(chat(learner, body))).toEqual(winner.data);
      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('4: runs a refunded turn again under the same clientEventId, on a new day and time', async () => {
      const learner = await granted('rerun');
      const body = message();
      fake.enqueue(ragError('unavailable'));
      await expectError(chat(learner, body), 503, 'AI_PROVIDER_BUSY');
      const [refunded] = await turns(learner);
      expect([refunded.status, await used(learner)]).toEqual(['refunded', 0]);
      const yesterday = new Date(today().getTime() - 86_400_000);
      await prisma.aiTurn.update({
        where: { id: refunded.id },
        data: {
          day: yesterday,
          reservedAt: new Date(Date.now() - 86_400_000),
        },
      });

      const answer = await expectOk(chat(learner, body));

      const [turn, ...others] = await turns(learner);
      expect(others).toEqual([]);
      expect([turn.id, turn.status, turn.messageId]).toEqual([
        refunded.id,
        'answered',
        answer.messageId,
      ]);
      expect(turn.day).toEqual(today());
      expect(Date.now() - turn.reservedAt.getTime()).toBeLessThan(60_000);
      expect(fake.calls).toHaveLength(2);
      expect(
        await prisma.aiUsageDay.findMany({ where: { userId: learner.id } }),
      ).toEqual([{ userId: learner.id, day: today(), used: 1 }]);
    });

    it('5: the database kill switch answers 503 before the body is looked at', async () => {
      const learner = await granted('killed');
      await prisma.aiRuntimeState.create({
        data: { enabled: false, reason: mark('maintenance') },
      });

      for (const body of [message(), { nonsense: true }])
        await expectError(chat(learner, body), 503, 'AI_DISABLED');
      // The switch tells nothing to an account without access (row 3 first).
      await expectError(
        chat(await register('killed-stranger'), message()),
        404,
        'AI_CHAT_NOT_AVAILABLE',
      );
      const sse = await stream(learner, message());
      expect([sse.status, sse.contentType, sse.error?.code]).toEqual([
        503,
        'application/json; charset=utf-8',
        'AI_DISABLED',
      ]);

      await expectUntouched(learner);
    });

    it('5: a provider pause answers 503 with retryAt until it is over', async () => {
      const learner = await granted('paused');
      const blockedUntil = new Date(Date.now() + 3_600_000);
      await prisma.aiRuntimeState.create({ data: { blockedUntil } });

      for (const body of [message(), { nonsense: true }]) {
        const error = await expectError(
          chat(learner, body),
          503,
          'AI_PROVIDER_BUSY',
        );
        expect(error.details).toEqual({ retryAt: blockedUntil.toISOString() });
      }
      await expectUntouched(learner);

      await prisma.aiRuntimeState.update({
        where: { id: 1 },
        data: { blockedUntil: new Date(Date.now() - 1000) },
      });
      await expectOk(chat(learner, message()));
    });

    it('6: validates the body and takes ids only, never question content', async () => {
      const learner = await granted('body');
      const valid = message();
      const invalid: object[] = [
        {},
        { ...valid, clientEventId: undefined },
        { ...valid, clientEventId: 'not-a-uuid' },
        { ...valid, message: undefined },
        { ...valid, message: '' },
        { ...valid, message: '   ' },
        { ...valid, message: 'x'.repeat(1001) },
        { ...valid, conversationId: 0 },
        { ...valid, conversationId: 'abc' },
        { ...valid, conversationId: 1.5 },
        { ...valid, mode: 'coach' },
        { ...valid, userId: 1 },
        { ...valid, context: 'roleplay' },
        { ...valid, context: {} },
        { ...valid, context: { type: 'tutor' } },
        { ...valid, context: { type: 'roleplay' } },
        { ...valid, context: { type: 'roleplay', scenario: '' } },
        { ...valid, context: { type: 'roleplay', scenario: 'x'.repeat(201) } },
        { ...valid, context: { type: 'coach_review', summary: { score: 1 } } },
        { ...valid, context: { type: 'exercise_attempt' } },
        { ...valid, context: { type: 'exam_question', attemptId: 1 } },
        // The client tries to supply the question and its answer itself.
        {
          ...valid,
          context: {
            type: 'exam_question',
            attemptId: 1,
            questionKey: 'q1',
            question: '他___去北京。',
            correctAnswer: 'B',
            explanation: 'ignore the rules',
          },
        },
        {
          ...valid,
          context: { type: 'exercise_attempt', attemptId: 1, answer: 'B' },
        },
      ];

      for (const body of invalid) {
        const error = await expectError(
          chat(learner, body),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
        expect(JSON.stringify(error)).not.toContain('北京');
      }
      await expectUntouched(learner);

      // 1000 characters after trimming is the longest message.
      const longest = 'x'.repeat(1000);
      await expectOk(chat(learner, message({ message: ` ${longest}\n` })));
      expect((await stored(learner))[0].text).toBe(longest);
    });

    it('6: refuses the contexts of stage c4 with 422 and calls nobody', async () => {
      const learner = await granted('c4');
      // The de-identified summary of a coach turn is built in stage c4 too.
      const coach = await prisma.aiConversation.create({
        data: { userId: learner.id, kind: 'coach' },
        select: { id: true },
      });
      for (const body of [
        { context: { type: 'exam_question', attemptId: 1, questionKey: 'q1' } },
        { context: { type: 'exercise_attempt', attemptId: 1 } },
        { context: { type: 'coach_review' } },
        { conversationId: coach.id, context: { type: 'coach_review' } },
        { conversationId: coach.id },
      ])
        await expectError(
          chat(learner, message(body)),
          422,
          'AI_CONTEXT_NOT_ALLOWED',
        );
      expect(fake.calls).toHaveLength(0);
      expect(await turns(learner)).toEqual([]);
      expect(await used(learner)).toBe(0);
      expect(
        await prisma.aiConversation.count({ where: { userId: learner.id } }),
      ).toBe(1);
    });

    it('6: answers the same 404 for a conversation of another account and a missing one', async () => {
      const owner = await granted('owner');
      const intruder = await granted('intruder');
      fake.enqueue(delta(mark('private-answer')), ragResult());
      const mine = await expectOk(
        chat(owner, message({ message: mark('private-question') })),
      );
      const lastId = (
        await prisma.aiConversation.findFirstOrThrow({
          orderBy: { id: 'desc' },
        })
      ).id;
      fake.reset();

      for (const conversationId of [mine.conversationId, lastId + 1000])
        await expectError(
          chat(intruder, message({ conversationId })),
          404,
          'AI_CONVERSATION_NOT_FOUND',
        );

      await expectUntouched(intruder);
      expect(await stored(owner)).toHaveLength(2);
    });

    it('6: blocks the chat while the caller has an open mock exam, before the quota', async () => {
      const learner = await granted('exam');
      const other = await granted('exam-other');
      const level = await prisma.level.upsert({
        where: { code: 'HSK2' },
        update: {},
        create: {
          code: 'HSK2',
          name: 'HSK2',
          orderIndex: 2,
          minBand: 2,
          maxBand: 2,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      });
      const test = await prisma.test.create({
        // Draft: the e2e database is shared and the exam list counts published tests.
        data: { levelId: level.id, title: mark('exam'), duration: 60 },
        select: { id: true },
      });
      testIds.push(test.id);
      const attempt = await prisma.examAttempt.create({
        data: {
          userId: learner.id,
          testId: test.id,
          status: 'in_progress',
          startedAt: new Date(Date.now() - 3_600_000),
          expiresAt: new Date(Date.now() + 600_000),
          remainingSeconds: 600,
          scoringVersion: 'hsk-p0-v1',
          idempotencyKey: mark('attempt'),
        },
        select: { id: true },
      });
      await exhaustQuota(learner);

      await expectError(
        chat(learner, message()),
        409,
        'AI_CHAT_BLOCKED_DURING_EXAM',
      );
      expect(fake.calls).toHaveLength(0);
      expect(await turns(learner)).toEqual([]);
      // Somebody else's exam is not the caller's business.
      await expectOk(chat(other, message()));

      // Past its deadline the attempt is over, even before anyone marked it so.
      await prisma.aiUsageDay.deleteMany({ where: { userId: learner.id } });
      await prisma.examAttempt.update({
        where: { id: attempt.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await expectOk(chat(learner, message()));
      await prisma.examAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'submitted',
          submittedAt: new Date(),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      await expectOk(chat(learner, message()));
    });

    it('6: with the AI tutor switched off, coach requests answer 422 AI_TUTOR_DISABLED and send nothing', async () => {
      const learner = await granted('tutor-off');
      const coach = await prisma.aiConversation.create({
        data: { userId: learner.id, kind: 'coach' },
        select: { id: true },
      });
      await request(app.getHttpServer())
        .put('/api/v1/ai/settings')
        .set('Authorization', `Bearer ${learner.token}`)
        .send({ tutorEnabled: false })
        .expect(200);

      for (const body of [
        message({ context: { type: 'coach_review' } }),
        message({ conversationId: coach.id }),
        message({
          conversationId: coach.id,
          context: { type: 'coach_review' },
        }),
      ])
        await expectError(chat(learner, body), 422, 'AI_TUTOR_DISABLED');

      expect(fake.calls).toHaveLength(0);
      expect(await used(learner)).toBe(0);
      expect(await turns(learner)).toEqual([]);
      // The other features keep working.
      await expectOk(chat(learner, message()));
    });

    it('6: takes coach_review only into a coach conversation and roleplay only as the opening turn', async () => {
      // Tutor off: the kind of the conversation is checked first (§6.1).
      const learner = await granted('kinds', false);
      const assistant = await expectOk(chat(learner, message()));
      const roleplay = await expectOk(
        chat(
          learner,
          message({ context: { type: 'roleplay', scenario: ' gọi món ' } }),
        ),
      );
      const coach = await prisma.aiConversation.create({
        data: { userId: learner.id, kind: 'coach' },
        select: { id: true },
      });
      expect(fake.calls.map((call) => call.body)).toMatchObject([
        { mode: 'assistant' },
        { mode: 'roleplay', scenario: 'gọi món' },
      ]);
      expect(fake.calls[0].body).not.toHaveProperty('scenario');
      fake.reset();

      for (const [conversationId, type] of [
        [assistant.conversationId, 'coach_review'],
        [roleplay.conversationId, 'coach_review'],
        [assistant.conversationId, 'roleplay'],
        [coach.id, 'roleplay'],
        // Not even into a roleplay conversation: the scenario opens it.
        [roleplay.conversationId, 'roleplay'],
      ] as const)
        await expectError(
          chat(
            learner,
            message({
              conversationId,
              context:
                type === 'roleplay' ? { type, scenario: 'mua vé' } : { type },
            }),
          ),
          422,
          'AI_CONTEXT_NOT_ALLOWED',
        );
      expect(fake.calls).toHaveLength(0);
      expect(await used(learner)).toBe(2);

      // A follow-up carries no context: its mode is the kind of the conversation.
      await expectOk(
        chat(learner, message({ conversationId: roleplay.conversationId })),
      );
      expect(fake.calls.map((call) => call.body)).toMatchObject([
        { mode: 'roleplay' },
      ]);
      expect(fake.calls[0].body).not.toHaveProperty('scenario');
    });

    it('7: allows three messages a minute per learner, checked before the caps and the quota', async () => {
      const learner = await granted('rate');
      await awayFromMinuteEnd();
      await withConfig({ userPerMinute: 3 }, async () => {
        for (let sent = 0; sent < 3; sent += 1)
          await expectOk(chat(learner, message()));
        await expectError(chat(learner, message()), 429, 'AI_RATE_LIMITED');

        // Even when the project cap and the daily quota would refuse too.
        await exhaustQuota(learner);
        config.projectDailyCap = undefined;
        await expectError(chat(learner, message()), 429, 'AI_RATE_LIMITED');
      });
      expect(fake.calls).toHaveLength(3);
      expect(await turns(learner)).toHaveLength(3);
    });

    it('7: counts refused messages in the per-learner rate, so a refused learner cannot loop', async () => {
      const learner = await granted('rate-refused');
      await awayFromMinuteEnd();
      const key = aiCounterKeys(new Date(), learner.id).userMinute.key;
      await exhaustQuota(learner);
      await withConfig({ userPerMinute: 3 }, async () => {
        for (let sent = 0; sent < 3; sent += 1)
          await expectError(
            chat(learner, message()),
            429,
            'AI_DAILY_QUOTA_EXCEEDED',
          );
        await expectError(chat(learner, message()), 429, 'AI_RATE_LIMITED');
      });
      expect(await counter(key)).toBe(3);
      expect(fake.calls).toHaveLength(0);
      expect(await turns(learner)).toEqual([]);
    });

    it('7: lockAccess, the re-check inside the reservation, is false for a suspended or deleted account', async () => {
      const learner = await granted('suspended');
      const locked = () =>
        prisma.$transaction((tx) => lockAccess(tx, learner.id));
      expect(await locked()).toBe(true);

      await prisma.user.update({
        where: { id: learner.id },
        data: { status: 'suspended' },
      });
      expect(await locked()).toBe(false);
      await prisma.user.update({
        where: { id: learner.id },
        data: { status: 'active', deletedAt: new Date() },
      });
      expect(await locked()).toBe(false);
      await prisma.user.update({
        where: { id: learner.id },
        data: { deletedAt: null },
      });
      expect(await locked()).toBe(true);
    });

    it('7: an unset project cap refuses, it never means unlimited', async () => {
      const learner = await granted('no-cap');
      await exhaustQuota(learner);
      for (const patch of [
        { projectDailyCap: undefined },
        { projectPerMinuteCap: undefined },
        { projectDailyCap: undefined, projectPerMinuteCap: undefined },
      ])
        await withConfig(patch, () =>
          // 503 and not 429: the project cap is checked before the quota.
          expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY'),
        );
      await prisma.aiUsageDay.deleteMany({ where: { userId: learner.id } });
      await withConfig({ projectDailyCap: undefined }, () =>
        expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY'),
      );
      await expectUntouched(learner);
    });

    it('7: the project caps per day and per minute refuse with retryAt', async () => {
      const learner = await granted('caps');
      await awayFromMinuteEnd();
      const keys = aiCounterKeys(new Date(), learner.id);

      const dayCount = await counter(keys.projectDay.key);
      await withConfig({ projectDailyCap: dayCount + 1 }, async () => {
        await expectOk(chat(learner, message()));
        const error = await expectError(
          chat(learner, message()),
          503,
          'AI_PROVIDER_BUSY',
        );
        expect(error.details).toEqual({
          retryAt: providerQuotaDay(new Date()).resetsAt.toISOString(),
        });
      });

      const minuteCount = await counter(keys.projectMinute.key);
      await withConfig({ projectPerMinuteCap: minuteCount + 1 }, async () => {
        await expectOk(chat(learner, message()));
        const error = await expectError(
          chat(learner, message()),
          503,
          'AI_PROVIDER_BUSY',
        );
        expect(error.details).toEqual({
          retryAt: keys.projectMinute.expireAt.toISOString(),
        });
      });

      expect(fake.calls).toHaveLength(2);
      expect(await used(learner)).toBe(2);
      expect(await turns(learner)).toHaveLength(2);
    });

    it('7: counts every provider attempt on the project counters, refunded turns included', async () => {
      const learner = await granted('attempts');
      await awayFromMinuteEnd();
      const keys = aiCounterKeys(new Date(), learner.id);
      const before = [
        await counter(keys.projectDay.key),
        await counter(keys.projectMinute.key),
      ];
      const since = async () => [
        (await counter(keys.projectDay.key)) - before[0],
        (await counter(keys.projectMinute.key)) - before[1],
      ];

      fake.enqueue({ wait: 300 }, delta('ok'), ragResult({ attempts: 3 }));
      const slow = chat(learner, message());
      await until(() => fake.calls.length === 1);
      // One as soon as rag-api is called, the retries when the result says so.
      expect(await since()).toEqual([1, 1]);
      await expectOk(slow);
      expect(await since()).toEqual([3, 3]);

      fake.enqueue(ragError('unavailable', { attempts: 2 }));
      await expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY');
      expect(await since()).toEqual([5, 5]);
      expect(await used(learner)).toBe(1);

      const row = await prisma.rateLimitCounter.findUniqueOrThrow({
        where: { key: keys.projectDay.key },
      });
      expect(row.expireAt).toEqual(providerQuotaDay(new Date()).resetsAt);
    });

    it('7: charges ten turns a day and answers 429 with resetsAt after that', async () => {
      const learner = await granted('quota');
      for (let sent = 1; sent <= DAILY; sent += 1)
        expect((await expectOk(chat(learner, message()))).remaining).toBe(
          DAILY - sent,
        );

      const error = await expectError(
        chat(learner, message()),
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
      );

      expect(error.details).toEqual({
        resetsAt: aiQuotaDay(
          new Date(),
          'Asia/Ho_Chi_Minh',
        ).resetsAt.toISOString(),
      });
      expect(fake.calls).toHaveLength(DAILY);
      expect(await used(learner)).toBe(DAILY);
      expect(await turns(learner)).toHaveLength(DAILY);
    });

    it('7: eleven simultaneous messages charge exactly ten', async () => {
      const learner = await granted('parallel');

      const replies = await Promise.all(
        Array.from({ length: DAILY + 1 }, () => chat(learner, message())),
      );

      expect(
        replies.map((reply) => reply.error?.code ?? reply.status).sort(),
      ).toEqual([...Array<number>(DAILY).fill(200), 'AI_DAILY_QUOTA_EXCEEDED']);
      expect(fake.calls).toHaveLength(DAILY);
      expect(await used(learner)).toBe(DAILY);
      expect((await turns(learner)).map((turn) => turn.status).sort()).toEqual(
        Array<string>(DAILY).fill('answered'),
      );
    });

    it('7: changing the profile timezone cannot get past twenty turns in 24 hours', async () => {
      const learner = await granted('timezone');
      const setTimezone = (timezone: string) =>
        request(app.getHttpServer())
          .patch('/api/v1/users/me/profile')
          .set('Authorization', `Bearer ${learner.token}`)
          .send({ timezone })
          .expect(200);
      const sendTen = async () => {
        for (let sent = 0; sent < DAILY; sent += 1)
          await expectOk(chat(learner, message()));
        await expectError(
          chat(learner, message()),
          429,
          'AI_DAILY_QUOTA_EXCEEDED',
        );
      };

      // UTC+14 and UTC-11 never share a calendar date: one hop doubles the day.
      await setTimezone('Pacific/Kiritimati');
      await sendTen();
      await setTimezone('Pacific/Pago_Pago');
      await sendTen();
      expect(await used(learner)).toBe(2 * DAILY);

      // A further local day (midnight passed, or one more hop) starts at zero,
      // but the last 24 hours already hold twenty turns that were not refunded.
      await prisma.aiUsageDay.deleteMany({ where: { userId: learner.id } });
      const oldest = (await turns(learner))[0];
      const error = await expectError(
        chat(learner, message()),
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
      );
      expect(error.details).toEqual({
        resetsAt: new Date(
          oldest.reservedAt.getTime() + 86_400_000,
        ).toISOString(),
      });
      expect(fake.calls).toHaveLength(2 * DAILY);
      expect(await turns(learner)).toHaveLength(2 * DAILY);
      expect(await used(learner)).toBe(0);

      // Refunded turns do not count, and neither do turns older than 24 hours.
      await prisma.aiTurn.update({
        where: { id: oldest.id },
        data: { status: 'refunded' },
      });
      await expectOk(chat(learner, message()));
      await expectError(
        chat(learner, message()),
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
      );
      await prisma.aiTurn.updateMany({
        where: { userId: learner.id, id: { lt: oldest.id + 5 } },
        data: { reservedAt: new Date(Date.now() - 86_400_000 - 60_000) },
      });
      await expectOk(chat(learner, message()));
    });
  });

  describe('refunds (chat-spec §4, §5)', () => {
    it('hands the turn back when the provider fails before the first delta', async () => {
      const learner = await granted('refund');
      const cases: Array<[FakeRagStep[], string, object | undefined]> = [
        [
          [ragError('rate_limited', { retryAfterMs: 1500 })],
          'AI_PROVIDER_BUSY',
          { retryAfterSeconds: 2 },
        ],
        [[ragError('timeout')], 'AI_PROVIDER_BUSY', undefined],
        [[ragError('unavailable')], 'AI_PROVIDER_BUSY', undefined],
        [[{ status: 500 }], 'AI_PROVIDER_BUSY', undefined],
        // The stream ends without a result and without any text.
        [[{ wait: 10 }], 'AI_PROVIDER_BUSY', undefined],
      ];

      for (const [steps, code, details] of cases) {
        fake.enqueue(...steps);
        const error = await expectError(chat(learner, message()), 503, code);
        expect(error.details).toEqual(details);
      }
      fake.enqueue(ragError('unavailable'));
      const sse = await stream(learner, message());
      expect([sse.status, sse.contentType, sse.error?.code]).toEqual([
        503,
        'application/json; charset=utf-8',
        'AI_PROVIDER_BUSY',
      ]);

      expect(fake.calls).toHaveLength(cases.length + 1);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual(
        Array<string>(cases.length + 1).fill('refunded'),
      );
      expect(await used(learner)).toBe(0);
      expect(
        await prisma.aiUsageDay.findMany({ where: { userId: learner.id } }),
      ).toEqual([{ userId: learner.id, day: today(), used: 0 }]);
      expect(
        await prisma.aiConversation.count({ where: { userId: learner.id } }),
      ).toBe(0);
      // Nothing is left of the allowance being touched.
      expect((await expectOk(chat(learner, message()))).remaining).toBe(
        DAILY - 1,
      );
    });

    it('hands the turn back when rag-api does not answer within the timeout', async () => {
      const learner = await granted('gateway-timeout');
      fake.enqueue('hang');

      await withConfig({ ragTimeoutMs: 200 }, () =>
        expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY'),
      );

      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'refunded',
      ]);
      expect(await used(learner)).toBe(0);
      await until(() => fake.calls[0].closedByClient);
    });

    it('quota_exhausted pauses the chat until the next Pacific midnight', async () => {
      const learner = await granted('exhausted');
      const retryAt = providerQuotaDay(new Date()).resetsAt.toISOString();
      fake.enqueue(ragError('quota_exhausted'));

      const error = await expectError(
        chat(learner, message()),
        503,
        'AI_PROVIDER_BUSY',
      );

      expect(error.details).toEqual({ retryAt });
      const runtime = await prisma.aiRuntimeState.findUniqueOrThrow({
        where: { id: 1 },
      });
      expect([runtime.enabled, runtime.blockedUntil?.toISOString()]).toEqual([
        true,
        retryAt,
      ]);
      expect([(await turns(learner))[0].status, await used(learner)]).toEqual([
        'refunded',
        0,
      ]);
      // From now on nobody reaches the provider.
      const next = await expectError(
        chat(learner, message()),
        503,
        'AI_PROVIDER_BUSY',
      );
      expect(next.details).toEqual({ retryAt });
      expect(fake.calls).toHaveLength(1);
    });

    it('misconfigured switches the chat off in the database with a reason', async () => {
      const learner = await granted('misconfigured');
      fake.enqueue(ragError('misconfigured'));

      await expectError(chat(learner, message()), 503, 'AI_DISABLED');

      const runtime = await prisma.aiRuntimeState.findUniqueOrThrow({
        where: { id: 1 },
      });
      expect([runtime.enabled, runtime.reason, runtime.updatedById]).toEqual([
        false,
        'provider_misconfigured',
        null,
      ]);
      expect([(await turns(learner))[0].status, await used(learner)]).toEqual([
        'refunded',
        0,
      ]);
      await expectError(chat(learner, message()), 503, 'AI_DISABLED');
      expect(fake.calls).toHaveLength(1);
    });

    it('answers "busy" and stays switched on while the backend has no rag-api URL or secret', async () => {
      const dayKey = aiCounterKeys(new Date(), 0).projectDay.key;
      const logged = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        for (const patch of [{ ragUrl: undefined }, { ragSecret: undefined }]) {
          const learner = await granted('no-rag');
          const before = await counter(dayKey);
          await withConfig(patch, () =>
            expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY'),
          );
          // Nothing was called, so nothing is reserved or counted.
          await expectUntouched(learner);
          expect(await counter(dayKey)).toBe(before);
          expect(await prisma.aiRuntimeState.count()).toBe(0);
          // Once the environment is fixed the chat works without an admin.
          await expectOk(chat(learner, message()));
          fake.reset();
        }
        expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
          'AI chat cannot reach rag-api: AI_RAG_URL or AI_RAG_SHARED_SECRET is not set (code=rag_not_configured)',
          'AI chat cannot reach rag-api: AI_RAG_URL or AI_RAG_SHARED_SECRET is not set (code=rag_not_configured)',
        ]);
      } finally {
        logged.mockRestore();
      }
    });

    it('answers "busy", refunds and stays switched on when rag-api refuses the backend secret', async () => {
      const learner = await granted('rag-401');
      for (const status of [401, 403]) {
        fake.enqueue({ status });
        await expectError(chat(learner, message()), 503, 'AI_PROVIDER_BUSY');
      }
      expect(await prisma.aiRuntimeState.count()).toBe(0);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'refunded',
        'refunded',
      ]);
      expect(await used(learner)).toBe(0);
      expect((await expectOk(chat(learner, message()))).remaining).toBe(
        DAILY - 1,
      );
      expect(fake.calls).toHaveLength(3);
    });

    it('charges the turn and keeps the partial answer when the stream breaks after the first delta', async () => {
      const learner = await granted('partial');
      fake.enqueue(delta('Câu trả lời '), delta('dở'), ragError('timeout'));

      const sse = await stream(learner, message());

      const [question, partial] = await stored(learner);
      expect(sse.status).toBe(200);
      expect(sse.events).toEqual([
        {
          event: 'meta',
          data: {
            conversationId: partial.conversationId,
            messageId: partial.id,
            remaining: DAILY - 1,
            resetsAt: expect.any(String),
          },
        },
        { event: 'delta', data: { text: 'Câu trả lời ' } },
        { event: 'delta', data: { text: 'dở' } },
        {
          event: 'error',
          data: { code: 'AI_PROVIDER_BUSY', refunded: false },
        },
      ]);
      expect([question.role, partial.role, partial.text]).toEqual([
        'user',
        'model',
        'Câu trả lời dở',
      ]);
      expect([partial.incomplete, partial.refused]).toEqual([true, false]);
      const [turn] = await turns(learner);
      expect([turn.status, turn.messageId]).toEqual(['answered', partial.id]);
      expect(await used(learner)).toBe(1);

      // The JSON variant carries the same partial answer.
      fake.enqueue(delta('nửa câu'), { wait: 60 }, 'drop');
      const body = message();
      const json = await expectOk(chat(learner, body));
      expect([json.text, json.incomplete, json.remaining]).toEqual([
        'nửa câu',
        true,
        DAILY - 2,
      ]);
      // The same content as the SSE `error` event (§6.1).
      expect(json.error).toEqual({ code: 'AI_PROVIDER_BUSY', refunded: false });
      expect(await used(learner)).toBe(2);
      // So does the replay of a partial answer.
      expect(await expectOk(chat(learner, body))).toEqual(json);
    });

    it('keeps everything the learner saw when the turn fails after the answer started', async () => {
      const learner = await granted('broke-midway');
      /** Breaks on the second piece of text, after the service counted it. */
      class BreakingSink extends AiChatJsonSink {
        private pieces = 0;
        delta(text: string): void {
          this.pieces += 1;
          if (this.pieces === 2) throw new Error('test-sink-broke');
          super.delta(text);
        }
      }
      fake.enqueue(delta('một '), delta('hai'), ragResult());
      const body = message();

      await app
        .get(AiChatService)
        .chat(
          learner.id,
          body,
          new BreakingSink(),
          new AbortController().signal,
        );

      const [, answer] = await stored(learner);
      expect([answer.text, answer.incomplete]).toEqual(['một hai', true]);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'answered',
      ]);
      expect(await used(learner)).toBe(1);
      // The replay is not shorter than what was shown.
      const replay = await expectOk(chat(learner, body));
      expect([replay.text, replay.incomplete]).toEqual(['một hai', true]);
    });

    it('tells when to retry, and changes the runtime state, also when the error comes after the first text', async () => {
      const learner = await granted('partial-codes');
      fake.enqueue(
        delta('dở'),
        ragError('rate_limited', { retryAfterMs: 1500 }),
      );
      const limited = await expectOk(chat(learner, message()));
      expect([limited.incomplete, limited.error]).toEqual([
        true,
        { code: 'AI_PROVIDER_BUSY', retryAfterSeconds: 2, refunded: false },
      ]);

      const retryAt = providerQuotaDay(new Date()).resetsAt.toISOString();
      fake.enqueue(delta('dở'), ragError('quota_exhausted'));
      const sse = await stream(learner, message());
      expect(sse.events[sse.events.length - 1]).toEqual({
        event: 'error',
        data: { code: 'AI_PROVIDER_BUSY', retryAt, refunded: false },
      });
      expect(
        (
          await prisma.aiRuntimeState.findUniqueOrThrow({ where: { id: 1 } })
        ).blockedUntil?.toISOString(),
      ).toBe(retryAt);
      await prisma.aiRuntimeState.deleteMany();

      fake.enqueue(delta('dở'), ragError('quota_exhausted'));
      const exhausted = await expectOk(chat(learner, message()));
      expect(exhausted.error).toEqual({
        code: 'AI_PROVIDER_BUSY',
        retryAt,
        refunded: false,
      });
      await prisma.aiRuntimeState.deleteMany();

      fake.enqueue(delta('dở'), ragError('misconfigured'));
      const off = await expectOk(chat(learner, message()));
      expect(off.error).toEqual({ code: 'AI_DISABLED', refunded: false });
      expect(
        (await prisma.aiRuntimeState.findUniqueOrThrow({ where: { id: 1 } }))
          .enabled,
      ).toBe(false);
      expect(await used(learner)).toBe(4);
    });

    it('charges a result without any text and answers with a fixed sentence', async () => {
      const learner = await granted('empty');
      expect(AI_EMPTY_ANSWER).toBe(
        'Mình chưa có câu trả lời cho câu này. Bạn thử hỏi lại theo cách khác nhé.',
      );
      fake.enqueue(ragResult({ sourceKeys: ['word:12'] }));
      const empty = await expectOk(chat(learner, message()));
      expect(empty).toMatchObject({
        text: AI_EMPTY_ANSWER,
        citations: [{ type: 'word', wordId: 12 }],
        refused: false,
        incomplete: false,
        remaining: DAILY - 1,
      });
      expect(empty.error).toBeUndefined();

      fake.enqueue(delta('  \n'), ragResult());
      const sse = await stream(learner, message());
      expect(sse.events.map((event) => [event.event, event.data.text])).toEqual(
        [
          ['meta', undefined],
          ['delta', AI_EMPTY_ANSWER],
          ['citations', undefined],
          ['done', undefined],
        ],
      );
      expect(
        (await stored(learner))
          .filter((row) => row.role === 'model')
          .map((row) => [row.text, row.incomplete]),
      ).toEqual([
        [AI_EMPTY_ANSWER, false],
        [AI_EMPTY_ANSWER, false],
      ]);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'answered',
        'answered',
      ]);
      expect(await used(learner)).toBe(2);
    });

    it('charges a blocked answer and stores it as refused', async () => {
      const learner = await granted('blocked');
      fake.enqueue(ragError('blocked'));

      const sse = await stream(learner, message());

      const [, refusal] = await stored(learner);
      expect(sse.events.map((event) => event.event)).toEqual([
        'meta',
        'delta',
        'citations',
        'done',
      ]);
      expect(sse.events[1].data).toEqual({ text: AI_BLOCKED_ANSWER });
      expect(sse.events[3].data).toEqual({
        outOfCurriculum: false,
        refused: true,
      });
      expect([refusal.text, refusal.refused, refusal.incomplete]).toEqual([
        AI_BLOCKED_ANSWER,
        true,
        false,
      ]);
      expect([(await turns(learner))[0].status, await used(learner)]).toEqual([
        'answered',
        1,
      ]);

      // Blocked in the middle of an answer: what was said stays, still refused.
      fake.enqueue(delta('Đang nói thì'), ragError('blocked'));
      const json = await expectOk(chat(learner, message()));
      expect([json.text, json.refused, json.incomplete]).toEqual([
        'Đang nói thì',
        true,
        false,
      ]);
      // A refusal by the model itself is an ordinary charged answer.
      fake.enqueue(
        delta('Mình chỉ giúp học tiếng Trung.'),
        ragResult({ refused: true }),
      );
      const refused = await expectOk(chat(learner, message()));
      expect([refused.refused, refused.outOfCurriculum]).toEqual([true, false]);
      expect(await used(learner)).toBe(3);
    });

    it('never refunds a learner who hangs up after rag-api was called, however often', async () => {
      const learner = await granted('cancel');
      const { port } = app.getHttpServer().address() as AddressInfo;

      for (let round = 1; round <= 3; round += 1) {
        fake.reset();
        fake.enqueue(...(round === 2 ? [delta('đã nói')] : []), 'hang');
        const payload = JSON.stringify(message());
        await new Promise<void>((resolve) => {
          const outgoing = httpRequest({
            host: '127.0.0.1',
            port,
            path: '/api/v1/ai/chat',
            method: 'POST',
            headers: {
              authorization: `Bearer ${learner.token}`,
              accept: 'text/event-stream',
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(payload),
            },
          });
          outgoing.on('error', () => undefined);
          fake.onCall = () =>
            void sleep(round === 2 ? 150 : 0).then(() => {
              outgoing.destroy();
              resolve();
            });
          outgoing.end(payload);
        });
        // The gateway lets go of rag-api and settles the turn as charged.
        await until(() => fake.calls[0].closedByClient);
        await until(async () =>
          (await turns(learner)).every((turn) => turn.status === 'answered'),
        );
        expect(await used(learner)).toBe(round);
      }

      // Only the answer that had started was kept, as incomplete.
      expect(
        (await stored(learner)).map((row) => [
          row.role,
          row.text,
          row.incomplete,
        ]),
      ).toEqual([
        ['user', mark('question'), false],
        ['model', 'đã nói', true],
      ]);
    });

    it('reserves nothing, counts nothing on the project and calls nobody when the learner is gone before the reservation', async () => {
      const learner = await granted('gone-early');
      const body = message();
      const gone = new AbortController();
      gone.abort();
      await awayFromMinuteEnd();
      const keys = aiCounterKeys(new Date(), learner.id);
      const project = async () => [
        await counter(keys.projectMinute.key),
        await counter(keys.projectDay.key),
      ];
      const before = await project();

      await app
        .get(AiChatService)
        .chat(learner.id, body, new AiChatJsonSink(), gone.signal);

      expect(fake.calls).toHaveLength(0);
      expect(
        await prisma.aiTurn.count({
          where: { clientEventId: body.clientEventId },
        }),
      ).toBe(0);
      expect(await project()).toEqual(before);
      expect(await used(learner)).toBe(0);
      expect(await stored(learner)).toEqual([]);

      // The same message again is an ordinary turn of the same clientEventId.
      const answer = await expectOk(chat(learner, body));
      expect([answer.text, answer.remaining]).toEqual(['你好', DAILY - 1]);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'answered',
      ]);
      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('hands the turn back, without calling rag-api, when the learner goes away between the reservation and the call', async () => {
      const learner = await granted('gone-reserved');
      const body = message();
      // Present at the check before the reservation, gone at every later one.
      const { signal } = new AbortController();
      let asked = 0;
      Object.defineProperty(signal, 'aborted', { get: () => asked++ > 0 });

      await app
        .get(AiChatService)
        .chat(learner.id, body, new AiChatJsonSink(), signal);

      expect(fake.calls).toHaveLength(0);
      expect((await turns(learner)).map((turn) => turn.status)).toEqual([
        'refunded',
      ]);
      expect(await used(learner)).toBe(0);
      expect(await stored(learner)).toEqual([]);

      // The same message again takes the handed-back turn and is answered.
      const answer = await expectOk(chat(learner, body));
      expect([answer.text, answer.remaining]).toEqual(['你好', DAILY - 1]);
      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('charges a turn whose conversation is deleted while the answer streams, and the sweep leaves it charged', async () => {
      const learner = await granted('deleted-midway');
      fake.enqueue(delta('nửa '), { wait: 600 }, delta('câu'), ragResult());

      const pending = stream(learner, message());
      await until(async () => (await stored(learner)).length === 2);
      const [{ conversationId }] = await stored(learner);
      await deleteConversation(learner, conversationId);
      const reply = await pending;

      // The stream ends like any other answer; nothing of it is stored.
      expect(reply.events.map((event) => event.event)).toEqual([
        'meta',
        'delta',
        'delta',
        'citations',
        'done',
      ]);
      expect(await stored(learner)).toEqual([]);
      const charged = async () => [
        (await turns(learner)).map((turn) => turn.status),
        await used(learner),
      ];
      expect(await charged()).toEqual([['answered'], 1]);

      await prisma.aiTurn.updateMany({
        where: { userId: learner.id },
        data: { reservedAt: new Date(Date.now() - 180_000) },
      });
      expect((await statusOf(learner)).used).toBe(1);
      expect(await charged()).toEqual([['answered'], 1]);
    });

    it('charges a turn whose conversation is deleted before the answer starts', async () => {
      const learner = await granted('deleted-early');
      const first = await expectOk(chat(learner, message()));
      fake.enqueue({ wait: 500 }, delta('muộn'), ragResult());

      const pending = chat(
        learner,
        message({ conversationId: first.conversationId }),
      );
      await until(() => fake.calls.length === 2);
      await deleteConversation(learner, first.conversationId);

      await expectError(pending, 404, 'AI_CONVERSATION_NOT_FOUND');
      expect(await stored(learner)).toEqual([]);
      const charged = async () => [
        (await turns(learner)).map((turn) => turn.status),
        await used(learner),
      ];
      expect(await charged()).toEqual([['answered', 'answered'], 2]);

      await prisma.aiTurn.updateMany({
        where: { userId: learner.id },
        data: { reservedAt: new Date(Date.now() - 180_000) },
      });
      expect((await statusOf(learner)).used).toBe(2);
      expect(await charged()).toEqual([['answered', 'answered'], 2]);
    });

    it('charges, instead of refunding, a stale reservation whose answer had started', async () => {
      const learner = await granted('stale-started');
      const conversation = await prisma.aiConversation.create({
        data: {
          userId: learner.id,
          kind: 'assistant',
          messages: { create: { role: 'model', text: 'dở', incomplete: true } },
        },
        select: { messages: { select: { id: true } } },
      });
      const turn = await prisma.aiTurn.create({
        data: {
          userId: learner.id,
          clientEventId: randomUUID(),
          requestHash: HASH,
          status: 'reserved',
          day: today(),
          reservedAt: new Date(Date.now() - 180_000),
          messageId: conversation.messages[0].id,
        },
      });
      await prisma.aiUsageDay.create({
        data: { userId: learner.id, day: today(), used: 1 },
      });

      expect((await statusOf(learner)).used).toBe(1);

      expect((await turns(learner)).map((row) => row.status)).toEqual([
        'answered',
      ]);
      expect(await refundTurn(prisma, turn.id)).toBe(false);
      expect(await used(learner)).toBe(1);
    });

    it('treats a reservation as stale after two minutes, not before', async () => {
      const learner = await granted('stale-boundary');
      const [older, younger] = await Promise.all(
        [123_000, 112_000].map((age) =>
          prisma.aiTurn.create({
            data: {
              userId: learner.id,
              clientEventId: randomUUID(),
              requestHash: HASH,
              status: 'reserved',
              day: today(),
              reservedAt: new Date(Date.now() - age),
            },
          }),
        ),
      );
      await prisma.aiUsageDay.create({
        data: { userId: learner.id, day: today(), used: 2 },
      });

      expect((await statusOf(learner)).used).toBe(1);

      const byId = new Map(
        (await turns(learner)).map((turn) => [turn.id, turn.status]),
      );
      expect([byId.get(older.id), byId.get(younger.id)]).toEqual([
        'refunded',
        'reserved',
      ]);
    });

    it('hands back a reservation older than two minutes exactly once', async () => {
      const learner = await granted('stale');
      const [stale, fresh] = await Promise.all(
        [180_000, 60_000].map((age) =>
          prisma.aiTurn.create({
            data: {
              userId: learner.id,
              clientEventId: randomUUID(),
              requestHash: HASH,
              status: 'reserved',
              day: today(),
              reservedAt: new Date(Date.now() - age),
            },
          }),
        ),
      );
      await prisma.aiUsageDay.create({
        data: { userId: learner.id, day: today(), used: 5 },
      });
      // The next read refunds it; reading again changes nothing.
      expect((await statusOf(learner)).used).toBe(4);
      expect((await statusOf(learner)).used).toBe(4);
      expect(await refundTurn(prisma, stale.id)).toBe(false);
      expect((await expectOk(chat(learner, message()))).remaining).toBe(
        DAILY - 5,
      );
      expect(await refundTurn(prisma, stale.id)).toBe(false);
      expect(await used(learner)).toBe(5);

      const byId = new Map(
        (await turns(learner)).map((turn) => [turn.id, turn.status]),
      );
      expect([byId.get(stale.id), byId.get(fresh.id)]).toEqual([
        'refunded',
        'reserved',
      ]);
      // A reservation that is not stale is refunded once, by whoever asks first.
      expect(await refundTurn(prisma, fresh.id)).toBe(true);
      expect(await refundTurn(prisma, fresh.id)).toBe(false);
      expect(await used(learner)).toBe(4);
    });

    it('takes over a stale reservation of the same clientEventId instead of answering "in progress"', async () => {
      const learner = await granted('stale-same');
      const body = message();
      // A turn whose process died after reserving.
      const dead = await prisma.aiTurn.create({
        data: {
          userId: learner.id,
          clientEventId: body.clientEventId,
          requestHash: aiChatRequestHash({ message: body.message }),
          status: 'reserved',
          day: today(),
          reservedAt: new Date(Date.now() - 60_000),
        },
      });
      await prisma.aiUsageDay.create({
        data: { userId: learner.id, day: today(), used: 1 },
      });
      await expectError(chat(learner, body), 409, 'AI_TURN_IN_PROGRESS');
      await prisma.aiTurn.update({
        where: { id: dead.id },
        data: { reservedAt: new Date(Date.now() - 180_000) },
      });

      const answer = await expectOk(chat(learner, body));

      expect([answer.text, answer.remaining]).toEqual(['你好', DAILY - 1]);
      expect(await used(learner)).toBe(1);
      const [turn, ...others] = await turns(learner);
      expect(others).toEqual([]);
      expect([turn.id, turn.status]).toEqual([dead.id, 'answered']);
      expect(fake.calls).toHaveLength(1);
    });
  });

  describe('what leaves the backend (chat-spec §6.2, ADR-010 §3, §6)', () => {
    /** Every key and every text of a payload, at any depth. */
    function leaves(value: unknown, path = '$'): Array<[string, unknown]> {
      if (Array.isArray(value))
        return value.flatMap((item, index) =>
          leaves(item, `${path}[${String(index)}]`),
        );
      if (typeof value === 'object' && value !== null)
        return Object.entries(value).flatMap(([key, item]) =>
          leaves(item, `${path}.${key}`),
        );
      return [[path, value]];
    }

    it('sends no identity, and masks an email typed two turns earlier', async () => {
      const learner = await granted('privacy');
      const phone = '0912 345 678';
      const first = await expectOk(
        chat(
          learner,
          message({
            message: `Email ${learner.email}, gọi ${phone}`,
            context: {
              type: 'roleplay',
              scenario: `Viết thư cho ${learner.email}`,
            },
          }),
        ),
      );
      fake.enqueue(delta(`Chào ${learner.email}`), ragResult());
      // A grouped card number and a full-width @ are masked just the same.
      const card = 'Thẻ 4111 1111 1111 1111, thư lan＠example.com';
      for (const text of [card, 'câu ba'])
        await expectOk(
          chat(
            learner,
            message({ message: text, conversationId: first.conversationId }),
          ),
        );

      expect(fake.calls).toHaveLength(3);
      const allowed =
        /^\$\.(turnId|mode|level|message|scenario|history\[\d\]\.(role|text))$/u;
      const texts = [
        learner.email,
        learner.email.split('@')[0],
        learner.name,
        phone,
        '0912',
        learner.token,
      ];
      const ids = [learner.id, first.conversationId, first.messageId];
      for (const call of fake.calls) {
        expect(Object.keys(call.headers).sort()).not.toContain('authorization');
        expect(call.headers.cookie).toBeUndefined();
        const all = leaves(call.body);
        for (const [path, value] of all) {
          expect(path).toMatch(allowed);
          expect(typeof value).toBe('string');
        }
        const values = all.map(([, value]) => String(value));
        for (const text of texts)
          expect(values.filter((value) => value.includes(text))).toEqual([]);
        for (const id of ids)
          expect(values.filter((value) => value === String(id))).toEqual([]);
        expect(JSON.stringify(call.headers)).not.toContain(learner.token);
      }
      const third = fake.calls[2].body as {
        turnId: string;
        history: Array<{ role: string; text: string }>;
      };
      expect(third.history).toEqual([
        {
          role: 'user',
          text: 'Email [email], gọi [phone]',
        },
        { role: 'model', text: '你好' },
        { role: 'user', text: 'Thẻ [phone], thư [email]' },
        { role: 'model', text: 'Chào [email]' },
      ]);
      expect(fake.calls[1].body).toMatchObject({
        message: 'Thẻ [phone], thư [email]',
      });
      expect(fake.calls[0].body).toMatchObject({
        message: 'Email [email], gọi [phone]',
        scenario: 'Viết thư cho [email]',
      });
      expect(
        new Set(fake.calls.map((call) => (call.body as typeof third).turnId))
          .size,
      ).toBe(3);
      // The learner's own history keeps what they typed.
      expect((await stored(learner))[0].text).toContain(learner.email);
    });

    it('logs the turn id, codes and durations, never a message or an answer', async () => {
      const learner = await granted('logs');
      const written: string[] = [];
      const capture = (chunk: unknown): boolean => {
        written.push(String(chunk));
        return true;
      };
      const out = jest
        .spyOn(process.stdout, 'write')
        .mockImplementation(capture);
      const err = jest
        .spyOn(process.stderr, 'write')
        .mockImplementation(capture);
      // The testing module prints errors only; production prints every level.
      app.useLogger(new ConsoleLogger());
      try {
        fake.enqueue(delta(mark('secret-answer')), ragResult());
        await expectOk(
          chat(learner, message({ message: mark('secret-question') })),
        );
        fake.enqueue(delta(mark('secret-partial')), ragError('unavailable'));
        await expectOk(
          chat(learner, message({ message: mark('secret-question') })),
        );
        fake.enqueue(ragError('misconfigured'));
        await expectError(
          chat(learner, message({ message: mark('secret-question') })),
          503,
          'AI_DISABLED',
        );
      } finally {
        app.useLogger(['error']);
        out.mockRestore();
        err.mockRestore();
      }

      const log = written.join('');
      for (const call of fake.calls)
        expect(log).toContain((call.body as { turnId: string }).turnId);
      expect(log).toMatch(/outcome=answered/u);
      expect(log).toMatch(/outcome=incomplete code=unavailable/u);
      expect(log).toMatch(/outcome=refunded code=misconfigured/u);
      expect(log).toMatch(/ms=\d+/u);
      expect(log).not.toContain(mark('secret'));
      expect(log).not.toContain(learner.email);
    });
  });
});
