/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

type MistakeItem = {
  source: string;
  id: number;
  type: string;
  skill: string | null;
  preview: string;
  wrongCount: number;
  lastWrongAt: string;
  fixed: boolean;
  levelCode: string | null;
  lesson: { id: number; title: string; orderIndex: number } | null;
  test: unknown;
  ai: { attemptId: number; questionKey: string | null };
};

type ListBody = {
  success: true;
  data: MistakeItem[];
  meta: {
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
};

type SummaryBody = {
  success: true;
  data: {
    total: number;
    lessons: Array<{
      id: number;
      title: string;
      orderIndex: number;
      count: number;
    }>;
    levels: Array<{ levelCode: string; count: number }>;
  };
};

/**
 * M3.6 Pha 1a (R8, Q453, Q454): the learner's own wrong lesson exercises,
 * read from the immutable attempt history. Fixtures are lessons, courses and
 * exercises of this suite only; the shared HSK7_9 Level is upserted published
 * like lesson-activity.e2e-spec.ts does.
 */
describe('Learning mistakes (M3.6) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const base = 900_000 + Math.floor(Math.random() * 90_000);

  // Strings that live only in answer keys; no response may ever contain them.
  const SECRET = {
    mcqOption: `secret-mcq-${suffix}`,
    mcqText: `SECRET_MCQ_TEXT_${suffix}`,
    listenOption: `secret-listen-${suffix}`,
    listenText: `SECRET_LISTEN_TEXT_${suffix}`,
    fill: `SECRET_FILL_${suffix}`,
    arrangeToken: `secret-token-${suffix}`,
    matchRight: `SECRET_MATCH_RIGHT_${suffix}`,
  };

  let levelId: number;
  let levelLesson: number;
  let unitLevelLesson: number;
  let noLevelLesson: number;
  let archivedLesson: number;
  const ex: Record<string, number> = {};

  let alice: { token: string; userId: number };
  let bob: { token: string; userId: number };

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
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
    await app.init();
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);

    levelId = (
      await prisma.level.upsert({
        where: { code: 'HSK7_9' },
        update: {
          status: 'published',
          publishedAt: new Date(),
          deletedAt: null,
        },
        create: {
          code: 'HSK7_9',
          name: 'HSK 7-9',
          orderIndex: 7,
          minBand: 7,
          maxBand: 9,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;

    const course = await prisma.course.create({
      data: {
        code: `M36_${suffix}`.replace(/-/g, '_'),
        kind: 'textbook',
        curriculumVersion: 'HSK_2_0',
        title: `M3.6 course ${suffix}`,
        orderIndex: base,
        status: 'published',
      },
      select: { id: true },
    });
    // ADR-009 C4: only units of the topic course have a Level, and a lesson's
    // Level is its unit's. HSK3_TOPIC is upserted back to published like the
    // GĐ5 suites (learning-home-course.e2e-spec.ts) and left in place.
    await prisma.course.upsert({
      where: { code: 'HSK3_TOPIC' },
      update: { status: 'published', publishedAt: new Date(), deletedAt: null },
      create: {
        code: 'HSK3_TOPIC',
        kind: 'topic',
        curriculumVersion: 'HSK_3_0',
        title: 'Chủ đề HSK 3.0',
        orderIndex: 1,
        status: 'published',
        publishedAt: new Date(),
      },
    });
    const unitWithoutLevel = await createUnit(course.id, 2);

    // No unit: the C4 trigger puts it in the HSK7_9 unit of HSK3_TOPIC.
    levelLesson = await createLesson({ levelId, slug: 'level', order: base });
    const topicUnit = (
      await prisma.lesson.findUniqueOrThrow({
        where: { id: levelLesson },
        select: { courseUnitId: true },
      })
    ).courseUnitId;
    unitLevelLesson = await createLesson({
      courseUnitId: topicUnit,
      levelId,
      slug: 'unit-level',
      order: base + 2,
    });
    noLevelLesson = await createLesson({
      courseUnitId: unitWithoutLevel,
      slug: 'no-level',
      order: 2,
    });
    archivedLesson = await createLesson({
      levelId,
      slug: 'archived',
      order: base + 1,
    });

    const media = await prisma.media.create({
      data: {
        url: `https://cdn.example.test/m36-${suffix}.mp3`,
        type: 'audio',
        mimeType: 'audio/mpeg',
        duration: 3,
        processingStatus: 'ready',
        storageProvider: 's3',
        storageKey: `private/m36-${suffix}.mp3`,
        checksum: `m36-${suffix}`,
        metadata: { privateOrigin: true },
      },
      select: { id: true },
    });

    const choice = (optionId: string, text: string) => ({
      content: {
        options: [
          { id: optionId, text },
          { id: 'other', text: '其他' },
        ],
      },
      answer: { optionId },
    });

    ex.mcq = await createExercise(levelLesson, 'mcq', 'Prompt mcq', {
      ...choice(SECRET.mcqOption, SECRET.mcqText),
      orderIndex: 1,
    });
    ex.fill = await createExercise(levelLesson, 'fill_blank', 'Prompt fill', {
      content: {},
      answer: { acceptedTexts: [SECRET.fill] },
      orderIndex: 2,
    });
    ex.arrange = await createExercise(
      levelLesson,
      'arrange_sentence',
      'Prompt arrange',
      {
        content: {
          tokens: [
            { id: SECRET.arrangeToken, text: '我' },
            { id: 'second', text: '学习' },
          ],
        },
        answer: { tokenIds: [SECRET.arrangeToken, 'second'] },
        orderIndex: 3,
      },
    );
    ex.matching = await createExercise(
      levelLesson,
      'matching',
      'Prompt matching',
      {
        content: {
          pairs: [
            { id: 'p1', left: '家', right: SECRET.matchRight },
            { id: 'p2', left: '爸爸', right: 'bố' },
            { id: 'p3', left: '妈妈', right: 'mẹ' },
          ],
        },
        answer: {},
        orderIndex: 4,
      },
    );
    ex.listening = await createExercise(
      levelLesson,
      'listening_choice',
      'Prompt listening',
      {
        ...choice(SECRET.listenOption, SECRET.listenText),
        mediaId: media.id,
        orderIndex: 5,
      },
    );
    ex.onlyCorrect = await createExercise(levelLesson, 'mcq', 'Prompt ok', {
      ...choice('a', 'A'),
      orderIndex: 6,
    });
    ex.draft = await createExercise(levelLesson, 'mcq', 'Prompt draft', {
      ...choice('a', 'A'),
      orderIndex: 7,
      status: 'draft',
    });
    ex.deleted = await createExercise(levelLesson, 'mcq', 'Prompt deleted', {
      ...choice('a', 'A'),
      orderIndex: 8,
      status: 'archived',
      deletedAt: new Date(),
    });
    ex.bobOnly = await createExercise(levelLesson, 'mcq', 'Prompt bob', {
      ...choice('a', 'A'),
      orderIndex: 9,
    });
    ex.unitLevel = await createExercise(unitLevelLesson, 'mcq', 'Prompt unit', {
      ...choice('a', 'A'),
      orderIndex: 1,
    });
    ex.noLevel = await createExercise(noLevelLesson, 'mcq', 'Prompt nolevel', {
      ...choice('a', 'A'),
      orderIndex: 1,
    });
    ex.inArchived = await createExercise(
      archivedLesson,
      'mcq',
      'Prompt archived',
      { ...choice('a', 'A'), orderIndex: 1 },
    );

    alice = await register('alice');
    bob = await register('bob');

    // Alice, oldest first. Day numbers fix lastWrongAt so the order is known.
    await attempt(alice, ex.mcq, 1, false, 1);
    await attempt(alice, ex.mcq, 2, false, 9); // open, 2 wrong, last day 9
    await attempt(alice, ex.fill, 1, false, 2);
    await attempt(alice, ex.fill, 2, true, 3); // fixed
    await attempt(alice, ex.arrange, 1, true, 2);
    await attempt(alice, ex.arrange, 2, false, 8); // open again
    await attempt(alice, ex.matching, 1, false, 7);
    await attempt(alice, ex.listening, 1, false, 6);
    await attempt(alice, ex.onlyCorrect, 1, true, 5);
    await attempt(alice, ex.draft, 1, false, 5);
    await attempt(alice, ex.deleted, 1, false, 5);
    await attempt(alice, ex.unitLevel, 1, false, 5);
    await attempt(alice, ex.noLevel, 1, false, 4);
    await attempt(alice, ex.inArchived, 1, false, 4);
    // Bob: more wrong answers on Alice's exercise, and one of his own.
    for (let n = 1; n <= 3; n += 1) await attempt(bob, ex.mcq, n, false, 10);
    await attempt(bob, ex.bobOnly, 1, false, 10);

    await prisma.lesson.update({
      where: { id: archivedLesson },
      data: { status: 'archived' },
    });
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.lesson.updateMany({
          where: {
            id: {
              in: [levelLesson, unitLevelLesson, noLevelLesson, archivedLesson],
            },
          },
          data: { status: 'archived', deletedAt: new Date() },
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('answers 401 without a JWT', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/learning/mistakes')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/learning/mistakes/summary')
      .expect(401);
  });

  it('lists only open, visible mistakes of the caller, in the documented order', async () => {
    const res = await list(alice.token, '');
    expect(res.data.map((item) => item.id)).toEqual([
      ex.mcq, // 2 wrong
      ex.arrange, // 1 wrong, day 8
      ex.matching, // day 7
      ex.listening, // day 6
      ex.unitLevel, // day 5
      ex.noLevel, // day 4
    ]);
    expect(res.meta.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 6,
      totalPages: 1,
    });
  });

  it('describes one mistake without any part of its answer key', async () => {
    const res = await list(alice.token, '');
    const mcq = res.data.find((item) => item.id === ex.mcq);
    const latestWrong = await prisma.lessonExerciseAttempt.findFirstOrThrow({
      where: { userId: alice.userId, exerciseId: ex.mcq, isCorrect: false },
      orderBy: { attemptNumber: 'desc' },
      select: { id: true },
    });
    expect(mcq).toEqual({
      source: 'lesson',
      id: ex.mcq,
      type: 'mcq',
      skill: null,
      preview: 'Prompt mcq',
      wrongCount: 2,
      lastWrongAt: day(9).toISOString(),
      fixed: false,
      levelCode: 'HSK7_9',
      lesson: {
        id: levelLesson,
        title: `M3.6 lesson level ${suffix}`,
        orderIndex: base,
      },
      test: null,
      ai: { attemptId: latestWrong.id, questionKey: null },
    });

    const all = await list(alice.token, '?status=all');
    expect(new Set(all.data.map((item) => item.type))).toEqual(
      new Set([
        'mcq',
        'fill_blank',
        'arrange_sentence',
        'matching',
        'listening_choice',
      ]),
    );
    const raw = JSON.stringify(all.data);
    for (const secret of Object.values(SECRET)) {
      expect(raw).not.toContain(secret);
    }
    for (const item of all.data) {
      expect(item.preview).toMatch(/^Prompt /);
    }
  });

  it('never counts another learner’s attempts', async () => {
    const res = await list(alice.token, '?status=all');
    expect(res.data.map((item) => item.id)).not.toContain(ex.bobOnly);
    expect(res.data.find((item) => item.id === ex.mcq)?.wrongCount).toBe(2);

    const bobs = await list(bob.token, '');
    expect(bobs.data.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [ex.mcq, ex.bobOnly].sort((a, b) => a - b),
    );
    expect(bobs.data.find((item) => item.id === ex.mcq)?.wrongCount).toBe(3);
  });

  it('marks wrong-then-right as fixed and right-then-wrong as open', async () => {
    const fixed = await list(alice.token, '?status=fixed');
    expect(fixed.data.map((item) => item.id)).toEqual([ex.fill]);
    expect(fixed.data[0]).toMatchObject({ fixed: true, wrongCount: 1 });

    const open = await list(alice.token, '?status=open');
    expect(open.data.map((item) => item.id)).not.toContain(ex.fill);
    expect(open.data.find((item) => item.id === ex.arrange)?.fixed).toBe(false);

    const all = await list(alice.token, '?status=all');
    expect(all.data.map((item) => item.id)).toEqual([
      ex.mcq,
      ex.arrange,
      ex.matching,
      ex.listening,
      ex.unitLevel,
      ex.noLevel,
      ex.fill, // day 2
    ]);
  });

  it('hides draft, deleted, and archived-lesson exercises, and ones unpublished later', async () => {
    const all = await list(alice.token, '?status=all');
    const ids = all.data.map((item) => item.id);
    for (const hidden of [ex.draft, ex.deleted, ex.inArchived, ex.onlyCorrect])
      expect(ids).not.toContain(hidden);

    await prisma.lessonExercise.update({
      where: { id: ex.listening },
      data: { status: 'draft' },
    });
    try {
      const after = await list(alice.token, '?status=all');
      expect(after.data.map((item) => item.id)).not.toContain(ex.listening);
    } finally {
      await prisma.lessonExercise.update({
        where: { id: ex.listening },
        data: { status: 'published' },
      });
    }
  });

  it('drops the old mistakes of an exercise that became speaking_repeat (Q531)', async () => {
    const audio = await prisma.lessonExercise.findUniqueOrThrow({
      where: { id: ex.listening },
      select: { mediaId: true },
    });
    const id = await createExercise(levelLesson, 'mcq', 'Prompt retyped', {
      content: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
      },
      answer: { optionId: 'a' },
      orderIndex: 10,
    });
    const carol = await register('carol');
    await attempt(carol, id, 1, false, 1);
    const ids = async () =>
      (await list(carol.token, '?status=all')).data.map((item) => item.id);
    expect(await ids()).toEqual([id]);

    // It can never be answered right again, so the mistake could not be fixed.
    await prisma.lessonExercise.update({
      where: { id },
      data: {
        type: 'speaking_repeat',
        content: {},
        answer: {},
        mediaId: audio.mediaId,
      },
    });
    expect(await ids()).toEqual([]);
    await prisma.lessonExercise.update({
      where: { id },
      data: { status: 'archived', deletedAt: new Date() },
    });
  });

  it('filters by level code (a topic unit lesson carries its Level, C4); lessons without one only show unfiltered', async () => {
    const res = await list(alice.token, '?status=all&levelCode=HSK7_9');
    const ids = res.data.map((item) => item.id);
    expect(ids).toContain(ex.unitLevel);
    expect(ids).toContain(ex.mcq);
    expect(ids).not.toContain(ex.noLevel);
    expect(res.data.find((item) => item.id === ex.unitLevel)?.levelCode).toBe(
      'HSK7_9',
    );

    const unfiltered = await list(alice.token, '');
    expect(
      unfiltered.data.find((item) => item.id === ex.noLevel)?.levelCode,
    ).toBeNull();

    const other = await list(alice.token, '?levelCode=HSK1');
    expect(other.data).toEqual([]);
  });

  it('filters by lesson; an unknown lesson gives an empty list, not 404', async () => {
    const res = await list(alice.token, `?lessonId=${unitLevelLesson}`);
    expect(res.data.map((item) => item.id)).toEqual([ex.unitLevel]);

    const missing = await list(alice.token, '?lessonId=2147483000');
    expect(missing.data).toEqual([]);
    expect(missing.meta.pagination.total).toBe(0);
  });

  it('returns no lesson mistakes under source=exam', async () => {
    const res = await list(alice.token, '?source=exam&status=all');
    expect(res.data).toEqual([]);
    const lessons = await list(alice.token, '?source=lesson');
    expect(lessons.meta.pagination.total).toBe(6);
  });

  it('pages stably: two pages cover the list once, in order', async () => {
    const full = await list(alice.token, '?status=all');
    const first = await list(alice.token, '?status=all&limit=4&page=1');
    const second = await list(alice.token, '?status=all&limit=4&page=2');
    expect(first.meta.pagination).toEqual({
      page: 1,
      limit: 4,
      total: 7,
      totalPages: 2,
    });
    expect([...first.data, ...second.data].map((item) => item.id)).toEqual(
      full.data.map((item) => item.id),
    );
    const again = await list(alice.token, '?status=all&limit=4&page=2');
    expect(again.data).toEqual(second.data);
  });

  it('rejects invalid queries with 400', async () => {
    for (const query of [
      '?limit=51',
      '?status=done',
      '?source=video',
      '?levelCode=HSK10',
      '?lessonId=abc',
      '?page=0',
    ]) {
      const res = await get(alice.token, `/learning/mistakes${query}`).expect(
        400,
      );
      expect(res.body.error.code).toBe('REQUEST_VALIDATION_FAILED');
    }
    await get(alice.token, '/learning/mistakes/summary?status=done').expect(
      400,
    );
  });

  it('summarises the same set the list returns', async () => {
    for (const status of ['open', 'fixed', 'all'] as const) {
      const summary = (
        await get(alice.token, `/learning/mistakes/summary?status=${status}`)
          .expect(200)
          .expect('Cache-Control', 'no-store')
      ).body as SummaryBody;
      const full = await list(alice.token, `?status=${status}`);
      expect(summary.data.total).toBe(full.meta.pagination.total);

      for (const lesson of summary.data.lessons) {
        const byLesson = await list(
          alice.token,
          `?status=${status}&lessonId=${lesson.id}`,
        );
        expect(lesson.count).toBe(byLesson.meta.pagination.total);
      }
      expect(summary.data.lessons.reduce((sum, l) => sum + l.count, 0)).toBe(
        summary.data.total,
      );
      for (const level of summary.data.levels) {
        const byLevel = await list(
          alice.token,
          `?status=${status}&levelCode=${level.levelCode}`,
        );
        expect(level.count).toBe(byLevel.meta.pagination.total);
      }
    }

    const open = (
      await get(alice.token, '/learning/mistakes/summary').expect(200)
    ).body as SummaryBody;
    expect(open.data).toEqual({
      total: 6,
      lessons: [
        {
          id: noLevelLesson,
          title: `M3.6 lesson no-level ${suffix}`,
          orderIndex: 2,
          count: 1,
        },
        {
          id: levelLesson,
          title: `M3.6 lesson level ${suffix}`,
          orderIndex: base,
          count: 4,
        },
        {
          id: unitLevelLesson,
          title: `M3.6 lesson unit-level ${suffix}`,
          orderIndex: base + 2,
          count: 1,
        },
      ],
      levels: [{ levelCode: 'HSK7_9', count: 5 }],
    });
  });

  it('writes nothing to the database when read', async () => {
    const before = await rowCounts();
    await list(alice.token, '?status=all');
    await get(alice.token, '/learning/mistakes/summary').expect(200);
    expect(await rowCounts()).toEqual(before);
  });

  async function rowCounts() {
    const userRow = await prisma.user.findUniqueOrThrow({
      where: { id: alice.userId },
      select: { updatedAt: true },
    });
    return {
      attempts: await prisma.lessonExerciseAttempt.count(),
      events: await prisma.learningEvent.count(),
      progress: await prisma.progress.count(),
      topicProgress: await prisma.userTopicProgress.count(),
      userUpdatedAt: userRow.updatedAt.toISOString(),
    };
  }

  async function list(token: string, query: string): Promise<ListBody> {
    const res = await get(token, `/learning/mistakes${query}`).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return res.body as ListBody;
  }

  function get(token: string, path: string) {
    return request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  function day(n: number): Date {
    return new Date(Date.UTC(2026, 9, n, 8, 0, 0));
  }

  async function attempt(
    user: { userId: number },
    exerciseId: number,
    attemptNumber: number,
    isCorrect: boolean,
    dayNumber: number,
  ) {
    await prisma.lessonExerciseAttempt.create({
      data: {
        userId: user.userId,
        exerciseId,
        attemptNumber,
        answer: {},
        contentSnapshot: {},
        isCorrect,
        score: isCorrect ? 100 : 0,
        submittedAt: day(dayNumber),
      },
    });
  }

  /** A unit of the suite's textbook course: no Level (C4). */
  async function createUnit(courseId: number, orderIndex: number) {
    const unit = await prisma.courseUnit.create({
      data: {
        courseId,
        orderIndex,
        title: `Unit ${orderIndex}`,
        status: 'published',
      },
      select: { id: true },
    });
    return unit.id;
  }

  async function createLesson(input: {
    levelId?: number;
    courseUnitId?: number;
    slug: string;
    order: number;
  }) {
    const lesson = await prisma.lesson.create({
      data: {
        levelId: input.levelId ?? null,
        // Omitted: the C4 trigger picks the HSK3_TOPIC unit of the Level.
        courseUnitId: input.courseUnitId,
        title: `M3.6 lesson ${input.slug} ${suffix}`,
        orderIndex: input.order,
        slug: `m36-${input.slug}-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        topics: {
          create: {
            title: `Topic ${input.slug}`,
            content: [{ type: 'text', value: 'M3.6' }],
            orderIndex: 1,
            status: 'published',
            publishedAt: new Date(),
          },
        },
      },
      select: { id: true },
    });
    return lesson.id;
  }

  async function createExercise(
    lessonId: number,
    type:
      | 'mcq'
      | 'fill_blank'
      | 'arrange_sentence'
      | 'matching'
      | 'listening_choice',
    prompt: string,
    rest: {
      content: Prisma.InputJsonValue;
      answer: Prisma.InputJsonValue;
      orderIndex: number;
      mediaId?: number;
      status?: 'draft' | 'published' | 'archived';
      deletedAt?: Date;
    },
  ) {
    const exercise = await prisma.lessonExercise.create({
      data: {
        lessonId,
        type,
        prompt,
        content: rest.content,
        answer: rest.answer,
        orderIndex: rest.orderIndex,
        mediaId: rest.mediaId ?? null,
        status: rest.status ?? 'published',
        publishedAt: rest.status === 'draft' ? null : new Date(),
        deletedAt: rest.deletedAt ?? null,
      },
      select: { id: true },
    });
    return exercise.id;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `m36-${label}-${suffix}@example.com`,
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
