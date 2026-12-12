/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.7 Pha 3a (R9, Q455, Q-G9): the dictation exercise end to end. The
 * transcript and pinyin never reach the learner before a wrong attempt; a
 * tone mismatch in pinyin mode is wrong and flagged; the audio is granted
 * like listening audio; the CMS import takes dictation rows.
 */
describe('Lesson dictation (M3.7) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const TRANSCRIPT = '我想买这件红色的衣服。';
  const PINYIN_TEXT = '你们好';
  const PINYIN = 'nǐ men hǎo';

  let lessonId: number;
  let audioId: number;
  let hanziId: number;
  let pinyinId: number;
  let dataSourceId: number;
  let learner: { token: string; userId: number };
  let adminToken: string;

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
    lessonId = (
      await prisma.lesson.create({
        data: {
          levelId: level.id,
          title: `Dictation lesson ${suffix}`,
          orderIndex: 700_000 + Math.floor(Math.random() * 90_000),
          slug: `dictation-${suffix}`,
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: {
              title: 'Topic',
              content: [{ type: 'text', value: 'M3.7' }],
              orderIndex: 1,
              status: 'published',
              publishedAt: new Date(),
            },
          },
        },
        select: { id: true },
      })
    ).id;
    audioId = (
      await prisma.media.create({
        data: {
          url: `https://cdn.example.test/dictation-${suffix}.mp3`,
          type: 'audio',
          mimeType: 'audio/mpeg',
          duration: 4,
          processingStatus: 'ready',
          // The e2e storage adapter is in memory; access checks the provider and size.
          storageProvider: 'memory-test',
          size: 4096,
          storageKey: `private/dictation-${suffix}.mp3`,
          checksum: `dictation-${suffix}`,
          metadata: { privateOrigin: true },
        },
        select: { id: true },
      })
    ).id;
    hanziId = await createDictation(
      'hanzi',
      { acceptedTexts: [TRANSCRIPT] },
      1,
    );
    pinyinId = await createDictation(
      'pinyin',
      { acceptedTexts: [PINYIN_TEXT], pinyin: PINYIN },
      2,
    );
    dataSourceId = (
      await prisma.dataSource.create({
        data: {
          code: `DICTATION_IMPORT_${suffix}`,
          name: `Dictation import ${suffix}`,
          version: 'v1',
          license: 'test-only',
        },
        select: { id: true },
      })
    ).id;

    learner = await register('learner');
    const admin = await register('admin');
    await prisma.user.update({
      where: { id: admin.userId },
      data: { role: 'admin' },
    });
    adminToken = await login(`dictation-admin-${suffix}@example.com`);

    // Started directly: other suites' ready HSK7_9 lessons come before this one,
    // so the path unlock rule (not under test here) would refuse a fresh start.
    await prisma.progress.create({
      data: {
        userId: learner.userId,
        lessonId,
        status: 'learning',
        startedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    try {
      if (prisma && lessonId) {
        const now = new Date();
        await prisma.lessonExercise.updateMany({
          where: { lessonId },
          data: { status: 'archived', deletedAt: now },
        });
        await prisma.lesson.update({
          where: { id: lessonId },
          data: { status: 'archived', deletedAt: now },
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('serves the exercise with its audio and input mode, never the answer', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/learning/lessons/${lessonId}`)
      .expect(200);
    const exercises = res.body.data.exercises as Array<{
      id: number;
      type: string;
      content: unknown;
      media: { id: number } | null;
    }>;
    expect(exercises.find((e) => e.id === hanziId)).toMatchObject({
      type: 'dictation',
      content: { inputMode: 'hanzi' },
      media: { id: audioId, type: 'audio' },
    });
    expect(exercises.find((e) => e.id === pinyinId)).toMatchObject({
      content: { inputMode: 'pinyin' },
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain(TRANSCRIPT);
    expect(raw).not.toContain(PINYIN_TEXT);
    expect(raw).not.toContain(PINYIN);
  });

  it('grants the dictation audio to a learner', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/media/${audioId}/access`)
      .set('Authorization', `Bearer ${learner.token}`)
      .expect(200);
  });

  it('marks a hanzi sentence right without punctuation or spaces', async () => {
    const res = await attempt(hanziId, '我想买 这件红色的衣服', 'h-right');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ isCorrect: true, score: 100 });
    expect(res.body.data).not.toHaveProperty('correctAnswer');
    expect(res.body.data).not.toHaveProperty('toneMismatch');
  });

  it('reveals the sentence only after a wrong hanzi answer', async () => {
    const res = await attempt(hanziId, '我想买那件红色的衣服', 'h-wrong');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      isCorrect: false,
      correctAnswer: {
        acceptedTexts: [TRANSCRIPT],
        caseSensitive: false,
        pinyin: null,
      },
    });
    expect(res.body.data).not.toHaveProperty('toneMismatch');
  });

  it('accepts tolerant pinyin (numbers, case, no spaces, neutral tone)', async () => {
    const res = await attempt(pinyinId, 'Ni3men5hao3', 'p-right');
    expect(res.body.data).toMatchObject({ isCorrect: true });
  });

  it('marks right syllables with a wrong tone as wrong and flags it, also on replay', async () => {
    const first = await attempt(pinyinId, 'ni1 men hao1', 'p-tone');
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      isCorrect: false,
      score: 0,
      toneMismatch: true,
      correctAnswer: {
        acceptedTexts: [PINYIN_TEXT],
        caseSensitive: false,
        pinyin: PINYIN,
      },
    });
    const replay = await attempt(pinyinId, 'ni1 men hao1', 'p-tone');
    expect(replay.body.data).toEqual(first.body.data);

    const listed = await request(app.getHttpServer())
      .get(`/api/v1/learning/exercises/${pinyinId}/attempts`)
      .set('Authorization', `Bearer ${learner.token}`)
      .expect(200);
    const replayed = (
      listed.body.data as Array<{ attemptId: number; toneMismatch?: true }>
    ).find((row) => row.attemptId === first.body.data.attemptId);
    expect(replayed?.toneMismatch).toBe(true);
  });

  it('marks wrong syllables wrong without the tone flag', async () => {
    const res = await attempt(pinyinId, 'ni3 men5 hai3', 'p-wrong');
    expect(res.body.data).toMatchObject({ isCorrect: false });
    expect(res.body.data).not.toHaveProperty('toneMismatch');
  });

  it('rejects hanzi typed in pinyin mode and overlong answers with 400', async () => {
    expect((await attempt(pinyinId, '你们好', 'p-han')).status).toBe(400);
    expect((await attempt(hanziId, '我'.repeat(513), 'h-long')).status).toBe(
      400,
    );
  });

  it('imports dictation rows through preview and commit, idempotently', async () => {
    const payload = {
      dataSourceId,
      fileName: `dictation-${suffix}.json`,
      rows: [
        {
          sourceKey: `dictation-row-${suffix}`,
          lessonId,
          topicId: null,
          type: 'dictation',
          prompt: 'Nghe và chép lại câu bạn nghe được.',
          content: { inputMode: 'pinyin' },
          answer: { acceptedTexts: ['你好'], pinyin: 'nǐ hǎo' },
          explanation: null,
          mediaId: audioId,
          orderIndex: 10,
        },
      ],
    };
    const previewed = await request(app.getHttpServer())
      .post('/api/v1/admin/cms/exercise-imports/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload)
      .expect(201);
    expect(previewed.body.data).toMatchObject({
      totalRows: 1,
      validRows: 1,
      invalidRows: 0,
    });
    const previewHash = previewed.body.data.previewHash as string;
    const commit = () =>
      request(app.getHttpServer())
        .post('/api/v1/admin/cms/exercise-imports')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', `dictation-import-${suffix}`.slice(0, 120))
        .send({ ...payload, previewHash });
    const first = await commit().expect(201);
    expect(first.body.data).toMatchObject({
      idempotent: false,
      importedRows: 1,
      exercises: [expect.objectContaining({ status: 'draft' })],
    });
    const again = await commit();
    expect(again.body.data).toMatchObject({
      idempotent: true,
      importedRows: 1,
    });
    expect(
      await prisma.lessonExercise.count({
        where: { dataSourceId, type: 'dictation' },
      }),
    ).toBe(1);

    const broken = await request(app.getHttpServer())
      .post('/api/v1/admin/cms/exercise-imports/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...payload,
        rows: [
          {
            ...payload.rows[0],
            sourceKey: `dictation-broken-${suffix}`,
            answer: { acceptedTexts: ['你好'], pinyin: 'ni3' },
          },
        ],
      })
      .expect(201);
    expect(broken.body.data).toMatchObject({
      validRows: 0,
      errors: [expect.objectContaining({ path: 'answer.pinyin' })],
    });
  });

  function attempt(exerciseId: number, text: string, key: string) {
    return request(app.getHttpServer())
      .post(`/api/v1/learning/exercises/${exerciseId}/attempts`)
      .set('Authorization', `Bearer ${learner.token}`)
      .set('Idempotency-Key', `dict-${key}-${suffix}`.slice(0, 120))
      .send({ answer: { text } });
  }

  async function createDictation(
    inputMode: 'hanzi' | 'pinyin',
    answer: { acceptedTexts: string[]; pinyin?: string },
    orderIndex: number,
  ) {
    const exercise = await prisma.lessonExercise.create({
      data: {
        lessonId,
        type: 'dictation',
        prompt: 'Nghe và chép lại câu bạn nghe được.',
        content: { inputMode },
        answer,
        mediaId: audioId,
        orderIndex,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    return exercise.id;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `dictation-${label}-${suffix}@example.com`,
        password,
        name: label,
      })
      .expect(201);
    return {
      token: response.body.data.accessToken as string,
      userId: response.body.data.user.id as number,
    };
  }

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);
    return response.body.data.accessToken as string;
  }
});
