/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ContentStatus, ExamAttemptStatus, Prisma } from '@prisma/client';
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
  lesson: unknown;
  test: { id: number; title: string } | null;
  ai: { attemptId: number; questionKey: string | null };
};

type ListBody = {
  data: MistakeItem[];
  meta: { pagination: { total: number } };
};

type SummaryBody = {
  data: {
    total: number;
    lessons: Array<{ id: number; count: number }>;
    levels: Array<{ levelCode: string; count: number }>;
  };
};

type Question = {
  key: string;
  questionId: number;
  content: string;
};

/**
 * M3.6 Pha 1b (Q453, Q454, D3 = option A): answered exam questions graded
 * wrong, by `questionId` across the caller's graded attempts, read from each
 * attempt's frozen snapshot. Tests, questions and attempts belong to this
 * suite only; the tests stay `draft` so the shared exam list never counts them.
 */
describe('Learning mistakes, exam half (M3.6 Pha 1b) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const SECRET = `SECRET_EXAM_KEY_${suffix}`;

  let hsk3: number;
  let hsk4: number;
  const q: Record<string, number> = {};
  let carol: { token: string; userId: number };
  let dave: { token: string; userId: number };
  const attempts: Record<string, number> = {};
  let lessonExerciseId: number;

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

    hsk3 = await upsertLevel('HSK3', 3);
    hsk4 = await upsertLevel('HSK4', 4);
    for (const name of [
      'fixed',
      'blankLater',
      'blank',
      'twice',
      'ungraded',
      'timedOut',
      'invalidated',
      'dave',
    ]) {
      q[name] = await createQuestion(`Live ${name} ${suffix}`);
    }

    carol = await register('carol');
    dave = await register('dave');

    // A1 (day 1, HSK3): fixed, blankLater, twice wrong; blank left blank.
    attempts.a1 = await seedAttempt(carol, {
      level: 'HSK3',
      levelId: hsk3,
      title: `Exam one ${suffix}`,
      status: ExamAttemptStatus.submitted,
      day: 1,
      graded: true,
      questions: [
        { name: 'fixed', isCorrect: false, answer: { optionId: 'b' } },
        { name: 'blankLater', isCorrect: false, answer: { optionId: 'b' } },
        { name: 'blank', isCorrect: false, answer: null },
        { name: 'twice', isCorrect: false, answer: { optionId: 'b' } },
      ],
    });
    // A2 (day 5, HSK4): fixed now right, blankLater left with no answer row, twice wrong again.
    attempts.a2 = await seedAttempt(carol, {
      level: 'HSK4',
      levelId: hsk4,
      title: `Exam two ${suffix}`,
      status: ExamAttemptStatus.submitted,
      day: 5,
      graded: true,
      questions: [
        { name: 'fixed', isCorrect: true, answer: { optionId: 'a' } },
        { name: 'blankLater', isCorrect: false, answer: undefined },
        { name: 'twice', isCorrect: false, answer: { optionId: 'c' } },
      ],
    });
    // A3 (day 7): timed out but graded.
    attempts.a3 = await seedAttempt(carol, {
      level: 'HSK3',
      levelId: hsk3,
      title: `Exam three ${suffix}`,
      status: ExamAttemptStatus.timed_out,
      day: 7,
      graded: true,
      questions: [
        { name: 'timedOut', isCorrect: false, answer: { optionId: 'b' } },
      ],
    });
    // A4: submitted but no Result yet; A5: invalidated, which never has one (DB trigger).
    attempts.a4 = await seedAttempt(carol, {
      level: 'HSK3',
      levelId: hsk3,
      title: `Exam four ${suffix}`,
      status: ExamAttemptStatus.submitted,
      day: 8,
      graded: false,
      questions: [
        { name: 'ungraded', isCorrect: false, answer: { optionId: 'b' } },
      ],
    });
    attempts.a5 = await seedAttempt(carol, {
      level: 'HSK3',
      levelId: hsk3,
      title: `Exam five ${suffix}`,
      status: ExamAttemptStatus.invalidated,
      day: 9,
      graded: false,
      questions: [
        { name: 'invalidated', isCorrect: false, answer: { optionId: 'b' } },
      ],
    });
    // Dave: wrong on carol's "fixed" question and on his own.
    attempts.dave = await seedAttempt(dave, {
      level: 'HSK3',
      levelId: hsk3,
      title: `Dave exam ${suffix}`,
      status: ExamAttemptStatus.submitted,
      day: 10,
      graded: true,
      questions: [
        { name: 'fixed', isCorrect: false, answer: { optionId: 'b' } },
        { name: 'dave', isCorrect: false, answer: { optionId: 'b' } },
      ],
    });

    lessonExerciseId = await seedLessonMistake(carol);
  });

  afterAll(async () => {
    try {
      // Archive this suite's draft questions: counts in other suites read every live question.
      if (prisma && Object.keys(q).length > 0) {
        await prisma.question.updateMany({
          where: { id: { in: Object.values(q) } },
          data: { status: ContentStatus.archived, deletedAt: new Date() },
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('lists answered wrong exam questions of graded attempts, by questionId', async () => {
    const res = await list(carol.token, '?source=exam&status=all');
    expect(res.data.map((item) => item.id)).toEqual([
      q.twice, // 2 wrong
      q.timedOut, // day 7
      q.fixed, // day 1, fixed; same count and day, so lower id first
      q.blankLater, // day 1
    ]);
    for (const hidden of [q.blank, q.ungraded, q.invalidated, q.dave]) {
      expect(res.data.map((item) => item.id)).not.toContain(hidden);
    }
  });

  it('describes an exam mistake from its latest wrong snapshot, without the answer key', async () => {
    const res = await list(carol.token, '?source=exam');
    const twice = res.data.find((item) => item.id === q.twice);
    expect(twice).toEqual({
      source: 'exam',
      id: q.twice,
      type: 'mcq',
      skill: 'reading',
      preview: `Frozen twice ${suffix} (Exam two ${suffix})`,
      wrongCount: 2,
      lastWrongAt: day(5).toISOString(),
      fixed: false,
      levelCode: 'HSK4',
      lesson: null,
      test: { id: expect.any(Number) as number, title: `Exam two ${suffix}` },
      ai: { attemptId: attempts.a2, questionKey: `q${q.twice}` },
    });
    const all = await list(carol.token, '?status=all');
    const raw = JSON.stringify(all.data);
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toContain('Live ');
  });

  it('keeps the snapshot text after the live question is edited', async () => {
    await prisma.question.update({
      where: { id: q.twice },
      data: { content: `Edited ${SECRET}`, version: { increment: 1 } },
    });
    const res = await list(carol.token, '?source=exam');
    expect(res.data.find((item) => item.id === q.twice)?.preview).toBe(
      `Frozen twice ${suffix} (Exam two ${suffix})`,
    );
  });

  it('marks wrong then right in a later attempt as fixed; a later blank fixes nothing', async () => {
    const fixed = await list(carol.token, '?source=exam&status=fixed');
    expect(fixed.data.map((item) => item.id)).toEqual([q.fixed]);
    const open = await list(carol.token, '?source=exam');
    expect(open.data.map((item) => item.id)).toEqual([
      q.twice,
      q.timedOut,
      q.blankLater,
    ]);
    expect(open.data.find((item) => item.id === q.blankLater)).toMatchObject({
      wrongCount: 1,
      ai: { attemptId: attempts.a1, questionKey: `q${q.blankLater}` },
    });
  });

  it('never shows another learner’s answers', async () => {
    const daves = await list(dave.token, '?source=exam');
    expect(daves.data.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [q.fixed, q.dave].sort((a, b) => a - b),
    );
    expect(daves.data.find((item) => item.id === q.fixed)).toMatchObject({
      fixed: false,
      wrongCount: 1,
    });
  });

  it('merges both sources and filters by source, level and lesson', async () => {
    const both = await list(carol.token, '');
    expect(both.data.map((item) => `${item.source}:${item.id}`)).toEqual([
      `exam:${q.twice}`,
      `exam:${q.timedOut}`,
      `lesson:${lessonExerciseId}`, // day 3
      `exam:${q.blankLater}`,
    ]);
    const lessons = await list(carol.token, '?source=lesson');
    expect(lessons.data.map((item) => item.id)).toEqual([lessonExerciseId]);

    const hsk4Only = await list(carol.token, '?levelCode=HSK4');
    expect(hsk4Only.data.map((item) => item.id)).toEqual([q.twice]);

    const lessonId = both.data.find((item) => item.source === 'lesson')
      ?.lesson as { id: number };
    const byLesson = await list(carol.token, `?lessonId=${lessonId.id}`);
    expect(byLesson.data.map((item) => item.source)).toEqual(['lesson']);
  });

  it('summarises exam mistakes into the total and levels, not lessons', async () => {
    const summary = (
      await get(carol.token, '/learning/mistakes/summary').expect(200)
    ).body as SummaryBody;
    expect(summary.data.total).toBe(4);
    expect(summary.data.lessons.map((l) => l.count)).toEqual([1]);
    expect(summary.data.levels).toEqual([
      { levelCode: 'HSK3', count: 2 },
      { levelCode: 'HSK4', count: 1 },
      { levelCode: 'HSK7_9', count: 1 },
    ]);
    const examOnly = (
      await get(carol.token, '/learning/mistakes/summary?source=exam').expect(
        200,
      )
    ).body as SummaryBody;
    expect(examOnly.data).toEqual({
      total: 3,
      lessons: [],
      levels: [
        { levelCode: 'HSK3', count: 2 },
        { levelCode: 'HSK4', count: 1 },
      ],
    });
  });

  it('writes nothing when read, even for an ungraded attempt', async () => {
    const before = {
      results: await prisma.result.count(),
      attempt: await prisma.examAttempt.findUniqueOrThrow({
        where: { id: attempts.a4 },
        select: { status: true, updatedAt: true },
      }),
      events: await prisma.examAttemptEvent.count(),
    };
    await list(carol.token, '?status=all');
    await get(carol.token, '/learning/mistakes/summary').expect(200);
    expect({
      results: await prisma.result.count(),
      attempt: await prisma.examAttempt.findUniqueOrThrow({
        where: { id: attempts.a4 },
        select: { status: true, updatedAt: true },
      }),
      events: await prisma.examAttemptEvent.count(),
    }).toEqual(before);
  });

  async function list(token: string, query: string): Promise<ListBody> {
    const res = await get(token, `/learning/mistakes${query}`).expect(200);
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

  async function upsertLevel(code: string, order: number): Promise<number> {
    const level = await prisma.level.upsert({
      where: { code },
      update: {},
      create: {
        code,
        name: code,
        orderIndex: order,
        minBand: order,
        maxBand: order,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    return level.id;
  }

  async function createQuestion(content: string): Promise<number> {
    const question = await prisma.question.create({
      data: {
        content,
        type: 'mcq',
        skill: 'reading',
        answers: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctAnswer: { optionId: 'a' },
        levelId: hsk3,
        status: ContentStatus.draft,
      },
      select: { id: true },
    });
    return question.id;
  }

  async function seedAttempt(
    user: { userId: number },
    input: {
      level: string;
      levelId: number;
      title: string;
      status: ExamAttemptStatus;
      day: number;
      graded: boolean;
      questions: Array<{
        name: string;
        isCorrect: boolean;
        // undefined: no ExamAnswer row; null: a row holding JSON null.
        answer: Prisma.InputJsonValue | null | undefined;
      }>;
    },
  ): Promise<number> {
    const test = await prisma.test.create({
      data: {
        levelId: input.levelId,
        title: input.title,
        duration: 60,
        status: ContentStatus.draft,
      },
      select: { id: true },
    });
    const attempt = await prisma.examAttempt.create({
      data: {
        userId: user.userId,
        testId: test.id,
        status: input.status,
        startedAt: new Date(day(input.day).getTime() - 3_600_000),
        expiresAt: new Date(day(input.day).getTime() + 3_600_000),
        submittedAt: day(input.day),
        remainingSeconds: 0,
        scoringVersion: 'hsk-p0-v1',
        idempotencyKey: `m36-exam-${test.id}`,
      },
      select: { id: true },
    });
    const questions: Question[] = input.questions.map((entry) => ({
      key: `q${q[entry.name]}`,
      questionId: q[entry.name],
      content: `Frozen ${entry.name} ${suffix} (${input.title})`,
    }));
    await prisma.examAttemptSnapshot.create({
      data: {
        attemptId: attempt.id,
        testVersion: 1,
        snapshotVersion: 1,
        contentHash: `m36-${attempt.id}`,
        payload: {
          schemaVersion: 1,
          test: {
            id: test.id,
            title: input.title,
            levelCode: input.level,
            maxScore: 100,
          },
          sections: [
            {
              key: 's1',
              skill: 'reading',
              groups: [
                {
                  key: 'g1',
                  questions: questions.map((question, index) => ({
                    ...question,
                    orderIndex: index + 1,
                    questionVersion: 1,
                    type: 'mcq',
                    skill: 'reading',
                    answers: [
                      { id: 'a', text: SECRET },
                      { id: 'b', text: 'B' },
                    ],
                    correctAnswer: { optionId: SECRET },
                    explanation: SECRET,
                  })),
                },
              ],
            },
          ],
        },
      },
    });
    for (const [index, entry] of input.questions.entries()) {
      if (entry.answer === undefined) continue;
      await prisma.examAnswer.create({
        data: {
          attemptId: attempt.id,
          snapshotQuestionKey: questions[index].key,
          answer: entry.answer === null ? Prisma.JsonNull : entry.answer,
        },
      });
    }
    if (input.graded) {
      await prisma.result.create({
        data: {
          userId: user.userId,
          testId: test.id,
          attemptId: attempt.id,
          score: 0,
          maxScore: 100,
          detailJson: {
            schemaVersion: 1,
            secret: SECRET,
            questions: input.questions.map((entry, index) => ({
              key: questions[index].key,
              isCorrect: entry.isCorrect,
            })),
          },
          createdAt: day(input.day + 30),
        },
      });
    }
    return attempt.id;
  }

  /** One wrong lesson attempt on day 3, in an HSK7_9 lesson of this suite. */
  async function seedLessonMistake(user: { userId: number }) {
    const level = await prisma.level.upsert({
      where: { code: 'HSK7_9' },
      update: { status: 'published', publishedAt: new Date(), deletedAt: null },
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
    });
    const lesson = await prisma.lesson.create({
      data: {
        levelId: level.id,
        title: `M3.6 exam-suite lesson ${suffix}`,
        orderIndex: 800_000 + Math.floor(Math.random() * 90_000),
        slug: `m36-exam-suite-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        topics: {
          create: {
            title: 'Topic',
            content: [{ type: 'text', value: 'M3.6' }],
            orderIndex: 1,
            status: 'published',
            publishedAt: new Date(),
          },
        },
      },
      select: { id: true },
    });
    const exercise = await prisma.lessonExercise.create({
      data: {
        lessonId: lesson.id,
        type: 'mcq',
        prompt: 'Lesson prompt',
        content: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
        },
        answer: { optionId: 'a' },
        orderIndex: 1,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    await prisma.lessonExerciseAttempt.create({
      data: {
        userId: user.userId,
        exerciseId: exercise.id,
        attemptNumber: 1,
        answer: {},
        contentSnapshot: {},
        isCorrect: false,
        score: 0,
        submittedAt: day(3),
      },
    });
    return exercise.id;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `m36x-${label}-${suffix}@example.com`,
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
