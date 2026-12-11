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
import type { ContentStatus } from '@prisma/client';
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
import {
  keepAiRuntimeState,
  type KeptAiRuntimeState,
} from './utils/ai-runtime-state';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';
import { deleteTestLevel } from './utils/level-cleanup';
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
  // Base 36 with a letter in the middle: never nine digits in a row, so the
  // mask does not take a marker for a phone number and payloads can be
  // compared literally.
  const run = `${Date.now().toString(36)}x${Math.floor(Math.random() * 1296).toString(36)}`;
  const mark = (name: string) => `AIC${run}-${name}`;
  const learners: Learner[] = [];
  const testIds: number[] = [];
  /** Rows of other modules a test made, removed after the run. */
  const cleanups: Array<() => Promise<unknown>> = [];
  let grammarSerial = 0;
  /**
   * The HSK6 level as `seedSources` found it (`null`: not there), put back
   * after every other cleanup: other specs create that level themselves.
   */
  let grammarLevelBefore:
    | { status: ContentStatus; deletedAt: Date | null }
    | null
    | undefined;
  /**
   * Learners with rows no one can delete: an exam attempt with its frozen
   * snapshot and a graded exercise attempt are immutable by trigger. Like the
   * exam e2e specs, their content is archived and they stay in the disposable
   * database.
   */
  const keptUserIds = new Set<number>();
  let serial = 0;
  let adminId = 0;
  let runtime: KeptAiRuntimeState | undefined;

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

  const levelId = async (code: string, orderIndex: number) =>
    (
      await prisma.level.upsert({
        where: { code },
        update: {},
        create: {
          code,
          name: code,
          orderIndex,
          minBand: orderIndex,
          maxBand: orderIndex,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;

  const EXAM_IDS = { media: 987_654, question: 876_543, passage: 'psg-765432' };
  /**
   * A mock exam of `learner` with a frozen snapshot of two questions, handed
   * in three days ago when it is finished. The snapshot is immutable, so the
   * attempt stays in the disposable database.
   */
  async function seedExam(
    learner: Learner,
    status: 'submitted' | 'timed_out' | 'in_progress' | 'invalidated',
    options: {
      expiresInMs?: number;
      graded?: boolean;
      answer?: object;
      passage?: string;
      content?: string;
    } = {},
  ) {
    const title = mark('exam-title');
    const test = await prisma.test.create({
      // Draft: the e2e database is shared and the exam list counts published tests.
      data: { levelId: await levelId('HSK2', 2), title, duration: 60 },
      select: { id: true },
    });
    testIds.push(test.id);
    keptUserIds.add(learner.id);
    const finished = status === 'submitted' || status === 'timed_out';
    const attempt = await prisma.examAttempt.create({
      data: {
        userId: learner.id,
        testId: test.id,
        status,
        startedAt: new Date(Date.now() - 10 * 86_400_000),
        expiresAt: new Date(Date.now() + (options.expiresInMs ?? -3_600_000)),
        submittedAt: finished ? new Date(Date.now() - 3 * 86_400_000) : null,
        remainingSeconds: 0,
        scoringVersion: 'hsk-p0-v1',
        idempotencyKey: mark(`attempt-${String(test.id)}`),
      },
      select: { id: true },
    });
    const question = {
      orderIndex: 1,
      questionId: EXAM_IDS.question,
      questionVersion: 1,
      skill: 'reading',
      audio: null,
      image: null,
    };
    await prisma.examAttemptSnapshot.create({
      data: {
        attemptId: attempt.id,
        testVersion: 1,
        snapshotVersion: 1,
        contentHash: `hash-${String(attempt.id)}`,
        payload: {
          schemaVersion: 1,
          test: {
            id: test.id,
            title,
            instruction: null,
            levelCode: 'HSK2',
            durationMinutes: 60,
            passScore: null,
            maxScore: 200,
            scoringVersion: 'hsk-p0-v1',
          },
          sections: [
            {
              key: 's1',
              orderIndex: 1,
              skill: 'reading',
              title: 'Đọc hiểu',
              instruction: 'Chọn đáp án đúng',
              maxScore: 100,
              groups: [
                {
                  key: 'g1',
                  orderIndex: 1,
                  title: null,
                  instruction: null,
                  // No client renders it, so none of it may be sent (chat-spec §6.2).
                  content: {
                    passages: [
                      {
                        id: EXAM_IDS.passage,
                        text: options.passage ?? '他昨天去北京了。',
                      },
                    ],
                  },
                  audio: null,
                  image: {
                    mediaId: EXAM_IDS.media,
                    kind: 'image',
                    mimeType: 'image/png',
                    durationMs: null,
                  },
                  questions: [
                    {
                      ...question,
                      key: 'q1',
                      type: 'mcq',
                      content: options.content ?? '他昨天去哪儿了？',
                      answers: {
                        options: [
                          { id: 'A', text: '上海' },
                          { id: 'B', text: '北京' },
                        ],
                      },
                      correctAnswer: { optionId: 'B' },
                      explanation: '短文说“去北京了”。',
                    },
                    {
                      ...question,
                      key: 'q2',
                      type: 'arrange_sentence',
                      content: 'Sắp xếp thành câu',
                      answers: {
                        tokens: [
                          { id: 't1', text: '学生' },
                          { id: 't2', text: '我' },
                          { id: 't3', text: '是' },
                        ],
                      },
                      correctAnswer: { tokenIds: ['t2', 't3', 't1'] },
                      explanation: null,
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
    if (options.answer !== undefined)
      await prisma.examAnswer.create({
        data: {
          attemptId: attempt.id,
          snapshotQuestionKey: 'q1',
          answer: options.answer,
        },
      });
    if (options.graded)
      await prisma.result.create({
        data: {
          userId: learner.id,
          testId: test.id,
          attemptId: attempt.id,
          score: 60,
          maxScore: 200,
          passed: false,
          scoringVersion: 'hsk-p0-v1',
          detailJson: {
            schemaVersion: 1,
            attemptScoringVersion: 'hsk-p0-v1',
            snapshotContentHash: `hash-${String(attempt.id)}`,
            counts: {
              answeredCount: 1,
              correctCount: 0,
              incorrectCount: 1,
              unansweredCount: 1,
            },
            sections: [],
            weakAreas: [],
            questions: [
              { key: 'q1', isCorrect: false },
              { key: 'q2', isCorrect: false },
            ],
          },
          publishedAt: new Date(),
          skillScores: {
            create: [
              { skill: 'listening', score: 20, total: 50 },
              { skill: 'reading', score: 40, total: 50 },
            ],
          },
        },
      });
    return { attemptId: attempt.id, testId: test.id, title };
  }

  /** What `seedExam` freezes for `q1`, as the backend must describe it. */
  const examQuestion = (extra: object = {}) => ({
    source: 'exam',
    type: 'mcq',
    skill: 'reading',
    sectionTitle: 'Đọc hiểu',
    sectionInstruction: 'Chọn đáp án đúng',
    content: '他昨天去哪儿了？',
    options: ['上海', '北京'],
    learnerAnswer: null,
    correctAnswer: '北京',
    explanation: '短文说“去北京了”。',
    hasUnseenMedia: true,
    ...extra,
  });

  /**
   * A published textbook course with one unit per grade and one ready lesson
   * in each; archived after the run.
   */
  async function seedCourse(grades: number[]) {
    serial += 1;
    const course = await prisma.course.create({
      data: {
        // Course_code_format_check: capitals, digits and underscores.
        code: `AIC${run.toUpperCase()}_${String(serial)}`,
        kind: 'textbook',
        curriculumVersion: 'HSK_2_0',
        title: mark('course'),
        orderIndex: 800_000_000 + Math.floor(Math.random() * 90_000_000),
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    const lessonIds: number[] = [];
    for (const [index, gradeNumber] of grades.entries()) {
      const unit = await prisma.courseUnit.create({
        data: {
          courseId: course.id,
          orderIndex: index + 1,
          gradeNumber,
          title: `Cấp ${String(gradeNumber)}`,
          status: 'published',
        },
        select: { id: true },
      });
      const lesson = await prisma.lesson.create({
        data: {
          courseUnitId: unit.id,
          title: mark('lesson'),
          orderIndex: 1,
          slug: mark(`lesson-${String(unit.id)}`).toLowerCase(),
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: {
              title: 'Topic',
              content: [{ type: 'text', value: 'M7.4c4' }],
              orderIndex: 1,
              status: 'published',
              publishedAt: new Date(),
            },
          },
        },
        select: { id: true },
      });
      lessonIds.push(lesson.id);
    }
    const archived = { status: 'archived' as const, deletedAt: new Date() };
    cleanups.push(
      () =>
        prisma.lesson.updateMany({
          where: { id: { in: lessonIds } },
          data: archived,
        }),
      () => prisma.course.update({ where: { id: course.id }, data: archived }),
    );
    return { courseId: course.id, lessonIds };
  }

  // CJK Extension A: Han text no seed and no other suite uses.
  const rareHan = () =>
    String.fromCodePoint(
      ...Array.from(
        { length: 4 },
        () => 0x3400 + Math.floor(Math.random() * 6500),
      ),
    );

  /** A dictionary word, public unless told otherwise; deleted after the run. */
  async function seedWord(
    data: {
      hanzi?: string;
      /** Compact key and tone numbers, e.g. `['xihuan', 'xi3 huan1']`. */
      pinyin?: [string, string];
      display?: string;
      status?: 'published' | 'draft';
      deletedAt?: Date;
      isPure?: boolean;
      meaning?: boolean;
      level?: string;
    } = {},
  ) {
    const hanzi = data.hanzi ?? rareHan();
    const [key, tone] = data.pinyin ?? ['zi', 'zi4'];
    const word = await prisma.word.create({
      data: {
        hanzi,
        pinyin: data.display ?? key,
        pinyinNormalized: key,
        pinyinTone: tone,
        status: data.status ?? 'published',
        deletedAt: data.deletedAt,
        isPure: data.isPure ?? true,
        ...(data.meaning === false
          ? {}
          : {
              meanings: {
                create: {
                  meaningOrder: 1,
                  meaningVi: `nghĩa của ${hanzi}`,
                  partOfSpeech: 'v',
                },
              },
            }),
        ...(data.level === undefined
          ? {}
          : {
              wordLevels: {
                create: { levelId: await levelId(data.level, 1) },
              },
            }),
      },
      select: { id: true, hanzi: true, pinyin: true },
    });
    cleanups.push(() => prisma.word.delete({ where: { id: word.id } }));
    return {
      ...word,
      /** The entry as rag-api gets it: the word row of `content:export:ai`. */
      source: {
        key: `word:${String(word.id)}`,
        title: `${word.hanzi} ${word.pinyin}`,
        text: `${word.hanzi} ${word.pinyin}\n(v) nghĩa của ${word.hanzi}`,
      },
    };
  }
  let like: Awaited<ReturnType<typeof seedWord>>;

  const enroll = (learner: Learner, courseId: number) =>
    prisma.courseEnrollment.create({
      data: { userId: learner.id, courseId, isCurrent: true },
    });

  const setGoal = async (learner: Learner, code: string, orderIndex: number) =>
    prisma.userGoal.create({
      data: {
        userId: learner.id,
        targetLevelId: await levelId(code, orderIndex),
        dailyMinutes: 15,
        startDate: today(),
      },
    });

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

    runtime = await keepAiRuntimeState(prisma);
    adminId = (await register('admin')).id;
    // This suite owns the two spellings in the disposable database. CC-CEDICT
    // has 喜欢 as "xi3 huan5"; here its last syllable is first tone, so that
    // the numbered spelling "xi3huan1" names it too.
    await prisma.word.deleteMany({
      where: { hanzi: { in: ['喜欢', '我喜欢你'] } },
    });
    like = await seedWord({
      hanzi: '喜欢',
      pinyin: ['xihuan', 'xi3 huan1'],
      display: 'xǐhuan',
    });
  });

  // Every test starts without the row and leaves the database as it found it.
  beforeEach(async () => {
    fake.reset();
    await runtime?.clear();
  });

  afterEach(async () => {
    await runtime?.restore();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const userIds = learners.map((learner) => learner.id);
        await runtime?.restore();
        // No catch anywhere below: a cleanup that fails must fail the run.
        for (const cleanup of cleanups) await cleanup();
        if (grammarLevelBefore === null)
          await deleteTestLevel(prisma, { code: 'HSK6' });
        else if (grammarLevelBefore !== undefined)
          await prisma.level.update({
            where: { code: 'HSK6' },
            data: grammarLevelBefore,
          });
        await prisma.examAttempt.deleteMany({
          where: { userId: { in: userIds }, snapshot: { is: null } },
        });
        // Attempts keep a Restrict FK on their Test: archived, as the exam
        // specs do.
        await prisma.test.updateMany({
          where: { id: { in: testIds } },
          data: { status: 'archived', deletedAt: new Date() },
        });
        await prisma.aiChatAccess.deleteMany({
          where: {
            OR: [{ userId: { in: userIds } }, { grantedById: { in: userIds } }],
          },
        });
        await prisma.aiConversation.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiTurn.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.aiUsageDay.deleteMany({
          where: { userId: { in: userIds } },
        });
        for (const id of userIds)
          await prisma.rateLimitCounter.deleteMany({
            where: { key: { startsWith: `ai:user:${String(id)}:` } },
          });
        await prisma.user.deleteMany({
          where: { id: { in: userIds.filter((id) => !keptUserIds.has(id)) } },
        });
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
        // A grammar point no row has, and a key of no known shape.
        ragResult({
          sourceKeys: [`word:${String(like.id)}`, 'grammar:HSK1-G031', 'bogus'],
        }),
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
        citations: [{ type: 'word', wordId: like.id, label: '喜欢 xǐhuan' }],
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
        // Ids only: the label is read again whenever the answer is shown.
        [
          true,
          'model',
          '把 là giới từ.',
          [{ type: 'word', wordId: like.id }],
          false,
        ],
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

    it('sends the level of the lesson studied most recently in the current course (Q398)', async () => {
      const learner = await granted('level');
      const course = await seedCourse([1, 2, 3]);
      const other = await seedCourse([5]);
      await enroll(learner, course.courseId);
      await setGoal(learner, 'HSK4', 4);
      const [hsk1, , hsk3] = course.lessonIds;
      const study = (
        lessonId: number,
        status: 'learning' | 'done',
        daysAgo: number,
      ) => {
        const at = new Date(Date.now() - daysAgo * 86_400_000);
        return prisma.progress.upsert({
          where: { userId_lessonId: { userId: learner.id, lessonId } },
          update: { status, lastActivityAt: at },
          create: {
            userId: learner.id,
            lessonId,
            status,
            completionPercent: status === 'done' ? 100 : 50,
            startedAt: at,
            completedAt: status === 'done' ? at : null,
            lastActivityAt: at,
          },
        });
      };

      // Nothing studied in the current course (another course does not
      // count): the goal answers.
      await study(other.lessonIds[0], 'learning', 0);
      await expectOk(chat(learner, message()));
      // An HSK1 lesson finished long ago, an HSK3 lesson studied since; the
      // HSK2 lesson between them was never opened.
      await study(hsk1, 'done', 9);
      await study(hsk3, 'learning', 2);
      await expectOk(chat(learner, message()));
      // Back to the HSK1 lesson after that.
      await study(hsk1, 'done', 1);
      await expectOk(chat(learner, message()));

      expect(
        fake.calls.map((call) => (call.body as { level: string }).level),
      ).toEqual(['HSK4', 'HSK3', 'HSK1']);
    });

    it('falls back to the placement, then the goal, then HSK1 when the course has no lesson', async () => {
      const empty = await seedCourse([]);
      const nothing = await granted('level-none');
      const learner = await granted('level-fallback');
      for (const each of [nothing, learner]) await enroll(each, empty.courseId);

      await expectOk(chat(nothing, message()));
      await setGoal(learner, 'HSK2', 2);
      await expectOk(chat(learner, message()));
      await prisma.placementAttempt.create({
        data: {
          userId: learner.id,
          status: 'completed',
          completedAt: new Date(),
          recommendedLevelId: await levelId('HSK4', 4),
        },
      });
      await expectOk(chat(learner, message()));

      expect(
        fake.calls.map((call) => (call.body as { level: string }).level),
      ).toEqual(['HSK1', 'HSK2', 'HSK4']);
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
      fake.enqueue(
        delta('bản lưu'),
        ragResult({ sourceKeys: [`word:${String(like.id)}`] }),
      );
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
          data: {
            items: [{ type: 'word', wordId: like.id, label: '喜欢 xǐhuan' }],
          },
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
        ...['content', 'question', 'correctAnswer', 'explanation'].flatMap(
          (key) => [
            {
              ...valid,
              context: {
                type: 'exam_question',
                attemptId: 1,
                questionKey: 'q1',
                [key]: '去北京',
              },
            },
            {
              ...valid,
              context: {
                type: 'exercise_attempt',
                attemptId: 1,
                [key]: '去北京',
              },
            },
          ],
        ),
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

    it('6: takes the ids of a context as typed: no boolean, numeric string or fraction for a number, no number for a key', async () => {
      const learner = await granted('body-ids');
      const cases: Array<[string, object]> = [
        ['exercise true', { type: 'exercise_attempt', attemptId: true }],
        ['exercise "1"', { type: 'exercise_attempt', attemptId: '1' }],
        ['exercise 1.5', { type: 'exercise_attempt', attemptId: 1.5 }],
        ['exercise null', { type: 'exercise_attempt', attemptId: null }],
        ...([true, '1', 1.5, [1]] as const).map(
          (attemptId): [string, object] => [
            `exam ${JSON.stringify(attemptId)}`,
            { type: 'exam_question', attemptId, questionKey: 'q1' },
          ],
        ),
        ...([12, true, ['q1']] as const).map(
          (questionKey): [string, object] => [
            `exam key ${JSON.stringify(questionKey)}`,
            { type: 'exam_question', attemptId: 1, questionKey },
          ],
        ),
        ['roleplay 12', { type: 'roleplay', scenario: 12 }],
      ];

      const replies = [];
      for (const [name, context] of cases) {
        const reply = await chat(learner, message({ context }));
        replies.push([name, reply.status, reply.error?.code]);
      }

      expect(replies).toEqual(
        cases.map(([name]) => [name, 400, 'REQUEST_VALIDATION_FAILED']),
      );
      await expectUntouched(learner);
    });

    it('6: explains a question of a finished exam from the snapshot the backend reads', async () => {
      const learner = await granted('explain');
      const graded = await seedExam(learner, 'submitted', {
        graded: true,
        answer: { choice: 'A' },
      });
      // Out of time and past the save grace, though nobody marked or graded it.
      const lapsed = await seedExam(learner, 'in_progress', {
        expiresInMs: -60_000,
      });
      const timedOut = await seedExam(learner, 'timed_out');
      const ask = (attemptId: number, questionKey: string) =>
        message({ context: { type: 'exam_question', attemptId, questionKey } });

      const first = await expectOk(chat(learner, ask(graded.attemptId, 'q1')));
      await expectOk(chat(learner, ask(lapsed.attemptId, 'q1')));
      await expectOk(chat(learner, ask(timedOut.attemptId, 'q2')));
      // A follow-up without context is an ordinary turn of that conversation.
      await expectOk(
        chat(learner, message({ conversationId: first.conversationId })),
      );

      expect(fake.calls[0].body).toEqual({
        turnId: expect.any(String),
        mode: 'explain',
        level: 'HSK1',
        message: mark('question'),
        history: [],
        question: examQuestion({ learnerAnswer: '上海', isCorrect: false }),
      });
      expect(fake.calls[1].body).toMatchObject({
        mode: 'explain',
        question: examQuestion(),
      });
      expect(
        (fake.calls[1].body as { question: object }).question,
      ).not.toHaveProperty('isCorrect');
      // Words, not the token ids of the attempt.
      expect(fake.calls[2].body).toMatchObject({
        mode: 'explain',
        question: {
          options: ['学生', '我', '是'],
          learnerAnswer: null,
          correctAnswer: '我 是 学生',
        },
      });
      expect(fake.calls[3].body).toMatchObject({ mode: 'assistant' });
      expect(fake.calls[3].body).not.toHaveProperty('question');
      expect(first).toMatchObject({ outOfCurriculum: false });
      // Reading never times an attempt out or grades it.
      expect(
        await prisma.examAttempt.findUniqueOrThrow({
          where: { id: lapsed.attemptId },
          select: { status: true, result: { select: { id: true } } },
        }),
      ).toEqual({ status: 'in_progress', result: null });
      // The spec names no conversation kind for an explained question.
      expect(
        await prisma.aiConversation.findMany({
          where: { userId: learner.id },
          select: { kind: true },
        }),
      ).toEqual(Array(3).fill({ kind: 'assistant' }));
      expect(await used(learner)).toBe(4);
    });

    it('6: a follow-up about a wrong answer sends the same context again; without it the turn is an ordinary one', async () => {
      const learner = await granted('explain-follow');
      const exam = await seedExam(learner, 'submitted', {
        graded: true,
        answer: { choice: 'A' },
      });
      const context = {
        type: 'exam_question',
        attemptId: exam.attemptId,
        questionKey: 'q1',
      };
      const question = examQuestion({
        learnerAnswer: '上海',
        isCorrect: false,
      });

      fake.enqueue(delta('answer 1'), ragResult());
      const first = await expectOk(
        chat(learner, message({ message: 'question 1', context })),
      );
      const follow = (text: string, extra: object = {}) =>
        chat(
          learner,
          message({
            message: text,
            conversationId: first.conversationId,
            ...extra,
          }),
        );
      fake.enqueue(delta('answer 2'), ragResult());
      const second = await expectOk(follow('question 2', { context }));
      await expectOk(follow('question 3'));

      const history = [
        { role: 'user', text: 'question 1' },
        { role: 'model', text: 'answer 1' },
      ];
      // (a) The same context: the backend reads the question again.
      expect(fake.calls[1].body).toEqual({
        turnId: expect.any(String),
        mode: 'explain',
        level: 'HSK1',
        message: 'question 2',
        history,
        question,
      });
      // (b) No context: nothing of the question but what the history says.
      expect(fake.calls[2].body).toEqual({
        turnId: expect.any(String),
        mode: 'assistant',
        level: 'HSK1',
        message: 'question 3',
        history: [
          ...history,
          { role: 'user', text: 'question 2' },
          { role: 'model', text: 'answer 2' },
        ],
      });
      expect(second.conversationId).toBe(first.conversationId);
      expect(
        await prisma.aiConversation.findMany({
          where: { userId: learner.id },
          select: { kind: true },
        }),
      ).toEqual([{ kind: 'assistant' }]);
    });

    it('6: an exam question answers 422 while the attempt is not over, and the same 404 for a foreign, missing or unknown one', async () => {
      const learner = await granted('explain-refused');
      const owner = await granted('explain-owner');
      const foreign = await seedExam(owner, 'submitted', { graded: true });
      const mine = await seedExam(learner, 'submitted', { graded: true });
      const invalidated = await seedExam(learner, 'invalidated');
      const lastId = (
        await prisma.examAttempt.findFirstOrThrow({ orderBy: { id: 'desc' } })
      ).id;
      const ask = (attemptId: number, questionKey = 'q1') =>
        chat(
          learner,
          message({
            context: { type: 'exam_question', attemptId, questionKey },
          }),
        );

      const notFound = [];
      for (const pending of [
        ask(foreign.attemptId),
        ask(lastId + 1000),
        ask(mine.attemptId, 'q99'),
      ])
        notFound.push(await expectError(pending, 404, 'AI_CONTEXT_NOT_FOUND'));
      // Nothing tells a foreign attempt from one that does not exist.
      expect(new Set(notFound.map((error) => JSON.stringify(error))).size).toBe(
        1,
      );
      await expectError(
        ask(invalidated.attemptId),
        422,
        'AI_CONTEXT_NOT_ALLOWED',
      );
      // Still running, or out of time but inside the save grace (answers are
      // still accepted): the open exam is refused first (§1.2 row 6).
      const closing = await seedExam(learner, 'in_progress', {
        expiresInMs: 1000,
      });
      const sinceExpiry = (attemptId: number, ms: number) =>
        prisma.examAttempt.update({
          where: { id: attemptId },
          data: { expiresAt: new Date(Date.now() - ms) },
        });
      const blocked = () =>
        expectError(ask(closing.attemptId), 409, 'AI_CHAT_BLOCKED_DURING_EXAM');
      await blocked();
      await sinceExpiry(closing.attemptId, 2000);
      await blocked();
      const running = await seedExam(learner, 'in_progress', {
        expiresInMs: 600_000,
      });
      await sinceExpiry(closing.attemptId, 6000);
      await expectError(
        ask(running.attemptId),
        409,
        'AI_CHAT_BLOCKED_DURING_EXAM',
      );

      // Refused before any reservation: no turn, no charge, no call.
      await expectUntouched(learner);

      // Six seconds after its time the grace is over: the attempt is finished
      // for the chat and its question can be explained.
      await sinceExpiry(running.attemptId, 6000);
      await expectOk(ask(closing.attemptId));
      expect(fake.calls[0].body).toMatchObject({
        mode: 'explain',
        question: examQuestion(),
      });
    });

    it('6: refuses a question that is too long to be sent whole, before any reservation', async () => {
      const learner = await granted('explain-long');
      const exam = await seedExam(learner, 'submitted', {
        graded: true,
        content: '文'.repeat(7000),
      });
      const ask = (questionKey: string) =>
        chat(
          learner,
          message({
            context: {
              type: 'exam_question',
              attemptId: exam.attemptId,
              questionKey,
            },
          }),
        );

      await expectError(ask('q1'), 422, 'AI_CONTEXT_NOT_ALLOWED');
      await expectUntouched(learner);
      // The other question of the same attempt is short and goes out.
      await expectOk(ask('q2'));
    });

    it('6: explains a graded exercise attempt; 422 before it is graded, the same 404 for a foreign or missing one', async () => {
      const learner = await granted('exercise');
      const owner = await granted('exercise-owner');
      const lesson = await prisma.lesson.create({
        data: {
          levelId: await levelId('HSK2', 2),
          title: mark('exercise-lesson'),
          slug: mark('exercise-lesson').toLowerCase(),
          orderIndex: 800_000_000 + Math.floor(Math.random() * 90_000_000),
        },
        select: { id: true },
      });
      const content = {
        options: [
          { id: 'o1', text: '茶' },
          { id: 'o2', text: '水' },
        ],
      };
      const exercise = await prisma.lessonExercise.create({
        data: {
          lessonId: lesson.id,
          type: 'mcq',
          prompt: '他喝什么？',
          content,
          answer: { optionId: 'o2' },
          explanation: '他说“喝水”。',
          orderIndex: 1,
        },
        select: { id: true },
      });
      const attempt = async (user: Learner, submitted: boolean, number = 1) =>
        (
          await prisma.lessonExerciseAttempt.create({
            data: {
              userId: user.id,
              exerciseId: exercise.id,
              attemptNumber: number,
              answer: { optionId: 'o1' },
              contentSnapshot: {
                exerciseId: exercise.id,
                lessonId: lesson.id,
                topicId: null,
                exerciseVersion: 1,
                type: 'mcq',
                prompt: '他喝什么？',
                content,
                authoritativeAnswer: { optionId: 'o2' },
                explanation: '他说“喝水”。',
                media: null,
                scoringVersion: 'lesson-activity-v1',
              },
              isCorrect: submitted ? false : null,
              submittedAt: submitted ? new Date() : null,
            },
            select: { id: true },
          })
        ).id;
      // The graded attempts are immutable: their learners and lesson stay.
      for (const kept of [learner, owner]) keptUserIds.add(kept.id);
      const graded = await attempt(learner, true);
      const open = await attempt(learner, false, 2);
      const foreign = await attempt(owner, true);
      cleanups.push(
        () => prisma.lessonExerciseAttempt.delete({ where: { id: open } }),
        () =>
          prisma.lesson.update({
            where: { id: lesson.id },
            data: { status: 'archived', deletedAt: new Date() },
          }),
      );
      const ask = (attemptId: number) =>
        chat(
          learner,
          message({ context: { type: 'exercise_attempt', attemptId } }),
        );

      const notFound = [
        await expectError(ask(foreign), 404, 'AI_CONTEXT_NOT_FOUND'),
        await expectError(ask(foreign + 100_000), 404, 'AI_CONTEXT_NOT_FOUND'),
      ];
      expect(notFound[0]).toEqual(notFound[1]);
      await expectError(ask(open), 422, 'AI_CONTEXT_NOT_ALLOWED');
      await expectUntouched(learner);

      await expectOk(ask(graded));
      expect(fake.calls[0].body).toEqual({
        turnId: expect.any(String),
        mode: 'explain',
        level: 'HSK1',
        message: mark('question'),
        history: [],
        question: {
          source: 'exercise',
          type: 'mcq',
          content: '他喝什么？',
          options: ['茶', '水'],
          learnerAnswer: '茶',
          correctAnswer: '水',
          explanation: '他说“喝水”。',
          isCorrect: false,
          hasUnseenMedia: false,
        },
      });
    });

    it('6: coach_review opens a coach conversation: mode coach, the de-identified summary, next actions from the backend list only', async () => {
      const learner = await granted('coach');
      const course = await seedCourse([1]);
      await enroll(learner, course.courseId);
      await setGoal(learner, 'HSK2', 2);
      await prisma.progress.create({
        data: {
          userId: learner.id,
          lessonId: course.lessonIds[0],
          status: 'done',
          completionPercent: 100,
          startedAt: new Date(Date.now() - 2 * 86_400_000),
          completedAt: new Date(Date.now() - 2 * 86_400_000),
          lastActivityAt: new Date(Date.now() - 2 * 86_400_000),
        },
      });
      await seedExam(learner, 'submitted', { graded: true });
      const words = [];
      for (const [index, lapses] of [3, 1].entries()) {
        const word = await prisma.word.create({
          data: {
            hanzi: `几${run}${String(index)}`,
            pinyin: 'ji',
            pinyinNormalized: 'ji',
            status: 'published',
            publishedAt: new Date(),
            meanings: { create: { meaningOrder: 1, meaningVi: 'mấy' } },
            userWords: { create: { userId: learner.id } },
          },
          select: { id: true, hanzi: true },
        });
        const card = await prisma.reviewCard.create({
          data: {
            userId: learner.id,
            wordId: word.id,
            state: 'review',
            dueAt: new Date(Date.now() - 3_600_000),
            lapses,
          },
          select: { id: true },
        });
        cleanups.push(
          () => prisma.reviewCard.delete({ where: { id: card.id } }),
          () => prisma.word.delete({ where: { id: word.id } }),
        );
        words.push(word.hanzi);
      }
      const summary = {
        currentLevel: 'HSK1',
        targetLevel: 'HSK2',
        lessons: { completed: 1, inProgress: 0, daysSinceLastActivity: 2 },
        exams: [
          {
            level: 'HSK2',
            daysAgo: 3,
            skills: [
              { skill: 'listening', score: 40 },
              { skill: 'reading', score: 80 },
            ],
          },
        ],
        review: { dueToday: 2, frequentLapses: [words[0]] },
        weakSkills: ['listening'],
        suggestedActions: [
          { id: 'a1', label: 'Ôn 2 thẻ đến hạn', target: { type: 'review' } },
        ],
      };
      const nextActions = [
        { label: 'Ôn 2 thẻ đến hạn', target: { type: 'review' } },
      ];

      // The model may only choose from the list: unknown ids are dropped.
      fake.enqueue(
        delta('Nhận xét'),
        ragResult({ actionIds: ['zz', 'a1', '/admin'] }),
      );
      const opened = await expectOk(
        chat(learner, message({ context: { type: 'coach_review' } })),
      );
      expect(opened).toMatchObject({ nextActions });
      expect(fake.calls[0].body).toEqual({
        turnId: expect.any(String),
        mode: 'coach',
        level: 'HSK1',
        message: mark('question'),
        history: [],
        summary,
      });

      // Every later turn of that conversation is a coach turn too (§2).
      fake.enqueue(delta('Tiếp'), ragResult({ actionIds: ['a1'] }));
      const next = await stream(
        learner,
        message({ conversationId: opened.conversationId }),
      );
      expect(next.events[next.events.length - 1]).toEqual({
        event: 'done',
        data: { outOfCurriculum: false, refused: false, nextActions },
      });
      expect(fake.calls[1].body).toMatchObject({
        mode: 'coach',
        summary,
        history: [
          { role: 'user', text: mark('question') },
          { role: 'model', text: 'Nhận xét' },
        ],
      });
      // The model chose nothing: no key at all.
      const third = await expectOk(
        chat(
          learner,
          message({
            conversationId: opened.conversationId,
            context: { type: 'coach_review' },
          }),
        ),
      );
      expect(third).not.toHaveProperty('nextActions');

      expect(
        await prisma.aiConversation.findMany({
          where: { userId: learner.id },
          select: { kind: true },
        }),
      ).toEqual([{ kind: 'coach' }]);
      // No other kind of turn carries the figures.
      await expectOk(chat(learner, message()));
      expect(fake.calls[3].body).toMatchObject({ mode: 'assistant' });
      expect(fake.calls[3].body).not.toHaveProperty('summary');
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

      // Open until its time and the save grace are over (answers are still
      // accepted until then), even before anyone marked it timed out.
      await prisma.aiUsageDay.deleteMany({ where: { userId: learner.id } });
      const sinceExpiry = (ms: number) =>
        prisma.examAttempt.update({
          where: { id: attempt.id },
          data: { expiresAt: new Date(Date.now() - ms) },
        });
      for (const ms of [-1000, 2000]) {
        await sinceExpiry(ms);
        await expectError(
          chat(learner, message()),
          409,
          'AI_CHAT_BLOCKED_DURING_EXAM',
        );
      }
      await sinceExpiry(6000);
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
      // A coach conversation from before the switch, with its history.
      const coach = await prisma.aiConversation.create({
        data: {
          userId: learner.id,
          kind: 'coach',
          messages: {
            create: [
              { role: 'user', text: mark('coach-history') },
              { role: 'model', text: mark('coach-answer') },
            ],
          },
        },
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
      // Nor by another door: a question asked into the coach conversation.
      await expectError(
        chat(
          learner,
          message({
            conversationId: coach.id,
            context: { type: 'exercise_attempt', attemptId: 1 },
          }),
        ),
        422,
        'AI_CONTEXT_NOT_ALLOWED',
      );

      // No summary and no line of the coach history left the backend.
      expect(fake.calls).toHaveLength(0);
      expect(await used(learner)).toBe(0);
      expect(await turns(learner)).toEqual([]);
      // The other features keep working.
      await expectOk(chat(learner, message()));
    });

    it('4: replays an answered coach turn after the tutor was switched off, without building a summary or calling rag-api', async () => {
      const learner = await granted('tutor-replay');
      fake.enqueue(delta('Nhận xét cũ'), ragResult());
      const body = message({ context: { type: 'coach_review' } });
      const first = await expectOk(chat(learner, body));
      await request(app.getHttpServer())
        .put('/api/v1/ai/settings')
        .set('Authorization', `Bearer ${learner.token}`)
        .send({ tutorEnabled: false })
        .expect(200);
      fake.reset();
      const summaryRead = jest.spyOn(prisma.reviewCard, 'count');

      try {
        // Row 4 comes before row 6: the stored answer, nothing new.
        expect(await expectOk(chat(learner, body))).toEqual(first);
        expect(first.text).toBe('Nhận xét cũ');
        expect(summaryRead).not.toHaveBeenCalled();
        expect(fake.calls).toHaveLength(0);
        expect(await used(learner)).toBe(1);
        // A new coach turn is refused as before.
        await expectError(
          chat(learner, message({ conversationId: first.conversationId })),
          422,
          'AI_TUTOR_DISABLED',
        );
        expect(fake.calls).toHaveLength(0);
      } finally {
        summaryRead.mockRestore();
      }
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
      // Q397: the scenario is kept on the roleplay conversation, nowhere else.
      expect(
        await prisma.aiConversation.findMany({
          where: { userId: learner.id },
          orderBy: { id: 'asc' },
          select: { kind: true, scenario: true },
        }),
      ).toEqual([
        { kind: 'assistant', scenario: null },
        { kind: 'roleplay', scenario: 'gọi món' },
        { kind: 'coach', scenario: null },
      ]);
      fake.reset();

      for (const [conversationId, type] of [
        [assistant.conversationId, 'coach_review'],
        [roleplay.conversationId, 'coach_review'],
        [assistant.conversationId, 'roleplay'],
        [coach.id, 'roleplay'],
        // Not even into a roleplay conversation: the scenario opens it.
        [roleplay.conversationId, 'roleplay'],
        // A question is explained in an assistant conversation only.
        [roleplay.conversationId, 'exam_question'],
        [coach.id, 'exercise_attempt'],
      ] as const)
        await expectError(
          chat(
            learner,
            message({
              conversationId,
              context: {
                roleplay: { type, scenario: 'mua vé' },
                coach_review: { type },
                exam_question: { type, attemptId: 1, questionKey: 'q1' },
                exercise_attempt: { type, attemptId: 1 },
              }[type],
            }),
          ),
          422,
          'AI_CONTEXT_NOT_ALLOWED',
        );
      expect(fake.calls).toHaveLength(0);
      expect(await used(learner)).toBe(2);

      // A follow-up carries no context: its mode is the kind of the
      // conversation, and a roleplay keeps the scenario it was opened with.
      await expectOk(
        chat(learner, message({ conversationId: roleplay.conversationId })),
      );
      await expectOk(
        chat(learner, message({ conversationId: assistant.conversationId })),
      );
      expect(fake.calls.map((call) => call.body)).toMatchObject([
        { mode: 'roleplay', scenario: 'gọi món' },
        { mode: 'assistant' },
      ]);
      expect(fake.calls[1].body).not.toHaveProperty('scenario');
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

    it('7: logs one line per turn refused by a project cap, naming the cap and nothing of the message', async () => {
      const learner = await granted('cap-logs');
      await awayFromMinuteEnd();
      const keys = aiCounterKeys(new Date(), learner.id);
      const logged = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const lines = () => logged.mock.calls.map(([line]) => String(line));
      const refuse = () =>
        expectError(
          chat(learner, message({ message: mark('secret-question') })),
          503,
          'AI_PROVIDER_BUSY',
        );
      try {
        // One answered turn, so both counters stand at a real cap (>= 1).
        await expectOk(chat(learner, message()));
        const dayCount = await counter(keys.projectDay.key);
        await withConfig({ projectDailyCap: dayCount }, refuse);
        expect(lines()).toEqual([
          'AI turn refused code=project_cap window=day',
        ]);

        const minuteCount = await counter(keys.projectMinute.key);
        await withConfig({ projectPerMinuteCap: minuteCount }, refuse);
        // An unset cap refuses too (ADR-010 §5) and is logged the same way.
        await withConfig({ projectDailyCap: undefined }, refuse);
        expect(lines()).toEqual([
          'AI turn refused code=project_cap window=day',
          'AI turn refused code=project_cap window=minute',
          'AI turn refused code=project_cap window=day',
        ]);
        expect(lines().join('\n')).not.toContain(mark('secret'));
        expect(lines().join('\n')).not.toContain(learner.email);
      } finally {
        logged.mockRestore();
      }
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
          expect(
            await prisma.aiRuntimeState.findUnique({ where: { id: 1 } }),
          ).toBeNull();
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
      expect(
        await prisma.aiRuntimeState.findUnique({ where: { id: 1 } }),
      ).toBeNull();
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
      await runtime?.clear();

      fake.enqueue(delta('dở'), ragError('quota_exhausted'));
      const exhausted = await expectOk(chat(learner, message()));
      expect(exhausted.error).toEqual({
        code: 'AI_PROVIDER_BUSY',
        retryAt,
        refunded: false,
      });
      await runtime?.clear();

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
      fake.enqueue(ragResult({ sourceKeys: [`word:${String(like.id)}`] }));
      const empty = await expectOk(chat(learner, message()));
      expect(empty).toMatchObject({
        text: AI_EMPTY_ANSWER,
        citations: [{ type: 'word', wordId: like.id, label: '喜欢 xǐhuan' }],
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
        const body = message();
        const payload = JSON.stringify(body);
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

        // The same message again: charged already and, without any text,
        // nothing to replay; with text, the part that was stored.
        const again = await chat(learner, body);
        expect([round, again.status, again.error?.code]).toEqual(
          round === 2
            ? [round, 200, undefined]
            : [round, 409, 'AI_EVENT_REUSED'],
        );
        if (round === 2)
          expect(again.data).toMatchObject({
            text: 'đã nói',
            incomplete: true,
          });
        expect(fake.calls).toHaveLength(1);
        expect(await used(learner)).toBe(round);
        expect(await turns(learner)).toHaveLength(round);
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
      expect(
        (await turns(learner)).map((turn) => [turn.status, turn.ragCalledAt]),
      ).toEqual([['refunded', null]]);
      expect(await used(learner)).toBe(0);
      expect(await stored(learner)).toEqual([]);

      // The same message again takes the handed-back turn and is answered.
      const answer = await expectOk(chat(learner, body));
      expect([answer.text, answer.remaining]).toEqual(['你好', DAILY - 1]);
      expect(fake.calls).toHaveLength(1);
      expect(await used(learner)).toBe(1);
    });

    it('hands the turn back at once when the work between the reservation and the call fails, and a resend runs it again', async () => {
      const learner = await granted('fails-unsent');
      const first = await expectOk(chat(learner, message()));
      const follow = () => message({ conversationId: first.conversationId });
      const down = (spy: jest.SpyInstance) =>
        spy.mockRejectedValueOnce(new Error('test-db-down'));
      const failures: Array<[string, object, () => jest.SpyInstance]> = [
        ['level', follow(), () => down(jest.spyOn(prisma.course, 'findMany'))],
        [
          'dictionary lookup',
          message({ message: '喜欢 là gì?' }),
          () => {
            // Only the lookup statement of ai-extra-sources.ts fails, with a
            // real database error; every other raw query of the turn runs.
            const real = prisma.$queryRaw.bind(prisma);
            return jest
              .spyOn(prisma, '$queryRaw')
              .mockImplementation((query, ...values) =>
                String((query as { sql?: string }).sql).includes('"position"')
                  ? real`SELECT 1 / 0`
                  : real(query, ...values),
              );
          },
        ],
        [
          'dictionary read',
          message({ message: '喜欢 là gì?' }),
          () => down(jest.spyOn(prisma.word, 'findMany')),
        ],
        [
          'history',
          follow(),
          () => down(jest.spyOn(prisma.aiMessage, 'findMany')),
        ],
        [
          'coach summary',
          message({ context: { type: 'coach_review' } }),
          () => down(jest.spyOn(prisma.reviewCard, 'count')),
        ],
        [
          'call mark',
          follow(),
          () => down(jest.spyOn(prisma.aiTurn, 'update')),
        ],
      ];

      const seen = [];
      for (const [name, body, spyOn] of failures) {
        fake.reset();
        const charged = await used(learner);
        const spy = spyOn();
        let failed: Reply;
        try {
          failed = await chat(learner, body);
        } finally {
          spy.mockRestore();
        }
        const [turn] = (await turns(learner)).slice(-1);
        seen.push([
          name,
          failed.status,
          failed.error?.code,
          turn.status,
          turn.ragCalledAt,
          (await used(learner)) - charged,
          fake.calls.length,
        ]);
        // Not "in progress" for two minutes: the same message runs again.
        const answer = await expectOk(chat(learner, body));
        expect([name, answer.text, fake.calls.length]).toEqual([
          name,
          '你好',
          1,
        ]);
        expect([name, (await used(learner)) - charged]).toEqual([name, 1]);
        expect((await turns(learner)).slice(-1)[0]).toMatchObject({
          id: turn.id,
          status: 'answered',
        });
      }

      // The learner gets the ordinary error, the unit is back, nothing was sent.
      expect(seen).toEqual(
        failures.map(([name]) => [
          name,
          500,
          'INTERNAL_SERVER_ERROR',
          'refunded',
          null,
          0,
          0,
        ]),
      );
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

    it('marks the turn in the database before rag-api is called, and not when nothing is sent', async () => {
      const learner = await granted('marker');
      fake.enqueue({ wait: 400 }, delta('muộn'), ragResult());
      const pending = chat(learner, message());
      await until(() => fake.calls.length === 1);
      // rag-api has the request and has not answered anything yet.
      const [running] = await turns(learner);
      expect([running.status, running.ragCalledAt]).toEqual([
        'reserved',
        expect.any(Date),
      ]);
      await expectOk(pending);

      // Handed back by rag-api: the same turn, reserved again, starts clean.
      const body = message();
      fake.enqueue(ragError('unavailable'));
      await expectError(chat(learner, body), 503, 'AI_PROVIDER_BUSY');
      const failed = (await turns(learner))[1];
      expect([failed.status, failed.ragCalledAt]).toEqual([
        'refunded',
        expect.any(Date),
      ]);
      // Present at the check before the reservation, gone at every later one.
      const { signal } = new AbortController();
      let asked = 0;
      Object.defineProperty(signal, 'aborted', { get: () => asked++ > 0 });
      await app
        .get(AiChatService)
        .chat(learner.id, body, new AiChatJsonSink(), signal);
      const again = (await turns(learner))[1];
      expect([again.id, again.status, again.ragCalledAt]).toEqual([
        failed.id,
        'refunded',
        null,
      ]);
      expect(fake.calls).toHaveLength(2);
    });

    it('never refunds a stale reservation for which rag-api was called; one that never got there is refunded once', async () => {
      const learner = await granted('stale-called');
      // Two turns whose process died: one after calling rag-api (its
      // conversation was deleted mid-stream, so no answer is attached), one
      // before the call.
      const [called, uncalled] = await Promise.all(
        [new Date(Date.now() - 179_000), null].map((ragCalledAt) =>
          prisma.aiTurn.create({
            data: {
              userId: learner.id,
              clientEventId: randomUUID(),
              requestHash: HASH,
              status: 'reserved',
              day: today(),
              reservedAt: new Date(Date.now() - 180_000),
              ragCalledAt,
            },
          }),
        ),
      );
      await prisma.aiUsageDay.create({
        data: { userId: learner.id, day: today(), used: 2 },
      });

      expect((await statusOf(learner)).used).toBe(1);
      expect((await statusOf(learner)).used).toBe(1);

      const byId = new Map(
        (await turns(learner)).map((turn) => [turn.id, turn.status]),
      );
      expect([byId.get(called.id), byId.get(uncalled.id)]).toEqual([
        'answered',
        'refunded',
      ]);
      for (const turn of [called, uncalled])
        expect(await refundTurn(prisma, turn.id)).toBe(false);
      expect(await used(learner)).toBe(1);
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

  describe('dictionary entries sent along (chat-spec §3.1, extraSources)', () => {
    const sentWith = (call: number) =>
      (fake.calls[call].body as { extraSources?: unknown }).extraSources;
    /** Sends one message and gives what rag-api got as `extraSources`. */
    async function sourcesFor(learner: Learner, text: string, extra = {}) {
      fake.reset();
      await expectOk(chat(learner, message({ message: text, ...extra })));
      expect(fake.calls).toHaveLength(1);
      return sentWith(0);
    }

    it('sends the word a message names in Han characters or in sure pinyin, as the export writes it, in two queries', async () => {
      const learner = await granted('extra');
      expect(like.source).toEqual({
        key: `word:${String(like.id)}`,
        title: '喜欢 xǐhuan',
        text: '喜欢 xǐhuan\n(v) nghĩa của 喜欢',
      });
      const lookups = jest.spyOn(prisma, '$queryRaw');
      const reads = jest.spyOn(prisma.word, 'findMany');
      // The lookup statement of ai-extra-sources.ts, and the read of the rows.
      const queries = () => [
        lookups.mock.calls.filter(([sql]) =>
          String((sql as { sql?: string }).sql).includes('"position"'),
        ).length,
        reads.mock.calls.length,
      ];
      try {
        expect(await sourcesFor(learner, '喜欢 nghĩa là gì?')).toEqual([
          like.source,
        ]);
        expect(queries()).toEqual([1, 1]);
        expect(await sourcesFor(learner, 'xǐhuan là gì')).toEqual([
          like.source,
        ]);
        expect(await sourcesFor(learner, 'xi3huan1')).toEqual([like.source]);
        // Each word once, however often and however it is named.
        expect(
          await sourcesFor(learner, '喜欢, 喜欢 và xǐhuan, XI3HUAN1'),
        ).toEqual([like.source]);

        // Vietnamese: no candidate, no key in the payload and no query.
        lookups.mockClear();
        reads.mockClear();
        for (const text of ['bà là gì', 'mà, ba, an ninh, là']) {
          expect(await sourcesFor(learner, text)).toBeUndefined();
          expect(fake.calls[0].body).not.toHaveProperty('extraSources');
        }
        expect(queries()).toEqual([0, 0]);
      } finally {
        lookups.mockRestore();
        reads.mockRestore();
      }
    });

    it('looks a run of Han characters up as a whole, never its parts', async () => {
      const learner = await granted('extra-run');
      // 喜欢 exists, a word spelled 我喜欢你 does not.
      expect(await sourcesFor(learner, '我喜欢你')).toBeUndefined();
      const sentence = await seedWord({
        hanzi: '我喜欢你',
        pinyin: ['woxihuanni', 'wo3 xi3 huan1 ni3'],
      });
      expect(await sourcesFor(learner, '我喜欢你')).toEqual([sentence.source]);
    });

    it('sends public words only, and the first five in the order of the message', async () => {
      const learner = await granted('extra-public');
      const hidden = [
        await seedWord({ status: 'draft' }),
        await seedWord({ deletedAt: new Date() }),
        await seedWord({ meaning: false }),
        await seedWord({ isPure: false }),
      ];
      // Public in the dictionary, but the export never writes a word without
      // a Vietnamese meaning, so the model must not get it here either.
      const englishOnly = await seedWord();
      await prisma.wordMeaning.updateMany({
        where: { wordId: englishOnly.id },
        data: { meaningVi: null, meaningEn: 'english only' },
      });
      hidden.push(englishOnly);
      const shown = await seedWord();
      expect(
        await sourcesFor(
          learner,
          `${hidden.map((word) => word.hanzi).join('、')} và ${shown.hanzi}`,
        ),
      ).toEqual([shown.source]);
      expect(
        await sourcesFor(learner, hidden.map((word) => word.hanzi).join(' ')),
      ).toBeUndefined();

      const seven = [];
      for (let count = 0; count < 7; count += 1) seven.push(await seedWord());
      // Named newest first: the order is the message's, not the ids'.
      seven.reverse();
      expect(
        await sourcesFor(
          learner,
          `So sánh ${seven.map((word) => word.hanzi).join(', ')} giúp mình`,
        ),
      ).toEqual(seven.slice(0, 5).map((word) => word.source));
    });

    it('sends two of three homophones, in the order of the dictionary search', async () => {
      const learner = await granted('extra-homophones');
      // No `v`: normalizePinyin rewrites it to `u:`. No `u` either, only so
      // that the key can never hold `u:`.
      const alphabet = 'abcdefghijklmnopqrstwxyz';
      const letters = Array.from(
        { length: 8 },
        () => alphabet[Math.floor(Math.random() * alphabet.length)],
      ).join('');
      const key = `q${letters}a`;
      const third = [key, `q${letters}a3`] as [string, string];
      const display = `q${letters}ǎ`;
      const first = await seedWord({ pinyin: third, display });
      await seedWord({ pinyin: third, display });
      // A word with a public level ranks before older words without one.
      const levelled = await seedWord({
        pinyin: third,
        display,
        level: 'HSK1',
      });
      // The same letters in another tone: not what the learner wrote.
      await seedWord({
        pinyin: [key, `q${letters}a4`],
        display: `q${letters}à`,
        level: 'HSK1',
      });

      expect(await sourcesFor(learner, `${display} là gì?`)).toEqual([
        levelled.source,
        first.source,
      ]);
      const search = await request(app.getHttpServer())
        .get('/api/v1/dictionary')
        .query({ query: display })
        .set('Authorization', `Bearer ${learner.token}`)
        .expect(200);
      expect(
        (search.body.data as Array<{ id: number }>)
          .slice(0, 2)
          .map((word) => word.id),
      ).toEqual([levelled.id, first.id]);
    });

    it('sends them on assistant and explain turns only, and never for a word of the history', async () => {
      const learner = await granted('extra-modes');
      const exam = await seedExam(learner, 'submitted', { graded: true });
      expect(
        await sourcesFor(learner, '喜欢 là gì?', {
          context: {
            type: 'exam_question',
            attemptId: exam.attemptId,
            questionKey: 'q1',
          },
        }),
      ).toEqual([like.source]);
      expect(fake.calls[0].body).toMatchObject({ mode: 'explain' });

      for (const context of [
        { type: 'roleplay', scenario: 'Nói về sở thích' },
        { type: 'coach_review' },
      ]) {
        expect(
          await sourcesFor(learner, '喜欢 là gì?', { context }),
        ).toBeUndefined();
        expect(fake.calls[0].body).not.toHaveProperty('extraSources');
      }

      fake.reset();
      const opened = await expectOk(
        chat(learner, message({ message: '喜欢 là gì?' })),
      );
      expect(sentWith(0)).toEqual([like.source]);
      await expectOk(
        chat(
          learner,
          message({
            message: 'cho mình thêm ví dụ',
            conversationId: opened.conversationId,
          }),
        ),
      );
      expect(fake.calls[1].body).toMatchObject({
        history: [{ role: 'user', text: '喜欢 là gì?' }, { role: 'model' }],
      });
      expect(fake.calls[1].body).not.toHaveProperty('extraSources');
    });
  });

  describe('sources of an answer (chat-spec §3.1, §3.2)', () => {
    const NO_ROW = 2_147_483_000;

    /** One public source of each type, plus a key-text topic, in one course lesson. */
    async function seedSources() {
      const word = await seedWord();
      if (grammarLevelBefore === undefined)
        grammarLevelBefore = await prisma.level.findUnique({
          where: { code: 'HSK6' },
          select: { status: true, deletedAt: true },
        });
      const grammarLevelId = await levelId('HSK6', 6);
      await prisma.level.update({
        where: { id: grammarLevelId },
        data: { status: 'published', deletedAt: null },
      });
      // A counter, not a random number: the code is unique and two seeded
      // points live until the end of the run. A point an earlier, broken run
      // left under the same test-only code goes first.
      grammarSerial += 1;
      const grammarCode = `HSK6-G${String(900 + grammarSerial)}`;
      await prisma.grammarPoint.deleteMany({ where: { code: grammarCode } });
      const point = await prisma.grammarPoint.create({
        data: {
          code: grammarCode,
          levelId: grammarLevelId,
          orderIndex: 800_000_000 + Math.floor(Math.random() * 90_000_000),
          title: mark('grammar-title'),
          pattern: '把 + O + V',
          status: 'published',
        },
        select: { id: true, code: true },
      });
      cleanups.push(() =>
        prisma.grammarPoint.delete({ where: { id: point.id } }),
      );
      const course = await seedCourse([1]);
      const [lessonId] = course.lessonIds;
      const [topic] = await prisma.topic.findMany({
        where: { lessonId },
        select: { id: true },
      });
      const keyText = await prisma.topic.create({
        data: {
          lessonId,
          title: 'Bài khoá 1',
          type: 'key_text',
          content: [{ type: 'text', value: '你好' }],
          orderIndex: 2,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      });
      return {
        wordId: word.id,
        pointId: point.id,
        grammarLevelId,
        courseId: course.courseId,
        lessonId,
        topicId: topic.id,
        keyTextId: keyText.id,
        // As rag-api names them, with keys that name no row in between.
        keys: [
          `lesson:${String(lessonId)}`,
          `word:${String(word.id)}`,
          `word:${String(NO_ROW)}`,
          `grammar:${point.code}`,
          `topic:${String(lessonId)}:${String(keyText.id)}`,
          // The topic exists, in another lesson.
          `topic:${String(NO_ROW)}:${String(topic.id)}`,
          `topic:${String(lessonId)}:${String(topic.id)}`,
          'grammar:HSK9-G999',
        ],
        ids: [
          { type: 'lesson', lessonId },
          { type: 'word', wordId: word.id },
          { type: 'grammar', code: point.code },
          { type: 'topic', lessonId, topicId: keyText.id },
          { type: 'topic', lessonId, topicId: topic.id },
        ],
        labels: [
          mark('lesson'),
          `${word.hanzi} zi`,
          mark('grammar-title'),
          'Bài khoá 1',
          'Topic',
        ],
      };
    }
    type Sources = Awaited<ReturnType<typeof seedSources>>;
    /** The citations a learner gets, without the source types in `hidden`. */
    const shown = (sources: Sources, hidden: string[] = []) =>
      sources.ids
        .map((ids, index) => ({ ...ids, label: sources.labels[index] }))
        .filter(
          (citation) =>
            !hidden.includes(citation.type) &&
            !(
              hidden.includes('keyText') &&
              'topicId' in citation &&
              citation.topicId === sources.keyTextId
            ) &&
            !(
              hidden.includes('plainTopic') &&
              'topicId' in citation &&
              citation.topicId === sources.topicId
            ),
        );
    const cited = (sources: Sources) => ragResult({ sourceKeys: sources.keys });
    const history = async (learner: Learner, conversationId: number) =>
      (
        (
          await request(app.getHttpServer())
            .get(`/api/v1/ai/conversations/${String(conversationId)}/messages`)
            .set('Authorization', `Bearer ${learner.token}`)
            .expect(200)
        ).body.data.items as Array<{ role: string; citations: unknown[] }>
      ).map((item) => item.citations);
    const citationsEvent = (events: SseEvent[]) =>
      events.find((event) => event.event === 'citations')?.data.items;

    it('returns each public source with its label, in the order rag-api gave, in JSON, SSE, the history and a replay', async () => {
      const learner = await granted('sources');
      const sources = await seedSources();
      const all = shown(sources);
      expect(all).toHaveLength(5);
      expect(all[1]).toEqual({
        type: 'word',
        wordId: sources.wordId,
        label: sources.labels[1],
      });

      fake.enqueue(delta('có nguồn'), cited(sources));
      const body = message();
      const first = await expectOk(chat(learner, body));
      expect(first.citations).toEqual(all);
      expect(first.outOfCurriculum).toBe(false);

      fake.enqueue(delta('có nguồn'), cited(sources));
      const streamed = await stream(
        learner,
        message({ conversationId: first.conversationId }),
      );
      expect(citationsEvent(streamed.events)).toEqual(all);

      // Stored: the ids of what was shown, never a label.
      expect((await stored(learner)).map((row) => row.citations)).toEqual([
        null,
        sources.ids,
        null,
        sources.ids,
      ]);

      // A page of history asks once per source type, however many answers.
      const reads = [
        jest.spyOn(prisma.word, 'findMany'),
        jest.spyOn(prisma.grammarPoint, 'findMany'),
        jest.spyOn(prisma.topic, 'findMany'),
        jest.spyOn(prisma.lesson, 'findMany'),
      ];
      try {
        expect(await history(learner, first.conversationId)).toEqual([
          [],
          all,
          [],
          all,
        ]);
        expect(reads.map((read) => read.mock.calls.length)).toEqual([
          1, 1, 1, 1,
        ]);
      } finally {
        for (const read of reads) read.mockRestore();
      }

      expect((await expectOk(chat(learner, body))).citations).toEqual(all);
      expect(citationsEvent((await stream(learner, body)).events)).toEqual(all);
      expect(fake.calls).toHaveLength(2);
    });

    it('drops a source that stopped being public from a new answer, from the history and from the replay of an old answer', async () => {
      const owner = await granted('sources-old');
      const reader = await granted('sources-new');
      const sources = await seedSources();
      fake.enqueue(delta('cũ'), cited(sources));
      const oldBody = message();
      const old = await expectOk(chat(owner, oldBody));
      expect(old.citations).toEqual(shown(sources));

      const draft = { status: 'draft' as const };
      const published = { status: 'published' as const, deletedAt: null };
      const word = { where: { id: sources.wordId } };
      const lesson = { where: { id: sources.lessonId } };
      const course = { where: { id: sources.courseId } };
      const point = { where: { id: sources.pointId } };
      const level = { where: { id: sources.grammarLevelId } };
      const topic = { where: { id: sources.topicId } };
      /** [name, what disappears, hide, put back] */
      const states: Array<
        [string, string[], () => Promise<unknown>, () => Promise<unknown>]
      > = [
        [
          'word unpublished',
          ['word'],
          () => prisma.word.update({ ...word, data: draft }),
          () => prisma.word.update({ ...word, data: published }),
        ],
        [
          'word soft-deleted',
          ['word'],
          () =>
            prisma.word.update({ ...word, data: { deletedAt: new Date() } }),
          () => prisma.word.update({ ...word, data: published }),
        ],
        [
          'word without a meaning',
          ['word'],
          () =>
            prisma.wordMeaning.deleteMany({
              where: { wordId: sources.wordId },
            }),
          () =>
            prisma.wordMeaning.create({
              data: {
                wordId: sources.wordId,
                meaningOrder: 1,
                meaningVi: 'nghĩa',
              },
            }),
        ],
        [
          'grammar point unpublished',
          ['grammar'],
          () => prisma.grammarPoint.update({ ...point, data: draft }),
          () =>
            prisma.grammarPoint.update({
              ...point,
              data: { status: 'published' },
            }),
        ],
        [
          'level of the grammar point unpublished',
          ['grammar'],
          () => prisma.level.update({ ...level, data: draft }),
          () => prisma.level.update({ ...level, data: published }),
        ],
        [
          'topic unpublished',
          ['plainTopic'],
          () => prisma.topic.update({ ...topic, data: draft }),
          () => prisma.topic.update({ ...topic, data: published }),
        ],
        [
          'key text hidden by the course',
          ['keyText'],
          () =>
            prisma.course.update({
              ...course,
              data: { keyTextVisible: false },
            }),
          () =>
            prisma.course.update({ ...course, data: { keyTextVisible: true } }),
        ],
        [
          'lesson unpublished',
          ['lesson', 'topic'],
          () => prisma.lesson.update({ ...lesson, data: draft }),
          () => prisma.lesson.update({ ...lesson, data: published }),
        ],
        [
          'course of the lesson unpublished',
          ['lesson', 'topic'],
          () => prisma.course.update({ ...course, data: draft }),
          () => prisma.course.update({ ...course, data: published }),
        ],
      ];

      const seen = [];
      for (const [name, hidden, hide, putBack] of states) {
        await hide();
        try {
          fake.enqueue(delta('mới'), cited(sources));
          const fresh = await expectOk(chat(reader, message()));
          seen.push([
            name,
            fresh.citations,
            (await history(owner, old.conversationId))[1],
            (await expectOk(chat(owner, oldBody))).citations,
          ]);
          expect(shown(sources, hidden).length).toBeLessThan(5);
        } finally {
          await putBack();
        }
      }
      expect(seen).toEqual(
        states.map(([name, hidden]) => [
          name,
          shown(sources, hidden),
          shown(sources, hidden),
          shown(sources, hidden),
        ]),
      );
      // What was stored did not change: public again, shown again.
      expect((await history(owner, old.conversationId))[1]).toEqual(
        shown(sources),
      );
      expect(fake.calls).toHaveLength(1 + states.length);
    });

    it('an assistant answer is outside the curriculum when none of its sources is left, and not when one is', async () => {
      const learner = await granted('sources-none');
      const word = await seedWord({ status: 'draft' });
      const keys = [
        `word:${String(word.id)}`,
        `word:${String(NO_ROW)}`,
        'grammar:HSK9-G999',
        `lesson:${String(NO_ROW)}`,
        `topic:${String(NO_ROW)}:${String(NO_ROW)}`,
      ];

      fake.enqueue(delta('chung'), ragResult({ sourceKeys: keys }));
      const none = await expectOk(chat(learner, message()));
      expect([none.citations, none.outOfCurriculum]).toEqual([[], true]);
      fake.enqueue(delta('chung'), ragResult({ sourceKeys: keys }));
      const streamed = await stream(learner, message());
      expect(streamed.events.slice(-2)).toEqual([
        { event: 'citations', data: { items: [] } },
        { event: 'done', data: { outOfCurriculum: true, refused: false } },
      ]);

      await prisma.word.update({
        where: { id: word.id },
        data: { status: 'published' },
      });
      fake.enqueue(delta('có nguồn'), ragResult({ sourceKeys: keys }));
      const one = await expectOk(chat(learner, message()));
      expect([one.citations, one.outOfCurriculum]).toEqual([
        [{ type: 'word', wordId: word.id, label: `${word.hanzi} zi` }],
        false,
      ]);
      expect(
        (await stored(learner))
          .filter((row) => row.role === 'model')
          .map((row) => [row.citations, row.outOfCurriculum]),
      ).toEqual([
        [[], true],
        [[], true],
        [[{ type: 'word', wordId: word.id }], false],
      ]);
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
              scenario: `Viết thư cho ${learner.email}, gọi ${phone}`,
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
        scenario: 'Viết thư cho [email], gọi [phone]',
      });
      // Q397: stored as typed, masked again on every later turn.
      expect(
        await prisma.aiConversation.findUniqueOrThrow({
          where: { id: first.conversationId },
          select: { kind: true, scenario: true },
        }),
      ).toEqual({
        kind: 'roleplay',
        scenario: `Viết thư cho ${learner.email}, gọi ${phone}`,
      });
      expect(
        fake.calls.map((call) => (call.body as { scenario?: string }).scenario),
      ).toEqual(Array<string>(3).fill('Viết thư cho [email], gọi [phone]'));
      expect(
        new Set(fake.calls.map((call) => (call.body as typeof third).turnId))
          .size,
      ).toBe(3);
      // The learner's own history keeps what they typed.
      expect((await stored(learner))[0].text).toContain(learner.email);
    });

    it('sends no identity and nothing of the group content with a question or a summary, and masks the texts of the question', async () => {
      const learner = await granted('privacy-context');
      await setGoal(learner, 'HSK2', 2);
      const exam = await seedExam(learner, 'submitted', {
        graded: true,
        answer: { choice: 'A' },
        passage: `请发邮件到 ${learner.email}，电话 0912 345 678。`,
        content: `写信给 ${learner.email}，电话 0912 345 678。`,
      });
      const explained = await expectOk(
        chat(
          learner,
          message({
            context: {
              type: 'exam_question',
              attemptId: exam.attemptId,
              questionKey: 'q1',
            },
          }),
        ),
      );
      const coached = await expectOk(
        chat(learner, message({ context: { type: 'coach_review' } })),
      );

      expect(fake.calls).toHaveLength(2);
      const question =
        'source|type|skill|sectionTitle|sectionInstruction|groupTitle|groupInstruction|content|options\\[\\d+\\]|learnerAnswer|correctAnswer|explanation|isCorrect|hasUnseenMedia';
      const summary =
        'currentLevel|targetLevel|lessons\\.(completed|inProgress|daysSinceLastActivity)|exams\\[\\d\\]\\.(level|daysAgo|skills\\[\\d\\]\\.(skill|score))|review\\.(dueToday|frequentLapses\\[\\d\\])|weakSkills\\[\\d\\]|suggestedActions\\[\\d\\]\\.(id|label|target\\.type)';
      const allowed = new RegExp(
        `^\\$\\.(turnId|mode|level|message|history\\[\\d\\]\\.(role|text)|question\\.(${question})|summary\\.(${summary}))$`,
        'u',
      );
      const texts = [
        learner.email,
        learner.email.split('@')[0],
        learner.name,
        learner.token,
        '0912',
        exam.title,
        '请发邮件到',
        'passages',
      ];
      const ids = [
        learner.id,
        explained.conversationId,
        explained.messageId,
        coached.conversationId,
        exam.attemptId,
        exam.testId,
        EXAM_IDS.media,
        EXAM_IDS.question,
        EXAM_IDS.passage,
      ];
      for (const call of fake.calls) {
        const all = leaves(call.body);
        for (const [path] of all) expect(path).toMatch(allowed);
        const serialized = JSON.stringify(call.body);
        for (const text of texts) expect(serialized).not.toContain(text);
        // The counts of the summary are numbers by its allowlist (unit test);
        // everything else that looks like an id of the learner is a leak.
        const values = all
          .filter(
            ([path, value]) =>
              typeof value === 'string' || !path.startsWith('$.summary.'),
          )
          .map(([, value]) => String(value));
        for (const id of ids)
          expect(values.filter((value) => value === String(id))).toEqual([]);
        expect(serialized).not.toMatch(
          /attemptId|questionKey|userId|testId|mediaId/u,
        );
      }
      expect(fake.calls[0].body).toMatchObject({
        mode: 'explain',
        question: { content: '写信给 [email]，电话 [phone]。' },
      });
      expect(fake.calls[0].body).not.toHaveProperty('summary');
      expect(fake.calls[1].body).toMatchObject({
        mode: 'coach',
        summary: { targetLevel: 'HSK2' },
      });
      expect(fake.calls[1].body).not.toHaveProperty('question');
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
