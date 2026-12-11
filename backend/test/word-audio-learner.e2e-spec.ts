/// <reference types="jest" />

import { createHash, randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { InMemoryObjectStorageAdapter } from '../src/infrastructure/storage/in-memory-object-storage.adapter';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M2.13c2 — `Word.audioId` reaches learners in the dictionary detail and the
 * lesson words, through the existing grant route `GET /media/:id/access`.
 * M2.13d — the key-text audio of a `dialogue` block, on the four topic routes.
 * Synthetic lesson of this suite at a random high orderIndex of HSK7_9;
 * audio bytes are self-made, never seeddata. `afterAll` archives and deletes.
 */
describe('Word audio for learners (M2.13c2) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: InMemoryObjectStorageAdapter;
  let token: string;
  let lessonId: number;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const audio = Buffer.from(`ID3-m213c2-${suffix}`);
  const wordIds: Record<string, number> = {};
  const mediaIds: Record<string, number> = {};

  async function audioMedia(
    label: string,
    state: 'ready' | 'processing' | 'deleted',
  ): Promise<number> {
    const key = `media/m213c2/${label}-${randomUUID()}.mp3`;
    const checksum = createHash('sha256').update(audio).digest('hex');
    await storage.putPrivateObject({
      key,
      body: audio,
      contentType: 'audio/mpeg',
      checksum,
    });
    return (
      await prisma.media.create({
        data: {
          url: `urn:hsk:test:m213c2-${label}-${randomUUID()}`,
          type: 'audio',
          mimeType: 'audio/mpeg',
          size: audio.length,
          duration: 2,
          storageProvider: storage.provider,
          storageKey: key,
          checksum,
          processingStatus: state === 'processing' ? 'processing' : 'ready',
          ...(state === 'deleted' ? { deletedAt: new Date() } : {}),
        },
        select: { id: true },
      })
    ).id;
  }

  const dialogue = (audioMediaId: number) => ({
    type: 'dialogue',
    lines: [{ speaker: 'A', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'chào' }],
    audioMediaId,
  });

  async function word(
    label: string,
    audioId: number | null,
    status: 'published' | 'draft' = 'published',
  ): Promise<number> {
    const created = await prisma.word.create({
      data: {
        hanzi: `測${label}`,
        pinyin: `ce${label}${suffix}`,
        pinyinNormalized: `ce${label}${suffix}`,
        status,
        publishedAt: status === 'published' ? new Date() : null,
        audioId,
        meanings: { create: { meaningOrder: 1, meaningVi: `nghĩa ${label}` } },
      },
      select: { id: true },
    });
    return created.id;
  }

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
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    storage = app.get(InMemoryObjectStorageAdapter);

    mediaIds.ready = await audioMedia('ready', 'ready');
    mediaIds.processing = await audioMedia('processing', 'processing');
    mediaIds.deleted = await audioMedia('deleted', 'deleted');
    mediaIds.draftOnly = await audioMedia('draft', 'ready');
    mediaIds.keyReady = await audioMedia('key-ready', 'ready');
    mediaIds.keyProcessing = await audioMedia('key-processing', 'processing');
    mediaIds.keyDraftTopic = await audioMedia('key-draft', 'ready');
    wordIds.ready = await word('a', mediaIds.ready);
    wordIds.processing = await word('b', mediaIds.processing);
    wordIds.deleted = await word('c', mediaIds.deleted);
    wordIds.none = await word('d', null);
    wordIds.draft = await word('e', mediaIds.draftOnly, 'draft');

    const level = await prisma.level.upsert({
      where: { code: 'HSK7_9' },
      update: { status: 'published', deletedAt: null },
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
    lessonId = (
      await prisma.lesson.create({
        data: {
          levelId: level.id,
          title: `M2.13c2 ${suffix}`,
          slug: `m213c2-${suffix}`,
          orderIndex: 70_000 + Math.floor(Math.random() * 20_000),
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: [
              {
                title: 'Từ vựng',
                content: [{ type: 'vocabulary_list', value: 'lesson_words' }],
                orderIndex: 1,
                status: 'published',
                publishedAt: new Date(),
              },
              // M2.13d: audio cả bài khoá trên block `dialogue`.
              {
                title: 'Bài khoá',
                type: 'key_text',
                content: [
                  dialogue(mediaIds.keyReady),
                  dialogue(mediaIds.keyProcessing),
                ],
                orderIndex: 2,
                status: 'published',
                publishedAt: new Date(),
              },
              {
                title: 'Bài khoá nháp',
                type: 'key_text',
                content: [dialogue(mediaIds.keyDraftTopic)],
                orderIndex: 3,
                status: 'draft',
              },
            ],
          },
        },
        select: { id: true },
      })
    ).id;
    for (const [index, key] of [
      'ready',
      'processing',
      'deleted',
      'none',
    ].entries()) {
      await prisma.lessonWord.create({
        data: { lessonId, wordId: wordIds[key], orderIndex: index },
      });
    }

    const registered = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `m213c2-learner-${suffix}@example.com`,
        password: 'StrongPassword123!',
        name: 'M2.13c2 learner',
      })
      .expect(201);
    token = registered.body.data.accessToken as string;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        if (lessonId !== undefined) {
          await prisma.lesson.update({
            where: { id: lessonId },
            data: { status: 'archived', deletedAt: new Date() },
          });
        }
        await prisma.word.deleteMany({
          where: { id: { in: Object.values(wordIds) } },
        });
      }
    } finally {
      await app?.close();
    }
  });

  const get = (path: string) =>
    request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

  it('W1. the dictionary detail returns ready Word audio, else null', async () => {
    const ready = await get(`/dictionary/words/${wordIds.ready}`).expect(200);
    expect(ready.body.data.audio).toEqual({
      mediaId: mediaIds.ready,
      mimeType: 'audio/mpeg',
      duration: 2,
    });
    expect(JSON.stringify(ready.body)).not.toMatch(/storageKey|media\/m213c2/u);
    for (const key of ['processing', 'deleted', 'none']) {
      const body = (await get(`/dictionary/words/${wordIds[key]}`).expect(200))
        .body;
      expect(body.data.audio).toBeNull();
    }
  });

  it('W2. the lesson words carry the same audio rule', async () => {
    const response = await get(`/learning/lessons/${lessonId}`).expect(200);
    const byId = new Map<number, unknown>(
      (response.body.data.words as Array<{ id: number; audio: unknown }>).map(
        (row) => [row.id, row.audio],
      ),
    );
    expect(byId.get(wordIds.ready)).toEqual({
      mediaId: mediaIds.ready,
      mimeType: 'audio/mpeg',
      duration: 2,
    });
    expect(byId.get(wordIds.processing)).toBeNull();
    expect(byId.get(wordIds.deleted)).toBeNull();
    expect(byId.get(wordIds.none)).toBeNull();
    expect(JSON.stringify(response.body)).not.toMatch(
      /storageKey|media\/m213c2/u,
    );
  });

  it('W3. a learner gets a signed grant for public Word audio only', async () => {
    const grant = await get(`/media/${mediaIds.ready}/access`).expect(200);
    expect(grant.body.data.url).toMatch(
      new RegExp(
        `^/api/v1/media/${String(mediaIds.ready)}/content\\?expires=\\d+&signature=`,
        'u',
      ),
    );
    await get(`/media/${mediaIds.draftOnly}/access`).expect(403);
    await get(`/media/${mediaIds.processing}/access`).expect(404);
    await get(`/media/${mediaIds.deleted}/access`).expect(404);
  });
  it('W4. the four topic routes project dialogue audio, never the raw id', async () => {
    const expected = [
      {
        type: 'dialogue',
        lines: [{ speaker: 'A', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'chào' }],
        audio: {
          mediaId: mediaIds.keyReady,
          mimeType: 'audio/mpeg',
          duration: 2,
        },
      },
      {
        type: 'dialogue',
        lines: [{ speaker: 'A', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'chào' }],
        audio: null,
      },
    ];
    const keyText = (topics: Array<{ title: string; content: unknown }>) =>
      topics.find((topic) => topic.title === 'Bài khoá')?.content;
    const detail = await get(`/learning/lessons/${lessonId}`).expect(200);
    const activity = await get(`/learning/lessons/${lessonId}/activity`).expect(
      200,
    );
    const learningTopics = await get(
      `/learning/topics?lessonId=${lessonId}`,
    ).expect(200);
    const topics = await get(`/topics?lessonId=${lessonId}`).expect(200);
    for (const [route, list] of [
      ['lesson detail', detail.body.data.topics],
      ['activity', activity.body.data.topics],
      ['/learning/topics', learningTopics.body.data],
      ['/topics', topics.body.data],
    ] as const) {
      expect({ route, content: keyText(list) }).toEqual({
        route,
        content: expected,
      });
      expect(JSON.stringify(list)).not.toMatch(/audioMediaId|Bài khoá nháp/u);
    }
  });

  it('W5. a learner gets a grant for the key text of a published topic only', async () => {
    const grant = await get(`/media/${mediaIds.keyReady}/access`).expect(200);
    expect(grant.body.data.url).toMatch(
      new RegExp(`^/api/v1/media/${String(mediaIds.keyReady)}/content\\?`, 'u'),
    );
    await get(`/media/${mediaIds.keyDraftTopic}/access`).expect(403);
    await get(`/media/${mediaIds.keyProcessing}/access`).expect(404);
  });
  describe('lessons without a Level (M2.13d Pha 3, ADR-009)', () => {
    const courseIds: number[] = [];
    const courseLessonIds: number[] = [];
    /** Units W10/W11 add to HSK3_TOPIC, and the switch it had (GĐ5-CLOSE F5). */
    const topicUnitIds: number[] = [];
    let topicKeyTextVisible: boolean | undefined;

    /**
     * GĐ5-CLOSE F5: one live topic course, so a test that needs a topic lesson
     * (a lesson with a Level) adds its own unit to HSK3_TOPIC.
     */
    async function topicUnit(levelId: number, title: string) {
      const course = await prisma.course.upsert({
        where: { code: 'HSK3_TOPIC' },
        update: {},
        create: {
          code: 'HSK3_TOPIC',
          kind: 'topic',
          curriculumVersion: 'HSK_3_0',
          title: 'Chủ đề HSK 3.0',
          orderIndex: 700_000 + Math.floor(Math.random() * 90_000),
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true, updatedAt: true, keyTextVisible: true },
      });
      topicKeyTextVisible ??= course.keyTextVisible;
      const unit = await prisma.courseUnit.create({
        data: {
          courseId: course.id,
          orderIndex: 900_000 + Math.floor(Math.random() * 90_000),
          title,
          levelId,
          status: 'published',
        },
        select: { id: true },
      });
      topicUnitIds.push(unit.id);
      return { course, unit };
    }
    const courseWordIds: number[] = [];
    const media: Record<
      string,
      {
        key: number;
        word: number;
        exercise: number;
        cover: number;
        wordImage: number;
      }
    > = {};
    // A 1x1 PNG: grants check type and MIME only, never decode the image.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
      'base64',
    );
    async function imageMedia(label: string): Promise<number> {
      const key = `media/m213e/${label}-${randomUUID()}.png`;
      const checksum = createHash('sha256').update(png).digest('hex');
      await storage.putPrivateObject({
        key,
        body: png,
        contentType: 'image/png',
        checksum,
      });
      return (
        await prisma.media.create({
          data: {
            url: `urn:hsk:test:m213e-${label}-${randomUUID()}`,
            type: 'image',
            mimeType: 'image/png',
            size: png.length,
            storageProvider: storage.provider,
            storageKey: key,
            checksum,
            processingStatus: 'ready',
          },
          select: { id: true },
        })
      ).id;
    }

    async function courseLesson(
      label: string,
      courseStatus: 'published' | 'draft',
      unitDeleted: boolean,
    ) {
      const key = await audioMedia(`course-key-${label}`, 'ready');
      const wordAudio = await audioMedia(`course-word-${label}`, 'ready');
      const exercise = await audioMedia(`course-exercise-${label}`, 'ready');
      const cover = await imageMedia(`course-cover-${label}`);
      const wordImage = await imageMedia(`course-word-image-${label}`);
      media[label] = { key, word: wordAudio, exercise, cover, wordImage };
      const course = await prisma.course.create({
        data: {
          code: `M213D_${label.toUpperCase()}_${suffix.replace(/\D/gu, '')}`,
          kind: 'textbook',
          curriculumVersion: 'HSK_2_0',
          title: `M2.13d ${label}`,
          orderIndex: 700_000 + Math.floor(Math.random() * 90_000),
          status: courseStatus,
          publishedAt: courseStatus === 'published' ? new Date() : null,
        },
        select: { id: true },
      });
      courseIds.push(course.id);
      const unit = await prisma.courseUnit.create({
        data: {
          courseId: course.id,
          orderIndex: 1,
          title: `Unit ${label}`,
          gradeNumber: 1,
          status: 'published',
          ...(unitDeleted ? { deletedAt: new Date() } : {}),
        },
        select: { id: true },
      });
      // isPure false: only the lesson link can grant this Word's audio.
      const wordId = (
        await prisma.word.create({
          data: {
            hanzi: `課${label}`,
            pinyin: `ke${label}${suffix}`,
            pinyinNormalized: `ke${label}${suffix}`,
            status: 'published',
            publishedAt: new Date(),
            isPure: false,
            audioId: wordAudio,
            imageId: wordImage,
            meanings: {
              create: { meaningOrder: 1, meaningVi: `nghĩa ${label}` },
            },
          },
          select: { id: true },
        })
      ).id;
      courseWordIds.push(wordId);
      const lesson = await prisma.lesson.create({
        data: {
          courseUnitId: unit.id,
          levelId: null,
          title: `M2.13d course ${label}`,
          slug: `m213d-course-${label}-${suffix}`,
          orderIndex: 1,
          status: 'published',
          publishedAt: new Date(),
          coverImageId: cover,
          exercises: {
            create: {
              mediaId: exercise,
              type: 'listening_choice',
              prompt: 'Chọn từ bạn nghe',
              content: {
                options: [
                  { id: 'a', text: '你好' },
                  { id: 'b', text: '再见' },
                ],
              },
              answer: { optionId: 'a' },
              orderIndex: 1,
              status: 'published',
              publishedAt: new Date(),
            },
          },
          topics: {
            create: {
              title: 'Bài khoá',
              type: 'key_text',
              content: [dialogue(key)],
              orderIndex: 1,
              status: 'published',
              publishedAt: new Date(),
            },
          },
          lessonWords: { create: { wordId, orderIndex: 0 } },
        },
        select: { id: true },
      });
      courseLessonIds.push(lesson.id);
      return lesson.id;
    }

    let readyLessonId: number;
    beforeAll(async () => {
      readyLessonId = await courseLesson('ready', 'published', false);
      await courseLesson('draftcourse', 'draft', false);
      await courseLesson('deletedunit', 'published', true);
    });

    afterAll(async () => {
      await prisma.lesson.updateMany({
        where: { id: { in: courseLessonIds } },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await prisma.course.updateMany({
        where: { id: { in: courseIds } },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await prisma.courseUnit.updateMany({
        where: { id: { in: topicUnitIds } },
        data: { status: 'archived', deletedAt: new Date() },
      });
      if (topicKeyTextVisible !== undefined) {
        await prisma.course.update({
          where: { code: 'HSK3_TOPIC' },
          data: { keyTextVisible: topicKeyTextVisible },
        });
      }
      await prisma.lessonExercise.updateMany({
        where: { lessonId: { in: courseLessonIds } },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await prisma.word.deleteMany({ where: { id: { in: courseWordIds } } });
    });

    it('W6. a ready course lesson projects audio and grants both key-text and word audio', async () => {
      const detail = await get(`/learning/lessons/${readyLessonId}`).expect(
        200,
      );
      expect(detail.body.data.topics[0].content[0].audio).toMatchObject({
        mediaId: media.ready.key,
      });
      expect(detail.body.data.words[0].audio).toMatchObject({
        mediaId: media.ready.word,
      });
      await get(`/media/${media.ready.key}/access`).expect(200);
      await get(`/media/${media.ready.word}/access`).expect(200);
    });

    it('W7. a draft course or a deleted unit grants neither', async () => {
      for (const label of ['draftcourse', 'deletedunit']) {
        await get(`/media/${media[label].key}/access`).expect(403);
        await get(`/media/${media[label].word}/access`).expect(403);
      }
    });

    it('W8. a ready course lesson grants its exercise audio, cover and word image (M2.13e)', async () => {
      const detail = await get(`/learning/lessons/${readyLessonId}`).expect(
        200,
      );
      expect(detail.body.data.coverImage).toMatchObject({
        id: media.ready.cover,
      });
      expect(detail.body.data.words[0].image).toMatchObject({
        id: media.ready.wordImage,
      });
      for (const id of [
        media.ready.exercise,
        media.ready.cover,
        media.ready.wordImage,
      ]) {
        await get(`/media/${id}/access`).expect(200);
      }
    });

    it('W9. a draft course or a deleted unit grants none of them (M2.13e)', async () => {
      for (const label of ['draftcourse', 'deletedunit']) {
        for (const id of [
          media[label].exercise,
          media[label].cover,
          media[label].wordImage,
        ]) {
          await get(`/media/${id}/access`).expect(403);
        }
      }
    });

    it('W10. keyTextVisible=false hides the key text from the four topic routes, activity, exercises and the grant; true restores them (Q363)', async () => {
      const hiddenKey = await audioMedia('course-key-switch', 'ready');
      const switchLevel = await prisma.level.findUniqueOrThrow({
        where: { code: 'HSK7_9' },
        select: { id: true },
      });
      // A topic course: its lesson keeps a Level, so the two topic lists
      // that require a Level (A.4) see it too.
      const { course, unit } = await topicUnit(switchLevel.id, 'Unit switch');
      const lesson = await prisma.lesson.create({
        data: {
          courseUnitId: unit.id,
          levelId: switchLevel.id,
          title: 'M2.12c switch lesson',
          slug: `m212c-switch-${suffix}`,
          orderIndex: 90_000 + Math.floor(Math.random() * 9_000),
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: [
              {
                title: 'Từ vựng',
                content: [{ type: 'text', value: 'còn hiện' }],
                orderIndex: 1,
                status: 'published',
                publishedAt: new Date(),
              },
              {
                title: 'Bài khoá',
                type: 'key_text',
                content: [dialogue(hiddenKey)],
                orderIndex: 2,
                status: 'published',
                publishedAt: new Date(),
              },
            ],
          },
        },
        select: { id: true, topics: { select: { id: true, type: true } } },
      });
      courseLessonIds.push(lesson.id);
      const keyTopic = lesson.topics.find((t) => t.type === 'key_text');
      if (!keyTopic) throw new Error('fixture lost its key_text topic');
      const keyTopicId = keyTopic.id;
      const keyExercise = await prisma.lessonExercise.create({
        select: { id: true },
        data: {
          lessonId: lesson.id,
          topicId: keyTopicId,
          type: 'mcq',
          prompt: 'Câu của bài khoá',
          content: {
            options: [
              { id: 'a', text: '你好' },
              { id: 'b', text: '再见' },
            ],
          },
          answer: { optionId: 'a' },
          orderIndex: 1,
          status: 'published',
          publishedAt: new Date(),
        },
      });

      // CMS admin toggles the switch exactly as cms-course-authoring [K5].
      const adminEmail = `m212c-admin-${suffix}@example.com`;
      const adminUser = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: adminEmail,
          password: 'StrongPassword123!',
          name: 'M2.12c admin',
        })
        .expect(201);
      await prisma.user.update({
        where: { id: adminUser.body.data.user.id as number },
        data: { role: 'admin' },
      });
      const adminToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: adminEmail, password: 'StrongPassword123!' })
          .expect(201)
      ).body.data.accessToken as string;
      let updatedAt = course.updatedAt.toISOString();
      const setVisible = async (keyTextVisible: boolean) => {
        const res = await request(app.getHttpServer())
          .patch(`/api/v1/admin/cms/courses/${course.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ expectedUpdatedAt: updatedAt, keyTextVisible })
          .expect(200);
        expect(res.body.data.keyTextVisible).toBe(keyTextVisible);
        updatedAt = res.body.data.updatedAt as string;
      };

      const observe = async () => {
        const detail = await get(`/learning/lessons/${lesson.id}`).expect(200);
        const activity = await get(
          `/learning/lessons/${lesson.id}/activity`,
        ).expect(200);
        const learningTopics = await get(
          `/learning/topics?lessonId=${lesson.id}`,
        ).expect(200);
        const topics = await get(`/topics?lessonId=${lesson.id}`).expect(200);
        const titles = (list: Array<{ title: string }>) =>
          list.map((topic) => topic.title);
        return {
          routes: {
            detail: titles(detail.body.data.topics),
            activity: titles(activity.body.data.topics),
            learningTopics: titles(learningTopics.body.data),
            topics: titles(topics.body.data),
          },
          exercises: (
            detail.body.data.exercises as Array<{ prompt: string }>
          ).map((exercise) => exercise.prompt),
        };
      };
      const both = ['Từ vựng', 'Bài khoá'];
      const vocabOnly = ['Từ vựng'];

      expect(await observe()).toEqual({
        routes: {
          detail: both,
          activity: both,
          learningTopics: both,
          topics: both,
        },
        exercises: ['Câu của bài khoá'],
      });
      await get(`/media/${hiddenKey}/access`).expect(200);

      await setVisible(false);
      expect(await observe()).toEqual({
        routes: {
          detail: vocabOnly,
          activity: vocabOnly,
          learningTopics: vocabOnly,
          topics: vocabOnly,
        },
        exercises: [],
      });
      await get(`/media/${hiddenKey}/access`).expect(403);
      await request(app.getHttpServer())
        .post(`/api/v1/learning/topics/${keyTopicId}/start`)
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', `m212c-topic-${suffix}`)
        .send({})
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/learning/exercises/${keyExercise.id}/attempts`)
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', `m212c-attempt-${suffix}`)
        .send({ answer: { optionId: 'a' } })
        .expect(404);
      // D1: a lesson of another course keeps its key text (GĐ5-CLOSE F5:
      // HSK3_TOPIC is the one topic course, so the other one is a textbook).
      const otherLesson = await get(
        `/learning/lessons/${readyLessonId}`,
      ).expect(200);
      expect(
        (otherLesson.body.data.topics as Array<{ title: string }>).map(
          (topic) => topic.title,
        ),
      ).toContain('Bài khoá');
      await get(`/media/${media.ready.key}/access`).expect(200);

      await setVisible(true);
      expect((await observe()).routes.detail).toEqual(both);
      expect((await observe()).exercises).toEqual(['Câu của bài khoá']);
      await get(`/media/${hiddenKey}/access`).expect(200);
    });

    it('W11. a paragraph text block of key_text projects audio on the four topic routes and grants it; hidden key text or another topic type does not (M2.13g, Q366)', async () => {
      const paragraphKey = await audioMedia('course-key-paragraph', 'ready');
      const grammarText = await audioMedia('course-grammar-text', 'ready');
      const level = await prisma.level.findUniqueOrThrow({
        where: { code: 'HSK7_9' },
        select: { id: true },
      });
      const { course, unit } = await topicUnit(level.id, 'Unit paragraph');
      const paragraph = {
        type: 'text',
        value: '他每天跑步。\nTā měitiān pǎobù.\nAnh ấy chạy bộ mỗi ngày.',
      };
      const lesson = await prisma.lesson.create({
        data: {
          courseUnitId: unit.id,
          levelId: level.id,
          title: 'M2.13g paragraph lesson',
          slug: `m213g-paragraph-${suffix}`,
          orderIndex: 95_000 + Math.floor(Math.random() * 4_000),
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: [
              {
                title: 'Ngữ pháp',
                type: 'grammar',
                // Written past the CMS rule: a text block outside key_text.
                content: [{ ...paragraph, audioMediaId: grammarText }],
                orderIndex: 1,
                status: 'published',
                publishedAt: new Date(),
              },
              {
                title: 'Bài khoá',
                type: 'key_text',
                content: [
                  { ...paragraph, audioMediaId: paragraphKey },
                  { type: 'text', value: '第二句。\ndì èr jù\ncâu hai' },
                ],
                orderIndex: 2,
                status: 'published',
                publishedAt: new Date(),
              },
            ],
          },
        },
        select: { id: true },
      });
      courseLessonIds.push(lesson.id);

      const keyContent = (list: Array<{ title: string; content: unknown }>) =>
        list.find((topic) => topic.title === 'Bài khoá')?.content;
      const expected = [
        {
          ...paragraph,
          audio: { mediaId: paragraphKey, mimeType: 'audio/mpeg', duration: 2 },
        },
        { type: 'text', value: '第二句。\ndì èr jù\ncâu hai' },
      ];
      const routes = [
        (await get(`/learning/lessons/${lesson.id}`).expect(200)).body.data
          .topics,
        (await get(`/learning/lessons/${lesson.id}/activity`).expect(200)).body
          .data.topics,
        (await get(`/learning/topics?lessonId=${lesson.id}`).expect(200)).body
          .data,
        (await get(`/topics?lessonId=${lesson.id}`).expect(200)).body.data,
      ] as Array<Array<{ title: string; content: unknown }>>;
      for (const list of routes) {
        expect(keyContent(list)).toEqual(expected);
        // A text block outside key_text gets no `audio` and loses its id.
        expect(
          list.find((topic) => topic.title === 'Ngữ pháp')?.content,
        ).toEqual([paragraph]);
        expect(JSON.stringify(list)).not.toContain('audioMediaId');
      }
      await get(`/media/${paragraphKey}/access`).expect(200);
      await get(`/media/${grammarText}/access`).expect(403);

      await prisma.course.update({
        where: { id: course.id },
        data: { keyTextVisible: false },
      });
      await get(`/media/${paragraphKey}/access`).expect(403);
    });
  });
});
