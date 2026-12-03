/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ContentStatus,
  MediaType,
  Prisma,
  QuestionType,
  Skill,
} from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { isPlacementSnapshot } from '../src/modules/placement/placement-snapshot';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M2.3a Pha A: A.6b placement routes (docs/product/placement-spec.md §1.2,
 * §2, §4). The answer chain is driven from the server snapshot (which option
 * is right), so the fixed right/wrong pattern does not depend on which bank
 * question the seed picked. Fixture questions are this suite's own; other
 * suites may add published questions to the same levels.
 */

/** R1/R11: never in a response while the attempt runs (exam-forbidden-keys). */
const FORBIDDEN_KEYS = [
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
];

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
    return keys;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

function expectNoForbiddenKeys(body: unknown): void {
  const keys = collectKeys(body);
  for (const forbidden of FORBIDDEN_KEYS) {
    expect(keys.filter((key) => key === forbidden)).toEqual([]);
  }
}

type QuestionView = {
  key: string;
  index: number;
  type: QuestionType;
  answers: { options?: Array<{ id: string; text: string }> };
};

async function createApp(enabled: boolean): Promise<INestApplication> {
  process.env.PLACEMENT_ENABLED = enabled ? 'true' : 'false';
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleFixture.createNestApplication();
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
  // H-FLAKE-1: bind 127.0.0.1 once instead of supertest's per-request `::`.
  await app.listen(0, '127.0.0.1');
  return app;
}

describe('Placement A.6b (M2.3a Pha A) E2E', () => {
  let app: INestApplication;
  let appOff: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const createdQuestionIds: number[] = [];
  const excludedQuestionIds: number[] = [];
  let tokenA: string;
  let tokenB: string;
  let userAId: number;
  let createdPoolTagId: number | null = null;
  let audioMediaId: number | null = null;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    appOff = await createApp(false);
    app = await createApp(true);
    prisma = app.get(PrismaService);

    const levels = [];
    for (const [index, code] of ['HSK1', 'HSK2', 'HSK3'].entries()) {
      levels.push(await upsertLevel(code, index + 1));
    }
    for (const levelId of levels) {
      for (let i = 0; i < 7; i += 1) {
        createdQuestionIds.push(await seedQuestion(levelId, `q${String(i)}`));
      }
    }
    // §2.4: never served — draft, listening, audio, picture pool, label-only.
    const existingPool = await prisma.tag.findUnique({
      where: { slug: 'pm-02' },
    });
    const pool =
      existingPool ??
      (await prisma.tag.create({ data: { slug: 'pm-02', name: 'pm-02' } }));
    createdPoolTagId = existingPool ? null : pool.id;
    const audio = await prisma.media.create({
      data: {
        url: `urn:hsk:test:placement-${suffix}-audio`,
        type: MediaType.audio,
        mimeType: 'audio/mpeg',
      },
    });
    audioMediaId = audio.id;
    for (const levelId of levels) {
      excludedQuestionIds.push(
        await seedQuestion(levelId, 'draft', { status: ContentStatus.draft }),
        await seedQuestion(levelId, 'listening', { skill: Skill.listening }),
        await seedQuestion(levelId, 'audio', { audioId: audio.id }),
        await seedQuestion(levelId, 'labels', { labels: true }),
      );
      const tagged = await seedQuestion(levelId, 'pm02');
      await prisma.questionTag.create({
        data: { questionId: tagged, tagId: pool.id },
      });
      excludedQuestionIds.push(tagged);
    }

    const a = await register('a');
    const b = await register('b');
    tokenA = a.token;
    tokenB = b.token;
    userAId = a.userId;
  });

  afterAll(async () => {
    try {
      const ids = [...createdQuestionIds, ...excludedQuestionIds];
      // Hard delete: specs later in the run read the shared HSK1 level and tag list.
      if (prisma && ids.length > 0) {
        await prisma.questionTag.deleteMany({
          where: { questionId: { in: ids } },
        });
        await prisma.question.deleteMany({ where: { id: { in: ids } } });
      }
      if (prisma && createdPoolTagId !== null) {
        await prisma.tag.delete({ where: { id: createdPoolTagId } });
      }
      if (prisma && audioMediaId !== null) {
        await prisma.media.delete({ where: { id: audioMediaId } });
      }
    } finally {
      await app?.close();
      await appOff?.close();
      delete process.env.PLACEMENT_ENABLED;
    }
  });

  it('[P1] flag off: every route answers 404 PLACEMENT_DISABLED, even without a token', async () => {
    const server = appOff.getHttpServer();
    for (const [method, path] of [
      ['post', '/api/v1/onboarding/placements'],
      ['get', '/api/v1/onboarding/placements/current'],
      ['post', '/api/v1/onboarding/placements/1/answers'],
      ['post', '/api/v1/onboarding/placements/1/abandon'],
    ] as const) {
      for (const auth of [false, true]) {
        const call = request(server)[method](path).send({});
        const response = await (auth
          ? call.set('Authorization', `Bearer ${tokenA}`)
          : call);
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('PLACEMENT_DISABLED');
      }
    }
  });

  it('[P2] requires a JWT when enabled', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/onboarding/placements/current')
      .expect(401);
  });

  it('[P3] fixed pattern Đ,S,Đ,S,… converges at 8 on HSK2, sufficient, never leaking answers', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    expect(start.headers['cache-control']).toBe('no-store');
    expectNoForbiddenKeys(start.body);
    const attemptId = start.body.data.id as number;
    expect(start.body.data).toMatchObject({
      status: 'in_progress',
      answeredCount: 0,
      maxQuestions: 20,
      question: { index: 1 },
    });

    let question = start.body.data.question as QuestionView;
    const statuses: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const response = await answer(
        tokenA,
        attemptId,
        question.key,
        await answerFor(attemptId, question.key, i % 2 === 0),
      ).expect(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expectNoForbiddenKeys(response.body);
      statuses.push(response.body.data.status as string);
      if (response.body.data.nextQuestion) {
        question = response.body.data.nextQuestion as QuestionView;
      }
    }
    expect(statuses).toEqual([
      ...Array<string>(7).fill('in_progress'),
      'completed',
    ]);

    const row = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: { recommendedLevel: { select: { code: true } } },
    });
    expect(row.completedAt).not.toBeNull();
    const snapshot = readSnapshot(row.detailSnapshot);
    expect(snapshot.rungs.available.slice(0, 3).map((r) => r.code)).toEqual([
      'HSK1',
      'HSK2',
      'HSK3',
    ]);
    expect(snapshot.rungs.start).toBe(2);
    expect(row).toMatchObject({
      status: 'completed',
      score: 4,
      recommendedBand: null,
      recommendedLevel: { code: 'HSK2' },
    });
    expect(snapshot.items.map((item) => item.rung)).toEqual([
      2, 3, 2, 3, 2, 3, 2, 3,
    ]);
    expect(snapshot).toMatchObject({
      algorithm: 'placement-v1',
      finishReason: 'converged',
      estimate: { rung: 2, atLeast: false },
      confidence: 'sufficient',
      confidenceReasons: [],
      vocabularyEstimate: null,
      grammarEstimate: null,
    });
    const served = snapshot.items.map((item) => item.questionId);
    expect(new Set(served).size).toBe(served.length);
    for (const id of excludedQuestionIds) expect(served).not.toContain(id);

    // finished: a new answer is refused, current is empty
    await answer(tokenA, attemptId, question.key, { choice: 'x' })
      .expect(409)
      .expect((r) =>
        expect(r.body.error.code).toBe('PLACEMENT_NOT_IN_PROGRESS'),
      );
    const current = await currentOf(tokenA).expect(200);
    expect(current.body.data).toBeNull();
  });

  it('[P4] replays the same start key and keeps one live attempt per learner', async () => {
    const key = randomUUID();
    const first = await startAttempt(tokenA, key).expect(201);
    const replay = await startAttempt(tokenA, key).expect(200);
    const other = await startAttempt(tokenA, randomUUID()).expect(200);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(other.body.data.id).toBe(first.body.data.id);
    expect(other.body.data.question.key).toBe(first.body.data.question.key);
    const current = await currentOf(tokenA).expect(200);
    expect(current.headers['cache-control']).toBe('no-store');
    expect(current.body.data.id).toBe(first.body.data.id);
    expectNoForbiddenKeys(current.body);
    expect(
      await prisma.placementAttempt.count({
        where: { userId: userAId, status: 'in_progress' },
      }),
    ).toBe(1);
    await abandon(tokenA, first.body.data.id as number).expect(200);
  });

  it('[P5] answer replay, reused key, wrong question key and invalid shape', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    const attemptId = start.body.data.id as number;
    const q1 = start.body.data.question as QuestionView;
    const key = randomUUID();
    const body = await answerFor(attemptId, q1.key, true);

    const first = await answer(tokenA, attemptId, q1.key, body, key).expect(
      200,
    );
    const replay = await answer(tokenA, attemptId, q1.key, body, key).expect(
      200,
    );
    expect(first.body.data.replayed).toBe(false);
    expect(replay.body.data).toEqual({ ...first.body.data, replayed: true });

    await answer(tokenA, attemptId, q1.key, { choice: 'zzz' }, key)
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED'));

    const q2 = first.body.data.nextQuestion as QuestionView;
    const mismatch = await answer(tokenA, attemptId, q1.key, body).expect(409);
    expect(mismatch.body.error.code).toBe('PLACEMENT_QUESTION_MISMATCH');
    expect(mismatch.body.error.details.current.question.key).toBe(q2.key);
    expectNoForbiddenKeys(mismatch.body);
    await answer(tokenA, attemptId, 'pq_not_a_key', body)
      .expect(409)
      .expect((r) =>
        expect(r.body.error.code).toBe('PLACEMENT_QUESTION_MISMATCH'),
      );

    const invalid = await answer(tokenA, attemptId, q2.key, {
      choice: 'nope',
    }).expect(400);
    expect(invalid.body.error).toMatchObject({
      code: 'PLACEMENT_ANSWER_INVALID',
      details: { field: 'answer.choice' },
    });
    await answer(
      tokenA,
      attemptId,
      q2.key,
      { choice: 'nope' },
      'not-a-uuid',
    ).expect(400);

    const row = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    expect(
      readSnapshot(row.detailSnapshot).items.filter((i) => i.answeredAt),
    ).toHaveLength(1);
    await abandon(tokenA, attemptId).expect(200);
  });

  it('[P6] owner-only: another learner gets 404 like a missing attempt', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    const attemptId = start.body.data.id as number;
    const q = start.body.data.question as QuestionView;
    for (const response of [
      await answer(tokenB, attemptId, q.key, { choice: 'a' }),
      await abandon(tokenB, attemptId),
      await abandon(tokenB, 2_147_483_647),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('PLACEMENT_NOT_FOUND');
    }
    await abandon(tokenA, attemptId).expect(200);
  });

  it('[P7] abandon is idempotent and frees the slot', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    const attemptId = start.body.data.id as number;
    const once = await abandon(tokenA, attemptId).expect(200);
    expect(once.headers['cache-control']).toBe('no-store');
    expect(once.body.data).toEqual({ id: attemptId, status: 'abandoned' });
    await abandon(tokenA, attemptId).expect(200);
    expect((await currentOf(tokenA).expect(200)).body.data).toBeNull();
    const next = await startAttempt(tokenA, randomUUID()).expect(201);
    expect(next.body.data.id).not.toBe(attemptId);
    await abandon(tokenA, next.body.data.id as number).expect(200);
  });

  it('[P8] after 24 hours the attempt expires: answer 409, current null, a new start replaces it', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    const attemptId = start.body.data.id as number;
    const q = start.body.data.question as QuestionView;
    await prisma.placementAttempt.update({
      where: { id: attemptId },
      data: { startedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    expect((await currentOf(tokenA).expect(200)).body.data).toBeNull();
    await answer(
      tokenA,
      attemptId,
      q.key,
      await answerFor(attemptId, q.key, true),
    )
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('PLACEMENT_EXPIRED'));
    const row = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    expect(row.status).toBe('abandoned');
    expect(readSnapshot(row.detailSnapshot).abandonReason).toBe('expired');

    // lazy abandon at the next start
    const second = await startAttempt(tokenA, randomUUID()).expect(201);
    await prisma.placementAttempt.update({
      where: { id: second.body.data.id as number },
      data: { startedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const third = await startAttempt(tokenA, randomUUID()).expect(201);
    expect(third.body.data.id).not.toBe(second.body.data.id);
    const old = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: second.body.data.id as number },
    });
    expect(old.status).toBe('abandoned');
    await abandon(tokenA, third.body.data.id as number).expect(200);
  });

  it('[P9] two concurrent answers to the same question record exactly one answer', async () => {
    const start = await startAttempt(tokenA, randomUUID()).expect(201);
    const attemptId = start.body.data.id as number;
    const q = start.body.data.question as QuestionView;
    const body = await answerFor(attemptId, q.key, true);

    const responses = await Promise.all([
      answer(tokenA, attemptId, q.key, body),
      answer(tokenA, attemptId, q.key, body),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const conflict = responses.find((r) => r.status === 409);
    expect(conflict?.body.error.code).toBe('PLACEMENT_QUESTION_MISMATCH');

    // same key in parallel: one write, one replay
    const q2 = responses.find((r) => r.status === 200)?.body.data
      .nextQuestion as QuestionView;
    const key = randomUUID();
    const body2 = await answerFor(attemptId, q2.key, false);
    const pair = await Promise.all([
      answer(tokenA, attemptId, q2.key, body2, key),
      answer(tokenA, attemptId, q2.key, body2, key),
    ]);
    expect(pair.map((r) => r.status)).toEqual([200, 200]);
    expect(pair.map((r) => r.body.data.replayed as boolean).sort()).toEqual([
      false,
      true,
    ]);

    const row = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    const answered = readSnapshot(row.detailSnapshot).items.filter(
      (i) => i.answeredAt,
    );
    expect(answered.map((i) => i.key)).toEqual([q.key, q2.key]);
    await abandon(tokenA, attemptId).expect(200);
  });

  it('[P10] validates the body and the path id', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/onboarding/placements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ idempotencyKey: 'nope' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/onboarding/placements/abc/abandon')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(400);
  });

  function startAttempt(token: string, key: string) {
    return request(app.getHttpServer())
      .post('/api/v1/onboarding/placements')
      .set('Authorization', `Bearer ${token}`)
      .send({ idempotencyKey: key });
  }

  function currentOf(token: string) {
    return request(app.getHttpServer())
      .get('/api/v1/onboarding/placements/current')
      .set('Authorization', `Bearer ${token}`);
  }

  function answer(
    token: string,
    attemptId: number,
    questionKey: string,
    body: unknown,
    idempotencyKey: string = randomUUID(),
  ) {
    return request(app.getHttpServer())
      .post(`/api/v1/onboarding/placements/${String(attemptId)}/answers`)
      .set('Authorization', `Bearer ${token}`)
      .send({ questionKey, answer: body, idempotencyKey });
  }

  function abandon(token: string, attemptId: number) {
    return request(app.getHttpServer())
      .post(`/api/v1/onboarding/placements/${String(attemptId)}/abandon`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
  }

  /** A right or wrong answer to the pending question, read from the server snapshot. */
  /**
   * A right or wrong answer for the pending question, whatever its type: the
   * shared e2e bank may hold published questions of other specs at HSK1–3.
   */
  async function answerFor(
    attemptId: number,
    questionKey: string,
    correct: boolean,
  ): Promise<Record<string, unknown>> {
    const row = await prisma.placementAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    const item = readSnapshot(row.detailSnapshot).items.find(
      (i) => i.key === questionKey,
    );
    if (!item) throw new Error('pending question not in snapshot');
    const key = item.correctAnswer as {
      optionId?: string;
      value?: boolean;
      acceptedTexts?: string[];
      tokenIds?: string[];
    };
    switch (item.type) {
      case QuestionType.mcq: {
        if (correct) return { choice: key.optionId };
        const options = (
          item.presented.answers as { options: Array<{ id: string }> }
        ).options;
        const wrong = options.find((o) => o.id !== key.optionId);
        if (!wrong) throw new Error('fixture needs two options');
        return { choice: wrong.id };
      }
      case QuestionType.true_false:
        return { value: correct ? key.value : !key.value };
      case QuestionType.fill_blank:
        return {
          text: correct ? key.acceptedTexts?.[0] : `__sai_${suffix}__`,
        };
      case QuestionType.arrange_sentence: {
        const order = [...(key.tokenIds ?? [])];
        if (!correct && order.length < 2) {
          throw new Error('arrange fixture needs two tokens');
        }
        return { order: correct ? order : order.reverse() };
      }
      default:
        throw new Error(`unexpected placement type ${item.type}`);
    }
  }

  function readSnapshot(value: Prisma.JsonValue | null) {
    if (!isPlacementSnapshot(value)) throw new Error('no placement snapshot');
    return value;
  }

  async function upsertLevel(
    code: string,
    orderIndex: number,
  ): Promise<number> {
    const level = await prisma.level.upsert({
      where: { code },
      // Other specs share these level rows; the ladder needs them usable (§2.1).
      update: {
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        deletedAt: null,
      },
      create: {
        code,
        name: code,
        orderIndex,
        minBand: orderIndex,
        maxBand: orderIndex,
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    return level.id;
  }

  async function seedQuestion(
    levelId: number,
    label: string,
    options: {
      status?: ContentStatus;
      skill?: Skill;
      audioId?: number;
      labels?: boolean;
    } = {},
  ): Promise<number> {
    const texts = options.labels ? ['A', 'B', 'C'] : ['一', '二', '三'];
    const question = await prisma.question.create({
      data: {
        content: `placement ${suffix} ${label}`,
        type: QuestionType.mcq,
        skill: options.skill ?? Skill.reading,
        levelId,
        answers: {
          options: texts.map((text, index) => ({
            id: `o${String(index)}`,
            text,
          })),
        },
        correctAnswer: { optionId: 'o1' },
        explanation: 'e',
        audioId: options.audioId ?? null,
        status: options.status ?? ContentStatus.published,
        publishedAt: new Date(),
        version: 1,
      },
      select: { id: true },
    });
    return question.id;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `placement-${label}-${suffix}@example.com`,
        password,
        name: label,
      })
      .expect(201);
    return {
      token: response.body.data.accessToken as string,
      userId: response.body.data.user.id as number,
    };
  }
});
