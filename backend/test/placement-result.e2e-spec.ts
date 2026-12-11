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
  type CourseKind,
} from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { OBJECT_STORAGE } from '../src/infrastructure/storage/object-storage.port';
import type { ObjectStoragePort } from '../src/infrastructure/storage/object-storage.port';
import type {
  PlacementItem,
  PlacementSnapshot,
} from '../src/modules/placement/placement-snapshot';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M2.3a Pha B: result, review (Q378), apply (Q379) and the placement media
 * grant (docs/product/placement-spec.md §4.4, §4.5, §4.8). Attempts are
 * written straight into the DB with a `placement-v1` snapshot, so these routes
 * do not depend on which bank questions other suites leave on shared levels;
 * the answer chain itself is covered by placement.e2e-spec.ts.
 */

/** R1: none of these leave the server before an attempt is `completed`. */
const ANSWER_KEYS = [
  'correctAnswer',
  'explanation',
  'acceptedTexts',
  'optionId',
  'isCorrect',
  'learnerAnswer',
  'items',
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

type User = { token: string; userId: number };

describe('Placement result, review, apply (M2.3a Pha B) E2E', () => {
  let app: INestApplication;
  let appOff: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const userIds: number[] = [];
  const mediaIds: number[] = [];
  const questionIds: number[] = [];
  const lessonIds: number[] = [];
  const courseIds: Partial<Record<CourseKind, number>> = {};
  let hsk4Id: number;
  let lessonId: number;
  let liveQuestionId: number;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    appOff = await createApp(false);
    app = await createApp(true);
    prisma = app.get(PrismaService);

    hsk4Id = await usableLevel('HSK4', 4);
    const lesson = await prisma.lesson.create({
      data: {
        levelId: hsk4Id,
        title: `Placement apply ${suffix}`,
        orderIndex: 900_000 + Math.floor(Math.random() * 90_000),
        slug: `placement-apply-${suffix}`,
        status: ContentStatus.published,
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    lessonId = lesson.id;
    lessonIds.push(lesson.id);
    await prisma.topic.create({
      data: {
        lessonId,
        title: 'Ready',
        content: [{ type: 'text', value: 'Ready for a placement plan.' }],
        orderIndex: 1,
        status: ContentStatus.published,
      },
    });
    liveQuestionId = (
      await prisma.question.create({
        data: {
          content: `LIVE ${suffix}`,
          type: QuestionType.mcq,
          skill: Skill.reading,
          levelId: hsk4Id,
          answers: { options: [{ id: 'x', text: 'live' }] },
          correctAnswer: { optionId: 'x' },
          explanation: 'live explanation',
          status: ContentStatus.published,
          publishedAt: new Date(),
          version: 2,
        },
        select: { id: true },
      })
    ).id;
    questionIds.push(liveQuestionId);
  });

  afterAll(async () => {
    try {
      if (prisma) {
        // Hard delete: later suites read the shared HSK4 level and the bank.
        await prisma.placementAttempt.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.learningPlan.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.userGoal.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.courseEnrollment.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.course.deleteMany({
          where: { id: { in: Object.values(courseIds) } },
        });
        await prisma.questionTag.deleteMany({
          where: { questionId: { in: questionIds } },
        });
        await prisma.question.deleteMany({
          where: { id: { in: questionIds } },
        });
        await prisma.topic.deleteMany({
          where: { lessonId: { in: lessonIds } },
        });
        await prisma.lesson.deleteMany({ where: { id: { in: lessonIds } } });
        await prisma.media.deleteMany({ where: { id: { in: mediaIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await app?.close();
      await appOff?.close();
      delete process.env.PLACEMENT_ENABLED;
    }
  });

  it('[R1] flag off: the Pha B routes answer 404 PLACEMENT_DISABLED', async () => {
    const server = appOff.getHttpServer();
    for (const [method, path] of [
      ['get', '/api/v1/onboarding/placements/latest-result'],
      ['get', '/api/v1/onboarding/placements/1/result'],
      ['get', '/api/v1/onboarding/placements/1/review'],
      ['post', '/api/v1/onboarding/placements/1/apply'],
    ] as const) {
      const response = await request(server)[method](path).send({});
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('PLACEMENT_DISABLED');
    }
  });

  it('[R2] result: completed only, skills asked, provisional reasons, owner-only', async () => {
    const a = await register('r2a');
    const b = await register('r2b');
    const image = await imageMedia('r2');
    const older = await completedAttempt(a.userId, image, 3_600_000);
    const latest = await completedAttempt(a.userId, image, 0);
    const running = await inProgressAttempt(a.userId, image, image);

    const result = await get(a, `/${String(latest)}/result`).expect(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body.data).toEqual({
      id: latest,
      status: 'completed',
      completedAt: expect.any(String),
      durationSeconds: 760,
      recommendedLevel: { id: hsk4Id, code: 'HSK4', name: expect.any(String) },
      recommendedBand: null,
      atLeast: false,
      confidence: 'provisional',
      confidenceReasons: ['too_few_questions', 'bank_exhausted'],
      finishReason: 'bank_exhausted',
      answeredCount: 2,
      correctCount: 1,
      // Q372: only the skill that was asked; no listening or vocabulary axis.
      skills: [{ skill: 'reading', answered: 2, correct: 1 }],
      applied: { appliedAt: null, learningPlanId: null },
      currentGoal: null,
    });
    expect(collectKeys(result.body)).not.toContain('correctAnswer');

    const latestResult = await get(a, '/latest-result').expect(200);
    expect(latestResult.body.data.id).toBe(latest);
    expect(older).toBeLessThan(latest);
    expect((await get(b, '/latest-result').expect(200)).body.data).toBeNull();

    const notDone = await get(a, `/${String(running)}/result`).expect(409);
    expect(notDone.body.error.code).toBe('PLACEMENT_NOT_COMPLETED');
    const foreign = await get(b, `/${String(latest)}/result`).expect(404);
    expect(foreign.body.error.code).toBe('PLACEMENT_NOT_FOUND');
  });

  it('[R3] review (Q378): frozen question text and answers, completed only, owner-only', async () => {
    const a = await register('r3a');
    const b = await register('r3b');
    const image = await imageMedia('r3');
    const done = await completedAttempt(a.userId, image, 0);
    const running = await inProgressAttempt(a.userId, image, image);
    const dropped = await inProgressAttempt(a.userId, image, image, true);

    const review = await get(a, `/${String(done)}/review`).expect(200);
    expect(review.headers['cache-control']).toBe('no-store');
    expect(review.body.data).toEqual({
      id: done,
      items: [
        {
          index: 1,
          type: 'mcq',
          skill: 'reading',
          content: `FROZEN 1 ${suffix}`,
          answers: {
            options: [
              { id: 'o0', text: '一' },
              { id: 'o1', text: '二' },
            ],
          },
          image: null,
          learnerAnswer: { choice: 'o1' },
          correctAnswer: { optionId: 'o1' },
          isCorrect: true,
          explanation: 'Giải thích 1',
        },
        {
          index: 2,
          type: 'mcq',
          skill: 'reading',
          content: `FROZEN 2 ${suffix}`,
          answers: {
            options: [
              { id: 'o0', text: '一' },
              { id: 'o1', text: '二' },
            ],
          },
          image: { mediaId: image, kind: 'image' },
          learnerAnswer: { choice: 'o0' },
          correctAnswer: { optionId: 'o1' },
          isCorrect: false,
          explanation: null,
        },
      ],
    });
    // The bank question was edited after the attempt; the review keeps the old text.
    expect(JSON.stringify(review.body)).not.toContain('LIVE');

    for (const id of [running, dropped]) {
      const blocked = await get(a, `/${String(id)}/review`).expect(409);
      expect(blocked.body.error.code).toBe('PLACEMENT_NOT_COMPLETED');
      for (const key of ANSWER_KEYS) {
        expect(collectKeys(blocked.body)).not.toContain(key);
      }
    }
    const foreign = await get(b, `/${String(done)}/review`).expect(404);
    expect(foreign.body.error.code).toBe('PLACEMENT_NOT_FOUND');
    expect(collectKeys(foreign.body)).not.toContain('correctAnswer');
  });

  it('[R4] apply (Q379, Q381): goal and plan in one step, guards, replay', async () => {
    const a = await register('r4a');
    const b = await register('r4b');
    const image = await imageMedia('r4');
    const done = await completedAttempt(a.userId, image, 0);
    const running = await inProgressAttempt(a.userId, image, image);

    const required = await apply(a, done, randomUUID(), null).expect(409);
    expect(required.body.error.code).toBe('PLACEMENT_GOAL_REQUIRED');

    const hsk1Id = await usableLevel('HSK1', 1);
    const oldGoal = await setGoal(a, hsk1Id);
    const changed = await apply(a, done, randomUUID(), oldGoal + 1).expect(409);
    expect(changed.body.error.code).toBe('PLACEMENT_GOAL_CHANGED');
    const notDone = await apply(a, running, randomUUID(), oldGoal).expect(409);
    expect(notDone.body.error.code).toBe('PLACEMENT_NOT_COMPLETED');
    const foreign = await apply(b, done, randomUUID(), null).expect(404);
    expect(foreign.body.error.code).toBe('PLACEMENT_NOT_FOUND');

    const key = randomUUID();
    const applied = await apply(a, done, key, oldGoal).expect(201);
    expect(applied.headers['cache-control']).toBe('no-store');
    const { goal, learningPlan } = applied.body.data as {
      goal: {
        id: number;
        targetLevelId: number;
        dailyMinutes: number;
        reminderEnabled: boolean;
        reminderTime: string | null;
        learningPurpose: string | null;
        startDate: string;
        isActive: boolean;
      };
      learningPlan: {
        id: number;
        generatedFromPlacementId: number;
        status: string;
        items: Array<{ lesson: { id: number } }>;
      };
    };
    expect(applied.body.data.placementId).toBe(done);
    expect(goal).toMatchObject({
      targetLevelId: hsk4Id,
      dailyMinutes: 25,
      reminderEnabled: true,
      reminderTime: '07:30',
      learningPurpose: 'hsk_exam',
      startDate: new Date().toISOString().slice(0, 10),
      isActive: true,
    });
    expect(goal.id).not.toBe(oldGoal);
    expect(learningPlan).toMatchObject({
      generatedFromPlacementId: done,
      status: 'active',
    });
    expect(learningPlan.items.map((item) => item.lesson.id)).toContain(
      lessonId,
    );
    const rows = await prisma.learningPlan.findMany({
      where: { userId: a.userId },
      select: { id: true, status: true },
      orderBy: { id: 'asc' },
    });
    expect(rows.map((row) => row.status)).toEqual(['cancelled', 'active']);
    expect(
      await prisma.userGoal.findUniqueOrThrow({ where: { id: oldGoal } }),
    ).toMatchObject({ isActive: false });

    const replay = await apply(a, done, key, oldGoal).expect(201);
    expect(replay.body.data.goal.id).toBe(goal.id);
    expect(replay.body.data.learningPlan.id).toBe(learningPlan.id);
    const reused = await apply(a, done, key, goal.id).expect(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    const again = await apply(a, done, randomUUID(), goal.id).expect(409);
    expect(again.body.error.code).toBe('PLACEMENT_ALREADY_APPLIED');

    const result = await get(a, `/${String(done)}/result`).expect(200);
    expect(result.body.data.applied).toEqual({
      appliedAt: expect.any(String),
      learningPlanId: learningPlan.id,
    });
    expect(result.body.data.currentGoal).toEqual({
      id: goal.id,
      targetLevelId: hsk4Id,
      targetBand: 4,
    });
  });

  it('[R5] two concurrent applies of one attempt: exactly one succeeds', async () => {
    const a = await register('r5a');
    const image = await imageMedia('r5');
    const done = await completedAttempt(a.userId, image, 0);
    const goalId = await setGoal(a, await usableLevel('HSK1', 1));

    const responses = await Promise.all([
      apply(a, done, randomUUID(), goalId),
      apply(a, done, randomUUID(), goalId),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const loser = responses.find((r) => r.status === 409);
    expect(loser?.body.error.code).toBe('PLACEMENT_ALREADY_APPLIED');
    expect(
      await prisma.learningPlan.count({
        where: { userId: a.userId, generatedFromPlacementId: done },
      }),
    ).toBe(1);
    expect(
      await prisma.userGoal.count({
        where: { userId: a.userId, isActive: true },
      }),
    ).toBe(1);
  });

  it('[R6] media grant: the pending image and review images of the owner only', async () => {
    const a = await register('r6a');
    const b = await register('r6b');
    const reviewed = await imageMedia('r6-review');
    const answered = await imageMedia('r6-answered');
    const pending = await imageMedia('r6-pending');
    await completedAttempt(a.userId, reviewed, 0);
    await inProgressAttempt(a.userId, answered, pending);

    for (const mediaId of [reviewed, pending]) {
      const granted = await access(a, mediaId).expect(200);
      expect(granted.body.data.url).toContain(`/media/${String(mediaId)}/`);
      await access(b, mediaId).expect(403);
    }
    // Already answered in a running attempt: not part of what A may see now.
    await access(a, answered).expect(403);
    // Flag off: the placement link grants nothing.
    await request(appOff.getHttpServer())
      .get(`/api/v1/media/${String(pending)}/access`)
      .set('Authorization', `Bearer ${a.token}`)
      .expect(403);
  });

  it('[R7] /onboarding/status: placementAvailable needs the flag, a bank, and no published textbook course (Q374, ADR-009); placementEnabled ignores the course', async () => {
    const a = await register('r7a');
    const hsk1Id = await usableLevel('HSK1', 1);
    for (let i = 0; i < 6; i += 1) {
      questionIds.push(await bankQuestion(hsk1Id, `r7-${String(i)}`));
    }
    await expect(status(app, a)).resolves.toMatchObject({
      placementAvailable: true,
      placementEnabled: true,
    });
    await expect(status(appOff, a)).resolves.toMatchObject({
      placementAvailable: false,
      placementEnabled: false,
    });

    await prisma.courseEnrollment.create({
      data: {
        userId: a.userId,
        courseId: await suiteCourse('textbook'),
        isCurrent: true,
      },
    });
    await expect(status(app, a)).resolves.toMatchObject({
      placementAvailable: false,
      placementEnabled: true,
    });

    // ADR-009: an unpublished course is nobody's current course, as in apply.
    const textbook = await suiteCourse('textbook');
    const published = { status: ContentStatus.published, deletedAt: null };
    const setCourse = (data: Prisma.CourseUpdateInput) =>
      prisma.course.update({ where: { id: textbook }, data });
    try {
      for (const gone of [
        { status: ContentStatus.draft },
        { status: ContentStatus.archived },
        { deletedAt: new Date() },
      ]) {
        await setCourse({ ...published, ...gone });
        expect({ gone, ...(await status(app, a)) }).toMatchObject({
          gone,
          placementAvailable: true,
          placementEnabled: true,
        });
      }
    } finally {
      await setCourse(published);
    }

    // No usable first rung: both are off. Suites run in band; restored below.
    await prisma.level.update({
      where: { id: hsk1Id },
      data: { status: ContentStatus.draft },
    });
    try {
      await expect(status(app, a)).resolves.toMatchObject({
        placementAvailable: false,
        placementEnabled: false,
      });
    } finally {
      await prisma.level.update({
        where: { id: hsk1Id },
        data: { status: ContentStatus.published },
      });
    }
  });

  it('[R8] apply on a current textbook course → 409 PLACEMENT_NOT_APPLICABLE and nothing changes; a replay still answers (Q384)', async () => {
    const a = await register('r8a');
    const done = await completedAttempt(a.userId, await imageMedia('r8'), 0);
    // As a course switch does: the other enrollment stays, no longer current.
    const follow = async (kind: CourseKind) => {
      const courseId = await suiteCourse(kind);
      await prisma.courseEnrollment.updateMany({
        where: { userId: a.userId },
        data: { isCurrent: false },
      });
      await prisma.courseEnrollment.upsert({
        where: { userId_courseId: { userId: a.userId, courseId } },
        create: { userId: a.userId, courseId, isCurrent: true },
        update: { isCurrent: true },
      });
    };
    await follow('textbook');

    // Not "set a goal first": a textbook learner has no goal step to go to.
    const noGoal = await apply(a, done, randomUUID(), null).expect(409);
    expect(noGoal.body.error.code).toBe('PLACEMENT_NOT_APPLICABLE');

    const goalId = await setGoal(a, await usableLevel('HSK1', 1));
    const state = async () => ({
      goals: await prisma.userGoal.findMany({
        where: { userId: a.userId },
        select: { id: true, isActive: true, targetLevelId: true },
        orderBy: { id: 'asc' },
      }),
      plans: await prisma.learningPlan.findMany({
        where: { userId: a.userId },
        select: { id: true, status: true, generatedFromPlacementId: true },
        orderBy: { id: 'asc' },
      }),
    });
    const before = await state();
    const refused = await apply(a, done, randomUUID(), goalId).expect(409);
    expect(refused.body.error.code).toBe('PLACEMENT_NOT_APPLICABLE');
    expect(await state()).toEqual(before);
    const untouched = await get(a, `/${String(done)}/result`).expect(200);
    expect(untouched.body.data.applied).toEqual({
      appliedAt: null,
      learningPlanId: null,
    });

    // On a topic course the same attempt applies.
    await follow('topic');
    const key = randomUUID();
    const applied = await apply(a, done, key, goalId).expect(201);

    // Back on the textbook: the replay of that success is not refused.
    await follow('textbook');
    const after = await state();
    const replay = await apply(a, done, key, goalId).expect(201);
    expect(replay.body.data.goal.id).toBe(applied.body.data.goal.id);
    expect(replay.body.data.learningPlan.id).toBe(
      applied.body.data.learningPlan.id,
    );
    const again = await apply(a, done, randomUUID(), goalId).expect(409);
    expect(again.body.error.code).toBe('PLACEMENT_ALREADY_APPLIED');
    expect(await state()).toEqual(after);
  });

  it("[R9] apply: an archived textbook course is nobody's current course (ADR-009), so it does not refuse", async () => {
    const a = await register('r9a');
    const done = await completedAttempt(a.userId, await imageMedia('r9'), 0);
    const textbook = await suiteCourse('textbook');
    await prisma.courseEnrollment.create({
      data: { userId: a.userId, courseId: textbook, isCurrent: true },
    });
    const goalId = await setGoal(a, await usableLevel('HSK1', 1));
    const publish = (status: ContentStatus) =>
      prisma.course.update({ where: { id: textbook }, data: { status } });

    await publish(ContentStatus.archived);
    try {
      await apply(a, done, randomUUID(), goalId).expect(201);
    } finally {
      await publish(ContentStatus.published);
    }
  });

  // --- helpers -------------------------------------------------------------

  /**
   * One published course of each kind for the suite; removed in `afterAll`.
   * The topic one is HSK3_TOPIC, kept: one live topic course (GĐ5-CLOSE F5).
   */
  async function suiteCourse(kind: CourseKind): Promise<number> {
    if (kind === 'topic') {
      const topic = await prisma.course.upsert({
        where: { code: 'HSK3_TOPIC' },
        update: {},
        create: {
          code: 'HSK3_TOPIC',
          kind,
          curriculumVersion: 'HSK_3_0',
          title: 'Chủ đề HSK 3.0',
          orderIndex: 900_000 + Math.floor(Math.random() * 90_000),
          status: ContentStatus.published,
          publishedAt: new Date(),
        },
        select: { id: true },
      });
      return topic.id;
    }
    const known = courseIds[kind];
    if (known !== undefined) return known;
    const course = await prisma.course.create({
      data: {
        code: `PLB_${kind.toUpperCase()}_${suffix}`.slice(0, 40),
        kind,
        curriculumVersion: kind === 'textbook' ? 'HSK_2_0' : 'HSK_3_0',
        title: 'Khoá thử placement',
        orderIndex: 900_000 + Math.floor(Math.random() * 90_000),
        status: ContentStatus.published,
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    courseIds[kind] = course.id;
    return course.id;
  }

  function get(user: User, path: string) {
    return request(app.getHttpServer())
      .get(`/api/v1/onboarding/placements${path}`)
      .set('Authorization', `Bearer ${user.token}`);
  }

  function apply(
    user: User,
    attemptId: number,
    idempotencyKey: string,
    expectedGoalId: number | null,
  ) {
    return request(app.getHttpServer())
      .post(`/api/v1/onboarding/placements/${String(attemptId)}/apply`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ idempotencyKey, expectedGoalId });
  }

  function access(user: User, mediaId: number) {
    return request(app.getHttpServer())
      .get(`/api/v1/media/${String(mediaId)}/access`)
      .set('Authorization', `Bearer ${user.token}`);
  }

  async function status(target: INestApplication, user: User) {
    const response = await request(target.getHttpServer())
      .get('/api/v1/onboarding/status')
      .set('Authorization', `Bearer ${user.token}`)
      .expect(200);
    return response.body.data as {
      placementAvailable: boolean;
      placementEnabled: boolean;
    };
  }

  async function setGoal(user: User, levelId: number): Promise<number> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/onboarding/goals')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        targetLevelId: levelId,
        dailyMinutes: 25,
        learningPurpose: 'hsk_exam',
        reminderEnabled: true,
        reminderTime: '07:30',
        startDate: '2026-01-05',
      })
      .expect(201);
    const goalId = response.body.data.id as number;
    // An older plan of the old goal, to prove apply cancels it.
    const plan = await prisma.learningPlan.create({
      data: {
        userId: user.userId,
        targetLevelId: levelId,
        targetBand: 1,
        status: 'active',
        startDate: new Date('2026-01-05T00:00:00.000Z'),
      },
      select: { id: true },
    });
    expect(plan.id).toBeGreaterThan(0);
    return goalId;
  }

  async function usableLevel(code: string, band: number): Promise<number> {
    const level = await prisma.level.upsert({
      where: { code },
      // Other suites share these rows; force the state this suite needs.
      update: {
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        deletedAt: null,
      },
      create: {
        code,
        name: code,
        orderIndex: band,
        minBand: band,
        maxBand: band,
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    return level.id;
  }

  async function bankQuestion(levelId: number, label: string) {
    const question = await prisma.question.create({
      data: {
        content: `placement-b ${suffix} ${label}`,
        type: QuestionType.mcq,
        skill: Skill.reading,
        levelId,
        answers: {
          options: [
            { id: 'o0', text: '一' },
            { id: 'o1', text: '二' },
          ],
        },
        correctAnswer: { optionId: 'o1' },
        status: ContentStatus.published,
        publishedAt: new Date(),
        version: 1,
      },
      select: { id: true },
    });
    return question.id;
  }

  async function imageMedia(label: string): Promise<number> {
    const storage = app.get<ObjectStoragePort>(OBJECT_STORAGE);
    const media = await prisma.media.create({
      data: {
        url: `urn:hsk:test:placement-b-${label}-${suffix}`,
        type: MediaType.image,
        mimeType: 'image/png',
        size: 68,
        storageProvider: storage.provider,
        storageKey: `media/placement-b/${label}-${suffix}.png`,
        checksum: 'a'.repeat(64),
        processingStatus: 'ready',
      },
      select: { id: true },
    });
    mediaIds.push(media.id);
    return media.id;
  }

  function item(
    index: number,
    options: {
      answered: boolean;
      correct?: boolean;
      imageId?: number | null;
      explanation?: string | null;
    },
  ): PlacementItem {
    const at = new Date().toISOString();
    return {
      index,
      key: `pq_${suffix}_${String(index)}_${randomUUID()}`,
      rung: 4,
      levelId: hsk4Id,
      questionId: liveQuestionId,
      questionVersion: 1,
      contentHash: null,
      skill: Skill.reading,
      type: QuestionType.mcq,
      tags: [],
      presented: {
        content: `FROZEN ${String(index)} ${suffix}`,
        answers: {
          options: [
            { id: 'o0', text: '一' },
            { id: 'o1', text: '二' },
          ],
        },
        image:
          options.imageId === undefined || options.imageId === null
            ? null
            : { mediaId: options.imageId, kind: MediaType.image },
      },
      correctAnswer: { optionId: 'o1' },
      explanation:
        options.explanation === undefined ? null : options.explanation,
      servedAt: at,
      answer: options.answered
        ? { choice: options.correct ? 'o1' : 'o0' }
        : null,
      answeredAt: options.answered ? at : null,
      isCorrect: options.answered ? options.correct === true : null,
      idempotencyKey: options.answered ? randomUUID() : null,
      answerHash: options.answered ? 'h' : null,
    };
  }

  function snapshot(items: PlacementItem[], done: boolean): PlacementSnapshot {
    return {
      algorithm: 'placement-v1',
      seed: 'seed',
      flag: { minQuestions: 8, maxQuestions: 20 },
      rungs: {
        min: 1,
        max: 4,
        start: 2,
        available: [{ rung: 4, levelId: hsk4Id, code: 'HSK4' }],
      },
      goalAtStart: null,
      items,
      reversals: [],
      finishReason: done ? 'bank_exhausted' : null,
      estimate: done ? { rung: 4, atLeast: false } : null,
      confidence: done ? 'provisional' : null,
      confidenceReasons: done ? ['too_few_questions', 'bank_exhausted'] : [],
      skills: { reading: { answered: 2, correct: 1 } },
      vocabularyEstimate: null,
      grammarEstimate: null,
      abandonReason: null,
    };
  }

  async function completedAttempt(
    userId: number,
    imageId: number,
    agoMs: number,
  ): Promise<number> {
    const completedAt = new Date(Date.now() - agoMs);
    const row = await prisma.placementAttempt.create({
      data: {
        userId,
        status: 'completed',
        startedAt: new Date(completedAt.getTime() - 760_000),
        completedAt,
        score: 1,
        recommendedLevelId: hsk4Id,
        detailSnapshot: json(
          snapshot(
            [
              item(1, {
                answered: true,
                correct: true,
                explanation: 'Giải thích 1',
              }),
              item(2, { answered: true, correct: false, imageId }),
            ],
            true,
          ),
        ),
      },
      select: { id: true },
    });
    return row.id;
  }

  async function inProgressAttempt(
    userId: number,
    answeredImageId: number,
    pendingImageId: number,
    thenAbandon = false,
  ): Promise<number> {
    const row = await prisma.placementAttempt.create({
      data: {
        userId,
        // One live attempt per user (partial unique): write abandoned directly.
        status: thenAbandon ? 'abandoned' : 'in_progress',
        startedAt: new Date(),
        detailSnapshot: json(
          snapshot(
            [
              item(1, {
                answered: true,
                correct: true,
                imageId: answeredImageId,
              }),
              item(2, { answered: false, imageId: pendingImageId }),
            ],
            false,
          ),
        ),
      },
      select: { id: true },
    });
    return row.id;
  }

  function json(value: PlacementSnapshot): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  async function register(label: string): Promise<User> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `placement-b-${label}-${suffix}@example.com`,
        password,
        name: label,
      })
      .expect(201);
    const user = {
      token: response.body.data.accessToken as string,
      userId: response.body.data.user.id as number,
    };
    userIds.push(user.userId);
    return user;
  }
});
