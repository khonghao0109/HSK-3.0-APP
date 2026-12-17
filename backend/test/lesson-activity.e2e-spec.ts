/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';
import { completePreviousReadyLesson } from './utils/lesson-path-fixtures';

describe('Lesson Activity Attempt & Progress V1 E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let levelId: number;
  let lessonId: number;
  let topicId: number;
  let emptyTopicId: number;
  let mcqId: number;
  let fillId: number;
  let arrangeId: number;
  let draftExerciseId: number;
  let deletedExerciseId: number;
  let draftLessonId: number;
  let deletedLessonId: number;
  let draftTopicExerciseId: number;
  let contentOnlyLessonId: number;
  let speakingLessonId: number;
  let speakingId: number;
  let listeningLessonId: number;
  let listeningId: number;
  let listeningMediaId: number;
  let matchingLessonId: number;
  let matchingId: number;
  let archiveLessonId: number;
  let archivedPointerExerciseId: number;
  let nextPointerExerciseId: number;
  let deletedTopicExerciseId: number;
  let userId: number;
  let userToken: string;
  let secondUserId: number;
  let secondUserToken: string;
  let planItemId: number;
  let firstAttemptId: number;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';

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

    const level = await prisma.level.upsert({
      where: { code: 'HSK7_9' },
      update: {
        name: 'HSK 7-9',
        orderIndex: 7,
        minBand: 7,
        maxBand: 9,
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
    });
    levelId = level.id;

    const lesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Activity main lesson',
        orderIndex: 101,
        slug: `activity-main-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
      },
    });
    lessonId = lesson.id;
    const topic = await prisma.topic.create({
      data: {
        lessonId,
        title: 'Activity topic',
        content: [{ type: 'text', value: 'Learn safely.' }],
        orderIndex: 1,
        status: 'published',
        publishedAt: new Date(),
      },
    });
    topicId = topic.id;
    emptyTopicId = (
      await prisma.topic.create({
        data: {
          lessonId,
          title: 'Explicit empty topic',
          content: [{ type: 'text', value: 'Read this block.' }],
          orderIndex: 2,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;
    mcqId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId,
          topicId,
          type: 'mcq',
          prompt: 'Choose the greeting',
          content: {
            options: [
              { id: 'hello', text: '你好' },
              { id: 'bye', text: '再见' },
            ],
          },
          answer: { optionId: 'hello' },
          explanation: '你好 is a greeting.',
          orderIndex: 1,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;
    fillId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId,
          topicId,
          type: 'fill_blank',
          prompt: 'Type ABC 你好',
          content: {},
          answer: { acceptedTexts: ['ＡBC  你好'] },
          orderIndex: 2,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;
    arrangeId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId,
          type: 'arrange_sentence',
          prompt: 'Arrange the sentence',
          content: {
            tokens: [
              { id: 't1', text: '我' },
              { id: 't2', text: '学习' },
              { id: 't3', text: '中文' },
            ],
          },
          answer: { tokenIds: ['t1', 't2', 't3'] },
          orderIndex: 3,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;
    draftExerciseId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId,
          type: 'mcq',
          prompt: 'Hidden draft',
          content: {
            options: [
              { id: 'a', text: 'A' },
              { id: 'b', text: 'B' },
            ],
          },
          answer: { optionId: 'a' },
          orderIndex: 99,
          status: 'draft',
        },
      })
    ).id;
    deletedExerciseId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId,
          type: 'mcq',
          prompt: 'Hidden soft-deleted exercise',
          content: {
            options: [
              { id: 'a', text: 'A' },
              { id: 'b', text: 'B' },
            ],
          },
          answer: { optionId: 'a' },
          orderIndex: 100,
          status: 'archived',
          publishedAt: new Date(),
          deletedAt: new Date(),
        },
      })
    ).id;

    draftLessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'Draft activity lesson',
          orderIndex: 102,
          slug: `activity-draft-${suffix}`,
          status: 'draft',
          topics: {
            create: {
              title: 'Draft parent topic',
              content: {},
              orderIndex: 1,
              status: 'published',
            },
          },
        },
      })
    ).id;

    deletedLessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'Deleted activity lesson',
          orderIndex: 106,
          slug: `activity-deleted-lesson-${suffix}`,
          status: 'published',
          publishedAt: new Date(),
          deletedAt: new Date(),
          topics: {
            create: {
              title: 'Public child of deleted lesson',
              content: {},
              orderIndex: 1,
              status: 'published',
            },
          },
        },
      })
    ).id;

    const draftTopicLesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Draft topic parent lesson',
        orderIndex: 107,
        slug: `activity-draft-topic-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        stories: {
          create: {
            levelId,
            title: 'Draft topic lesson remains ready',
            slug: `activity-draft-topic-story-${suffix}`,
            content: {},
            status: 'published',
          },
        },
      },
    });
    const draftTopic = await prisma.topic.create({
      data: {
        lessonId: draftTopicLesson.id,
        title: 'Draft topic',
        content: {},
        orderIndex: 1,
        status: 'draft',
      },
    });
    draftTopicExerciseId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId: draftTopicLesson.id,
          topicId: draftTopic.id,
          type: 'mcq',
          prompt: 'Hidden by draft topic',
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
      })
    ).id;

    contentOnlyLessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'Content-only lesson',
          orderIndex: 110,
          slug: `activity-content-only-${suffix}`,
          status: 'published',
          publishedAt: new Date(),
          stories: {
            create: {
              levelId,
              title: 'Content-only story',
              slug: `activity-content-only-story-${suffix}`,
              content: {},
              status: 'published',
            },
          },
        },
      })
    ).id;

    const speakingLesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Speaking unsupported lesson',
        orderIndex: 103,
        slug: `activity-speaking-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        stories: {
          create: {
            levelId,
            title: 'Speaking instructions',
            slug: `activity-speaking-story-${suffix}`,
            content: {},
            status: 'published',
          },
        },
      },
    });
    speakingLessonId = speakingLesson.id;
    speakingId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId: speakingLessonId,
          type: 'speaking_repeat',
          prompt: 'Repeat 你好',
          content: {},
          answer: {},
          orderIndex: 1,
          status: 'draft',
        },
      })
    ).id;

    const listeningLesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Listening snapshot lesson',
        // Ready order (Q18): ... 105, listening 108, content-only 110, so
        // unlocking listening never writes progress on a lesson this user
        // starts later.
        orderIndex: 108,
        slug: `activity-listening-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        stories: {
          create: {
            levelId,
            title: 'Listening instructions',
            slug: `activity-listening-story-${suffix}`,
            content: {},
            status: 'published',
            publishedAt: new Date(),
          },
        },
      },
    });
    listeningLessonId = listeningLesson.id;
    const listeningMedia = await prisma.media.create({
      data: {
        url: `https://cdn.example.test/activity-listening-${suffix}.mp3`,
        type: 'audio',
        mimeType: 'audio/mpeg',
        duration: 13,
        processingStatus: 'ready',
        storageProvider: 's3',
        storageKey: `private/activity-listening-${suffix}.mp3`,
        checksum: `internal-${suffix}`,
        metadata: { privateOrigin: true },
      },
    });
    listeningMediaId = listeningMedia.id;
    listeningId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId: listeningLessonId,
          mediaId: listeningMediaId,
          type: 'listening_choice',
          prompt: 'Choose the word you hear',
          content: {
            options: [
              { id: 'heard-hello', text: '你好' },
              { id: 'heard-bye', text: '再见' },
            ],
          },
          answer: { optionId: 'heard-hello' },
          orderIndex: 1,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;

    // Pha E: a ready lesson after content-only (110) with one matching exercise.
    matchingLessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'Matching lesson',
          orderIndex: 111,
          slug: `activity-matching-${suffix}`,
          status: 'published',
          publishedAt: new Date(),
          stories: {
            create: {
              levelId,
              title: 'Matching instructions',
              slug: `activity-matching-story-${suffix}`,
              content: {},
              status: 'published',
              publishedAt: new Date(),
            },
          },
        },
      })
    ).id;
    matchingId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId: matchingLessonId,
          type: 'matching',
          prompt: 'Chọn cặp tương ứng',
          content: {
            pairs: [
              { id: 'p1', left: '家', leftReading: 'jiā', right: 'nhà' },
              { id: 'p2', left: '爸爸', right: 'bố' },
              { id: 'p3', left: '妈妈', right: 'mẹ' },
            ],
          },
          answer: {},
          orderIndex: 1,
          status: 'published',
          publishedAt: new Date(),
        },
      })
    ).id;

    const archiveLesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Archive pointer lesson',
        orderIndex: 104,
        slug: `activity-archive-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        stories: {
          create: {
            levelId,
            title: 'Archive instructions',
            slug: `activity-archive-story-${suffix}`,
            content: {},
            status: 'published',
          },
        },
      },
    });
    archiveLessonId = archiveLesson.id;
    const archiveExercises = await Promise.all(
      [1, 2].map((orderIndex) =>
        prisma.lessonExercise.create({
          data: {
            lessonId: archiveLessonId,
            type: 'mcq',
            prompt: `Archive exercise ${orderIndex}`,
            content: {
              options: [
                { id: 'a', text: 'A' },
                { id: 'b', text: 'B' },
              ],
            },
            answer: { optionId: 'a' },
            orderIndex,
            status: 'published',
            publishedAt: new Date(),
          },
        }),
      ),
    );
    archivedPointerExerciseId = archiveExercises[0].id;
    nextPointerExerciseId = archiveExercises[1].id;

    const deletedTopicLesson = await prisma.lesson.create({
      data: {
        levelId,
        title: 'Deleted topic lesson',
        orderIndex: 105,
        slug: `activity-deleted-topic-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        stories: {
          create: {
            levelId,
            title: 'Still ready',
            slug: `activity-deleted-topic-story-${suffix}`,
            content: {},
            status: 'published',
          },
        },
      },
    });
    const deletedTopic = await prisma.topic.create({
      data: {
        lessonId: deletedTopicLesson.id,
        title: 'Deleted topic',
        content: {},
        orderIndex: 1,
        status: 'published',
      },
    });
    deletedTopicExerciseId = (
      await prisma.lessonExercise.create({
        data: {
          lessonId: deletedTopicLesson.id,
          topicId: deletedTopic.id,
          type: 'mcq',
          prompt: 'Hidden by parent topic',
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
      })
    ).id;
    await prisma.topic.update({
      where: { id: deletedTopic.id },
      data: { deletedAt: new Date() },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. rejects unauthenticated access and unsafe path ids', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/learning/lessons/${lessonId}/activity`)
      .expect(401);
    const registration = await register('activity-user-a');
    userId = registration.userId;
    userToken = registration.token;
    await request(app.getHttpServer())
      .get('/api/v1/progress/lessons/0')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(400);
  });

  it('2. rejects stale JWTs for suspended and anonymized accounts', async () => {
    const suspended = await register('activity-suspended');
    await prisma.user.update({
      where: { id: suspended.userId },
      data: { status: 'suspended' },
    });
    await request(app.getHttpServer())
      .get('/api/v1/progress/lessons')
      .set('Authorization', `Bearer ${suspended.token}`)
      .expect(401);

    const anonymized = await register('activity-anonymized');
    await prisma.user.update({
      where: { id: anonymized.userId },
      data: { status: 'anonymized', deletedAt: new Date() },
    });
    await request(app.getHttpServer())
      .get('/api/v1/progress/lessons')
      .set('Authorization', `Bearer ${anonymized.token}`)
      .expect(401);
  });

  it('3. enforces ready/public parents and requires a safe idempotency key', async () => {
    await post(`/learning/lessons/${draftLessonId}/start`, 'draft-lesson-01')
      .send({})
      .expect(404);
    await post(
      `/learning/lessons/${deletedLessonId}/start`,
      'deleted-lesson-01',
    )
      .send({})
      .expect(404);
    await post(`/learning/lessons/${lessonId}/start`, 'bad key')
      .send({})
      .expect(400);
    await post(`/learning/lessons/${lessonId}/start`).send({}).expect(400);
  });

  it('4. starts a lesson idempotently and creates one immutable event', async () => {
    const first = await post(
      `/learning/lessons/${lessonId}/start`,
      'lesson-start-001',
    )
      .send({})
      .expect(201);
    const retry = await post(
      `/learning/lessons/${lessonId}/start`,
      'lesson-start-001',
    )
      .send({})
      .expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    await expect(
      prisma.learningEvent.count({
        where: { userId, type: 'lesson_started', lessonId },
      }),
    ).resolves.toBe(1);
    await post(`/learning/lessons/${lessonId}/start`, 'lesson-start-002')
      .send({})
      .expect(409);
  });

  it('5. starts a topic idempotently and rejects server-controlled fields', async () => {
    const first = await post(
      `/learning/topics/${topicId}/start`,
      'topic-start-001',
    )
      .send({})
      .expect(201);
    const retry = await post(
      `/learning/topics/${topicId}/start`,
      'topic-start-001',
    )
      .send({})
      .expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    await post(`/learning/topics/${topicId}/start`, 'topic-start-spoof')
      .send({ userId, completionPercent: 100 })
      .expect(400);
    await post(`/learning/exercises/${mcqId}/attempts`, 'attempt-spoof-001')
      .send({ answer: { optionId: 'hello' }, userId, score: 100 })
      .expect(400);
  });

  it('6. rejects premature completion and hidden exercises without side effects', async () => {
    await post(`/learning/topics/${topicId}/complete`, 'topic-complete-early')
      .send({})
      .expect(409);
    await post(
      `/learning/exercises/${draftExerciseId}/attempts`,
      'draft-exercise-01',
    )
      .send({ answer: { optionId: 'a' } })
      .expect(404);
    await post(
      `/learning/exercises/${deletedExerciseId}/attempts`,
      'deleted-exercise-01',
    )
      .send({ answer: { optionId: 'a' } })
      .expect(404);
    await post(
      `/learning/exercises/${draftTopicExerciseId}/attempts`,
      'draft-topic-exercise-01',
    )
      .send({ answer: { optionId: 'a' } })
      .expect(404);
    await post(
      `/learning/exercises/${deletedTopicExerciseId}/attempts`,
      'deleted-topic-exercise-01',
    )
      .send({ answer: { optionId: 'a' } })
      .expect(404);
  });

  it('7. server-scores, snapshots and retries the same MCQ attempt exactly once', async () => {
    const first = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'shared-attempt-key-01',
    )
      .send({ answer: { optionId: 'hello' }, durationSeconds: 10 })
      .expect(201);
    const retry = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'shared-attempt-key-01',
    )
      .send({ durationSeconds: 10, answer: { optionId: 'hello' } })
      .expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    expect(first.body.data).toMatchObject({
      attemptNumber: 1,
      isCorrect: true,
      score: 100,
      feedbackVersion: 'lesson-activity-v1',
    });
    expect(hasForbiddenResponseKey(first.body)).toBe(false);
    firstAttemptId = first.body.data.attemptId as number;
    await expect(
      prisma.lessonExerciseAttempt.count({
        where: { userId, exerciseId: mcqId },
      }),
    ).resolves.toBe(1);
    await expect(
      prisma.learningEvent.count({
        where: { userId, type: 'exercise_submitted', exerciseId: mcqId },
      }),
    ).resolves.toBe(1);
    await post(`/learning/exercises/${mcqId}/attempts`, 'shared-attempt-key-01')
      .send({ answer: { optionId: 'bye' }, durationSeconds: 10 })
      .expect(409);
  });

  it('8. namespaces idempotency by user and isolates attempt history', async () => {
    const second = await register('activity-user-b');
    secondUserId = second.userId;
    secondUserToken = second.token;
    await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/start`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .set('Idempotency-Key', 'second-start-001')
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/learning/exercises/${mcqId}/attempts`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .set('Idempotency-Key', 'shared-attempt-key-01')
      .send({ answer: { optionId: 'bye' }, durationSeconds: 2 })
      .expect(201)
      .expect((response) => {
        expect(response.body.data).toMatchObject({
          attemptNumber: 1,
          score: 0,
        });
      });
    const ownerHistory = await get(
      `/learning/exercises/${mcqId}/attempts`,
    ).expect(200);
    expect(ownerHistory.body.data).toHaveLength(1);
    expect(ownerHistory.body.data[0].attemptId).toBe(firstAttemptId);
    const otherHistory = await request(app.getHttpServer())
      .get(`/api/v1/learning/exercises/${mcqId}/attempts`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .expect(200);
    expect(otherHistory.body.data).toHaveLength(1);
    expect(otherHistory.body.data[0].attemptId).not.toBe(firstAttemptId);
  });

  it('8b. reveals the authored answer only after a wrong attempt, then clears it on a correct retry (Q-G9)', async () => {
    // Own learner: later tests (9, 19) count the default user's mcqId history,
    // so this test's extra attempts must stay namespaced to a fresh user.
    const g9 = await register('activity-g9');
    await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/start`)
      .set('Authorization', `Bearer ${g9.token}`)
      .set('Idempotency-Key', 'g9-start')
      .send({})
      .expect(201);
    const postG9 = (exerciseId: number, key: string) =>
      request(app.getHttpServer())
        .post(`/api/v1/learning/exercises/${exerciseId}/attempts`)
        .set('Authorization', `Bearer ${g9.token}`)
        .set('Idempotency-Key', key);

    const mcqWrong = await postG9(mcqId, 'g9-mcq-wrong')
      .send({ answer: { optionId: 'bye' } })
      .expect(201);
    expect(mcqWrong.body.data.isCorrect).toBe(false);
    expect(mcqWrong.body.data.correctAnswer).toEqual({ optionId: 'hello' });
    expect(hasForbiddenResponseKey(mcqWrong.body)).toBe(false);

    const mcqRight = await postG9(mcqId, 'g9-mcq-right')
      .send({ answer: { optionId: 'hello' } })
      .expect(201);
    expect(mcqRight.body.data.isCorrect).toBe(true);
    expect(mcqRight.body.data).not.toHaveProperty('correctAnswer');

    const fillWrong = await postG9(fillId, 'g9-fill-wrong')
      .send({ answer: { text: 'khong dung' } })
      .expect(201);
    expect(fillWrong.body.data.isCorrect).toBe(false);
    expect(fillWrong.body.data.correctAnswer).toEqual({
      acceptedTexts: ['ＡBC  你好'],
      caseSensitive: false,
    });

    const arrangeWrong = await postG9(arrangeId, 'g9-arrange-wrong')
      .send({ answer: { tokenIds: ['t3', 't2', 't1'] } })
      .expect(201);
    expect(arrangeWrong.body.data.isCorrect).toBe(false);
    expect(arrangeWrong.body.data.correctAnswer).toEqual({
      tokenIds: ['t1', 't2', 't3'],
    });
  });

  it('9. preserves old snapshot across authoring edits and scores the new version', async () => {
    await prisma.lessonExercise.update({
      where: { id: mcqId },
      data: {
        answer: { optionId: 'bye' },
        explanation: 'The authored answer changed in version 2.',
        version: { increment: 1 },
      },
    });
    const oldRetry = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'shared-attempt-key-01',
    )
      .send({ answer: { optionId: 'hello' }, durationSeconds: 10 })
      .expect(201);
    expect(oldRetry.body.data).toMatchObject({
      attemptId: firstAttemptId,
      exerciseVersion: 1,
      score: 100,
      explanation: '你好 is a greeting.',
    });
    const next = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'attempt-after-edit-01',
    )
      .send({ answer: { optionId: 'bye' }, durationSeconds: 4 })
      .expect(201);
    expect(next.body.data).toMatchObject({
      attemptNumber: 2,
      exerciseVersion: 2,
      score: 100,
    });
    const history = await get(`/learning/exercises/${mcqId}/attempts`).expect(
      200,
    );
    expect(history.body.data[0]).toMatchObject({
      exerciseVersion: 1,
      explanation: '你好 is a greeting.',
    });
  });

  it('10. normalizes fill blank, scores incorrect input and derives topic percent', async () => {
    const response = await post(
      `/learning/exercises/${fillId}/attempts`,
      'fill-attempt-0001',
    )
      .send({ answer: { text: 'wrong' }, durationSeconds: 5 })
      .expect(201);
    expect(response.body.data).toMatchObject({ isCorrect: false, score: 0 });
    const activity = await get(`/learning/lessons/${lessonId}/activity`).expect(
      200,
    );
    expect(activity.body.data.topics[0].progress).toMatchObject({
      status: 'learning',
      completionPercent: 100,
      timeSpentSeconds: 19,
    });
    expect(activity.body.data.nextAction).toBe('complete_topic');
    expect(hasForbiddenResponseKey(activity.body)).toBe(false);
  });

  it('11. completes topics by precondition, including an explicitly started empty topic', async () => {
    await post(`/learning/topics/${topicId}/complete`, 'topic-complete-001')
      .send({})
      .expect(201);
    await post(
      `/learning/topics/${emptyTopicId}/complete`,
      'empty-topic-too-early',
    )
      .send({})
      .expect(409);
    await post(`/learning/topics/${emptyTopicId}/start`, 'empty-topic-start-01')
      .send({})
      .expect(201);
    await post(
      `/learning/topics/${emptyTopicId}/complete`,
      'empty-topic-done-001',
    )
      .send({})
      .expect(201);
  });

  it('12. scores standalone arrangement and derives lesson percent/score/time', async () => {
    await post(
      `/learning/exercises/${arrangeId}/attempts`,
      'arrange-attempt-01',
    )
      .send({
        answer: { tokenIds: ['t1', 't2', 't3'] },
        durationSeconds: 6,
      })
      .expect(201);
    const progress = await get(`/progress/lessons/${lessonId}`).expect(200);
    expect(progress.body.data).toMatchObject({
      status: 'learning',
      completionPercent: 100,
      score: 67,
      timeSpentSeconds: 25,
    });
  });

  it('13. completes the lesson and its active LearningPlanItem idempotently', async () => {
    const plan = await prisma.learningPlan.create({
      data: {
        userId,
        targetLevelId: levelId,
        targetBand: 7,
        status: 'active',
        startDate: new Date('2026-08-11T00:00:00Z'),
        items: {
          create: { lessonId, orderIndex: 1, status: 'in_progress' },
        },
      },
      select: { items: { select: { id: true } } },
    });
    planItemId = plan.items[0].id;
    const first = await post(
      `/learning/lessons/${lessonId}/complete`,
      'lesson-complete-01',
    )
      .send({})
      .expect(201);
    const retry = await post(
      `/learning/lessons/${lessonId}/complete`,
      'lesson-complete-01',
    )
      .send({})
      .expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    await expect(
      prisma.learningPlanItem.findUnique({ where: { id: planItemId } }),
    ).resolves.toMatchObject({ status: 'completed' });
    await expect(
      prisma.learningEvent.count({
        where: { userId, type: 'lesson_completed', lessonId },
      }),
    ).resolves.toBe(1);
  });

  it('14. lists only owner progress and keeps completed lessons non-regressing', async () => {
    await prisma.lessonExercise.create({
      data: {
        lessonId,
        type: 'mcq',
        prompt: 'New content after completion',
        content: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
        },
        answer: { optionId: 'a' },
        orderIndex: 100,
        status: 'published',
        publishedAt: new Date(),
      },
    });
    const activity = await get(`/learning/lessons/${lessonId}/activity`).expect(
      200,
    );
    expect(activity.body.data).toMatchObject({
      progress: { status: 'done', completionPercent: 100 },
      nextAction: 'completed',
    });
    const list = await get('/progress/lessons').expect(200);
    expect(list.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lessonId, status: 'done' }),
      ]),
    );
    const secondList = await request(app.getHttpServer())
      .get('/api/v1/progress/lessons')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .expect(200);
    expect(secondList.body.data).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lessonId, status: 'done' }),
      ]),
    );
  });

  it('15. skips an archived current exercise without rewriting stored progress', async () => {
    await completePreviousReadyLesson(prisma, secondUserId, archiveLessonId);
    await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${archiveLessonId}/start`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .set('Idempotency-Key', 'archive-start-001')
      .send({})
      .expect(201);
    await prisma.lessonExercise.update({
      where: { id: archivedPointerExerciseId },
      data: { status: 'archived', deletedAt: new Date() },
    });
    const before = await prisma.progress.findUnique({
      where: {
        userId_lessonId: { userId: secondUserId, lessonId: archiveLessonId },
      },
      select: { currentExerciseId: true },
    });
    expect(before?.currentExerciseId).toBe(archivedPointerExerciseId);
    const activity = await request(app.getHttpServer())
      .get(`/api/v1/learning/lessons/${archiveLessonId}/activity`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .expect(200);
    expect(activity.body.data.currentExercise.id).toBe(nextPointerExerciseId);
    expect(
      activity.body.data.standaloneExercises.map(
        (exercise: { id: number }) => exercise.id,
      ),
    ).not.toContain(archivedPointerExerciseId);
    const after = await prisma.progress.findUnique({
      where: {
        userId_lessonId: { userId: secondUserId, lessonId: archiveLessonId },
      },
      select: { currentExerciseId: true },
    });
    expect(after).toEqual(before);
  });

  it('16. snapshots safe listening media and replays history after media archive', async () => {
    await completePreviousReadyLesson(prisma, userId, listeningLessonId);
    await post(
      `/learning/lessons/${listeningLessonId}/start`,
      'listening-start-01',
    )
      .send({})
      .expect(201);
    const activity = await get(
      `/learning/lessons/${listeningLessonId}/activity`,
    ).expect(200);
    expect(activity.body.data.standaloneExercises).toEqual([
      expect.objectContaining({
        id: listeningId,
        type: 'listening_choice',
        media: {
          id: listeningMediaId,
          url: `https://cdn.example.test/activity-listening-${suffix}.mp3`,
          type: 'audio',
          mimeType: 'audio/mpeg',
          duration: 13,
        },
      }),
    ]);
    expect(JSON.stringify(activity.body)).not.toContain('storageKey');
    expect(JSON.stringify(activity.body)).not.toContain('checksum');
    expect(JSON.stringify(activity.body)).not.toContain('privateOrigin');

    const first = await post(
      `/learning/exercises/${listeningId}/attempts`,
      'listening-attempt-01',
    )
      .send({ answer: { optionId: 'heard-hello' }, durationSeconds: 3 })
      .expect(201);
    expect(first.body.data.media).toEqual({
      id: listeningMediaId,
      url: `https://cdn.example.test/activity-listening-${suffix}.mp3`,
      type: 'audio',
      mimeType: 'audio/mpeg',
      duration: 13,
    });
    const stored = await prisma.lessonExerciseAttempt.findUniqueOrThrow({
      where: { id: first.body.data.attemptId as number },
      select: { contentSnapshot: true },
    });
    expect(stored.contentSnapshot).toMatchObject({
      type: 'listening_choice',
      media: {
        id: listeningMediaId,
        url: `https://cdn.example.test/activity-listening-${suffix}.mp3`,
        type: 'audio',
        mimeType: 'audio/mpeg',
        duration: 13,
      },
    });
    expect(JSON.stringify(stored.contentSnapshot)).not.toContain('storageKey');
    expect(JSON.stringify(stored.contentSnapshot)).not.toContain('checksum');
    expect(JSON.stringify(stored.contentSnapshot)).not.toContain(
      'privateOrigin',
    );

    await prisma.media.update({
      where: { id: listeningMediaId },
      data: {
        url: `https://cdn.example.test/changed-${suffix}.mp3`,
        deletedAt: new Date(),
      },
    });
    const retry = await post(
      `/learning/exercises/${listeningId}/attempts`,
      'listening-attempt-01',
    )
      .send({ answer: { optionId: 'heard-hello' }, durationSeconds: 3 })
      .expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    expect(retry.body.data.media.url).toBe(
      `https://cdn.example.test/activity-listening-${suffix}.mp3`,
    );
    const history = await get(
      `/learning/exercises/${listeningId}/attempts`,
    ).expect(200);
    expect(history.body.data).toEqual([first.body.data]);
    await post(
      `/learning/exercises/${listeningId}/attempts`,
      'listening-attempt-new',
    )
      .send({ answer: { optionId: 'heard-hello' } })
      .expect(404);
  });

  it('17. records speaking_repeat as done without a score, mistake or review (Q531)', async () => {
    const submit = (key: string, answer: object) =>
      post(`/learning/exercises/${speakingId}/attempts`, key).send({
        answer,
        durationSeconds: 3,
      });
    const reviewsBefore = await prisma.reviewCard.count({ where: { userId } });
    await post(
      `/learning/lessons/${speakingLessonId}/start`,
      'speaking-start-01',
    )
      .send({})
      .expect(201);
    // Still a draft.
    await submit('speaking-attempt-1', { done: true }).expect(404);

    const audio = await prisma.media.create({
      data: {
        url: `https://cdn.example.test/activity-speaking-${suffix}.mp3`,
        type: 'audio',
        processingStatus: 'ready',
      },
    });
    const published = { status: 'published', publishedAt: new Date() } as const;
    await prisma.lessonExercise.update({
      where: { id: speakingId },
      data: { mediaId: audio.id, ...published },
    });
    const [rightId, wrongId] = await Promise.all(
      [2, 3].map(async (orderIndex) => {
        const { id } = await prisma.lessonExercise.create({
          data: {
            lessonId: speakingLessonId,
            type: 'fill_blank',
            prompt: 'Type A',
            content: {},
            answer: { acceptedTexts: ['A'] },
            orderIndex,
            ...published,
          },
        });
        return id;
      }),
    );

    // The recording never reaches the server.
    for (const [key, answer] of [
      ['speaking-bad-audio', { done: true, audio: 'AAAA' }],
      ['speaking-bad-false', { done: false }],
      ['speaking-bad-empty', {}],
    ] as const) {
      await submit(key, answer).expect(400);
    }
    const first = await submit('speaking-attempt-2', { done: true }).expect(
      201,
    );
    expect(first.body.data).toMatchObject({
      exerciseId: speakingId,
      attemptNumber: 1,
      isCorrect: null,
      score: null,
      media: { id: audio.id },
    });
    expect(first.body.data).not.toHaveProperty('correctAnswer');
    expect(first.body.data).not.toHaveProperty('toneMismatch');
    const replay = await submit('speaking-attempt-2', { done: true }).expect(
      201,
    );
    expect(replay.body.data).toEqual(first.body.data);
    const stored = await prisma.lessonExerciseAttempt.findMany({
      where: { userId, exerciseId: speakingId },
      select: { answer: true, isCorrect: true, score: true, detailJson: true },
    });
    expect(stored).toEqual([
      {
        answer: { done: true },
        isCorrect: null,
        score: null,
        detailJson: { requestHash: expect.any(String) },
      },
    ]);

    await post(`/learning/exercises/${rightId}/attempts`, 'speaking-fill-right')
      .send({ answer: { text: 'A' } })
      .expect(201);
    const complete = (key: string) =>
      post(`/learning/lessons/${speakingLessonId}/complete`, key).send({});
    await complete('speaking-done-early').expect(409);
    await post(`/learning/exercises/${wrongId}/attempts`, 'speaking-fill-wrong')
      .send({ answer: { text: 'B' } })
      .expect(201);
    await complete('speaking-done-01').expect(201);
    const progress = await get(`/progress/lessons/${speakingLessonId}`).expect(
      200,
    );
    // (100 + 0) / 2: the ungraded attempt is done but not averaged.
    expect(progress.body.data).toMatchObject({
      status: 'done',
      completionPercent: 100,
      score: 50,
    });

    const mistakes = await get(
      `/learning/mistakes?source=lesson&lessonId=${speakingLessonId}`,
    ).expect(200);
    expect(
      (mistakes.body.data as { id: number }[]).map((item) => item.id),
    ).toEqual([wrongId]);
    await expect(prisma.reviewCard.count({ where: { userId } })).resolves.toBe(
      reviewsBefore,
    );
  });

  it('18. explicitly completes a started content-only lesson', async () => {
    await completePreviousReadyLesson(prisma, userId, contentOnlyLessonId);
    await post(
      `/learning/lessons/${contentOnlyLessonId}/complete`,
      'content-only-early',
    )
      .send({})
      .expect(409);
    await post(
      `/learning/lessons/${contentOnlyLessonId}/start`,
      'content-only-start',
    )
      .send({})
      .expect(201);
    await post(
      `/learning/lessons/${contentOnlyLessonId}/complete`,
      'content-only-done1',
    )
      .send({})
      .expect(201);
    await get(`/progress/lessons/${contentOnlyLessonId}`)
      .expect(200)
      .expect((response) => {
        expect(response.body.data).toMatchObject({
          status: 'done',
          completionPercent: 100,
        });
      });
  });

  it('19. retains archived attempt history and enforces immutable facts', async () => {
    await prisma.lessonExercise.update({
      where: { id: mcqId },
      data: { status: 'archived', deletedAt: new Date() },
    });
    const history = await get(`/learning/exercises/${mcqId}/attempts`).expect(
      200,
    );
    expect(history.body.data).toHaveLength(2);
    await post(`/learning/exercises/${mcqId}/attempts`, 'archived-new-attempt')
      .send({ answer: { optionId: 'bye' } })
      .expect(404);
    await expect(
      prisma.lessonExerciseAttempt.update({
        where: { id: firstAttemptId },
        data: { score: 0 },
      }),
    ).rejects.toBeDefined();
    const event = await prisma.learningEvent.findFirstOrThrow({
      where: { userId, attemptId: firstAttemptId },
      select: { id: true, metadata: true },
    });
    expect(JSON.stringify(event.metadata)).not.toContain('optionId');
    await expect(
      prisma.learningEvent.update({
        where: { id: event.id },
        data: { metadata: { score: 0 } },
      }),
    ).rejects.toBeDefined();
  });

  it('20. replays inside the idempotency TTL and refuses an expired key', async () => {
    const learner = await register('activity-ttl');
    const postAs = (key: string) =>
      request(app.getHttpServer())
        .post(`/api/v1/learning/lessons/${lessonId}/start`)
        .set('Authorization', `Bearer ${learner.token}`)
        .set('Idempotency-Key', key)
        .send({});

    const first = await postAs('activity-ttl-fresh-001').expect(201);
    const replay = await postAs('activity-ttl-fresh-001').expect(201);
    expect(replay.body.data).toEqual(first.body.data);

    // The immutable-event triggers refuse UPDATE, so the aged key is stored as
    // an already-expired row instead of back-dating the replayed one.
    const expiredAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await prisma.learningEvent.create({
      data: {
        userId: learner.userId,
        type: 'lesson_started',
        lessonId,
        idempotencyKey: 'activity-ttl-expired-001',
        occurredAt: expiredAt,
        createdAt: expiredAt,
      },
    });

    const expired = await postAs('activity-ttl-expired-001').expect(400);
    expect(expired.body).toMatchObject({
      success: false,
      error: {
        message: 'Idempotency-Key has expired. Please use a fresh key.',
      },
    });
    await expect(
      prisma.learningEvent.count({ where: { userId: learner.userId } }),
    ).resolves.toBe(2);
  });

  it('21. rejects an over-nested answer without a server fault', async () => {
    // Above the depth where the previously unbounded canonical-JSON walk threw
    // RangeError: Maximum call stack size exceeded and surfaced as a 500.
    // The body is built as text: superagent's recursive serializer runs near
    // the stack limit at this depth and silently sends a placeholder string
    // instead of the payload on some Node versions.
    const depth = 5_000;
    const body = `{"answer":${'{"nested":'.repeat(depth)}"leaf"${'}'.repeat(depth)},"durationSeconds":3}`;

    const response = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'deep-answer-key-01',
    )
      .set('Content-Type', 'application/json')
      .send(body)
      .expect(400);
    expect(response.body).toMatchObject({
      success: false,
      error: { message: 'Payload exceeds maximum nesting depth of 32.' },
    });

    // Between the edge bound and the canonical-JSON bound the request reaches
    // the idempotency hash, which rejects it just as clearly.
    let mildlyNested: unknown = 'leaf';
    for (let level = 0; level < 20; level += 1) {
      mildlyNested = { nested: mildlyNested };
    }
    const nestedResponse = await post(
      `/learning/exercises/${mcqId}/attempts`,
      'deep-answer-key-03',
    )
      .send({ answer: mildlyNested, durationSeconds: 3 })
      .expect(400);
    expect(nestedResponse.body).toMatchObject({
      success: false,
      error: { message: 'Payload exceeds maximum nesting depth of 16.' },
    });

    // The request left no activity behind and the process still serves traffic.
    await expect(
      prisma.learningEvent.count({
        where: { userId, idempotencyKey: 'deep-answer-key-01' },
      }),
    ).resolves.toBe(0);
    await get('/progress/lessons').expect(200);
  });

  it('22. scores matching from the replayed move log and keeps mistakes server-side', async () => {
    await completePreviousReadyLesson(prisma, userId, matchingLessonId);
    await post(
      `/learning/lessons/${matchingLessonId}/start`,
      'matching-start-01',
    )
      .send({})
      .expect(201);
    const activity = await get(
      `/learning/lessons/${matchingLessonId}/activity`,
    ).expect(200);
    expect(activity.body.data.standaloneExercises).toEqual([
      expect.objectContaining({
        id: matchingId,
        type: 'matching',
        content: {
          pairs: [
            { id: 'p1', left: '家', leftReading: 'jiā', right: 'nhà' },
            { id: 'p2', left: '爸爸', right: 'bố' },
            { id: 'p3', left: '妈妈', right: 'mẹ' },
          ],
        },
        latestAttempt: null,
      }),
    ]);

    const move = (leftId: string, rightId: string) => ({ leftId, rightId });
    const broken = await post(
      `/learning/exercises/${matchingId}/attempts`,
      'matching-attempt-00',
    )
      .send({ answer: { moves: [move('p1', 'p1')] }, durationSeconds: 4 })
      .expect(400);
    expect(broken.body.success).toBe(false);
    await expect(
      prisma.lessonExerciseAttempt.count({
        where: { userId, exerciseId: matchingId },
      }),
    ).resolves.toBe(0);

    const oneMistake = await post(
      `/learning/exercises/${matchingId}/attempts`,
      'matching-attempt-01',
    )
      .send({
        answer: {
          moves: [
            move('p1', 'p2'),
            move('p1', 'p1'),
            move('p2', 'p2'),
            move('p3', 'p3'),
          ],
        },
        durationSeconds: 9,
      })
      .expect(201);
    expect(oneMistake.body.data).toMatchObject({
      exerciseId: matchingId,
      attemptNumber: 1,
      isCorrect: false,
      score: 0,
    });
    expect(oneMistake.body.data).not.toHaveProperty('mistakes');
    const stored = await prisma.lessonExerciseAttempt.findUniqueOrThrow({
      where: { id: oneMistake.body.data.attemptId as number },
      select: { detailJson: true, score: true },
    });
    expect(stored.score).toBe(0);
    expect(stored.detailJson).toMatchObject({ mistakes: 1 });
    expect(
      typeof (stored.detailJson as { requestHash: unknown }).requestHash,
    ).toBe('string');

    const perfect = await post(
      `/learning/exercises/${matchingId}/attempts`,
      'matching-attempt-02',
    )
      .send({
        answer: {
          moves: [move('p3', 'p3'), move('p1', 'p1'), move('p2', 'p2')],
        },
        durationSeconds: 5,
      })
      .expect(201);
    expect(perfect.body.data).toMatchObject({
      attemptNumber: 2,
      isCorrect: true,
      score: 100,
    });

    const after = await get(
      `/learning/lessons/${matchingLessonId}/activity`,
    ).expect(200);
    const latest = after.body.data.standaloneExercises[0].latestAttempt;
    expect(latest).toMatchObject({
      attemptNumber: 2,
      isCorrect: true,
      score: 100,
    });
    expect(latest).not.toHaveProperty('mistakes');
    expect(JSON.stringify(after.body)).not.toContain('detailJson');
  });

  function post(path: string, key?: string) {
    const builder = request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('Authorization', `Bearer ${userToken}`);
    return key ? builder.set('Idempotency-Key', key) : builder;
  }

  function get(path: string) {
    return request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${userToken}`);
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `${label}-${suffix}@example.com`,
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

function hasForbiddenResponseKey(value: unknown): boolean {
  const forbidden = new Set([
    'answer',
    'authoritativeAnswer',
    'contentSnapshot',
    'detailJson',
    'userId',
  ]);
  if (Array.isArray(value)) return value.some(hasForbiddenResponseKey);
  if (value === null || typeof value !== 'object') return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, child]) => forbidden.has(key) || hasForbiddenResponseKey(child),
  );
}
