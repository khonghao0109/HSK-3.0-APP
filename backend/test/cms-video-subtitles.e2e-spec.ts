/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.8a A1: `POST /admin/cms/videos/subtitles/parse` (SRT) and `…/preview`
 * (manual lines) validate, segment against the published dictionary and write
 * nothing. Fixture words use rare characters so other suites cannot collide.
 */
describe('CMS video subtitles E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let learnerToken: string;
  const wordIds: number[] = [];
  const ids: Record<string, number> = {};
  let levelCreated = false;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';

  const post = (path: string, body: unknown, token = adminToken) =>
    request(app.getHttpServer())
      .post(`/api/v1/admin/cms/videos/subtitles/${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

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

    levelCreated = !(await prisma.level.findUnique({
      where: { code: 'HSK3' },
      select: { id: true },
    }));
    const level = await prisma.level.upsert({
      where: { code: 'HSK3' },
      update: { status: 'published', deletedAt: null },
      create: {
        code: 'HSK3',
        name: `HSK 3 ${suffix}`,
        orderIndex: 3,
        minBand: 3,
        maxBand: 3,
        curriculumVersion: 'HSK_3_0',
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    ids.level = level.id;

    const word = async (
      key: string,
      hanzi: string,
      pinyin: string,
      options: { level?: boolean; published?: boolean; vi?: string } = {},
    ) => {
      const created = await prisma.word.create({
        data: {
          hanzi,
          pinyin,
          pinyinNormalized: pinyin,
          status: options.published === false ? 'draft' : 'published',
          meanings: options.vi
            ? { create: [{ meaningOrder: 1, meaningVi: options.vi }] }
            : undefined,
          wordLevels: options.level
            ? { create: [{ levelId: level.id }] }
            : undefined,
        },
        select: { id: true },
      });
      wordIds.push(created.id);
      ids[key] = created.id;
    };
    // 蝾螈 has a level and makes the lexicon reach two-character words.
    await word('salamander', '蝾螈', 'róngyuán', {
      level: true,
      vi: 'kỳ giông',
    });
    await word('flyingSquirrel', '鼯鼠', 'wúshǔ', { vi: 'sóc bay' });
    await word('tapir', '貘', 'mò', { vi: 'heo vòi' });
    await word('mongoose', '獴', 'méng', { vi: 'cầy mangut' });
    await word('draft', '鼷鼱', 'xījīng', {
      level: true,
      published: false,
      vi: 'nháp',
    });

    const register = async (role: 'admin' | 'user') => {
      const email = `video-subtitles-${role}-${suffix}@example.com`;
      const created = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email, password, name: `Video ${role}` })
        .expect(201);
      if (role === 'admin') {
        await prisma.user.update({
          where: { id: created.body.data.user.id as number },
          data: { role: 'admin' },
        });
      }
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(201);
      return login.body.data.accessToken as string;
    };
    adminToken = await register('admin');
    learnerToken = await register('user');
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.word.deleteMany({ where: { id: { in: wordIds } } });
      // Other suites create HSK3 with level.create: drop the one made here.
      if (levelCreated) await prisma.level.delete({ where: { id: ids.level } });
    } finally {
      await app.close();
    }
  });

  it('1. parses SRT (BOM, CRLF, multi-line cue) and segments it against published words only', async () => {
    const srt =
      '\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\n蝾螈和\r\n鼯鼠\r\n\r\n' +
      '2\r\n00:00:04,000 --> 00:00:06,250\r\n貘獴、鼷鼱。\r\n';
    const response = await post('parse', { srt }).expect(201);
    expect(response.body.data.lines).toEqual([
      {
        lineIndex: 1,
        startMs: 1000,
        endMs: 3500,
        hanzi: '蝾螈和鼯鼠',
        pinyin: null,
        meaningVi: null,
      },
      {
        lineIndex: 2,
        startMs: 4000,
        endMs: 6250,
        hanzi: '貘獴、鼷鼱。',
        pinyin: null,
        meaningVi: null,
      },
    ]);
    expect(response.body.data.subtitleDurationMs).toBe(6250);
    const words = response.body.data.words as Array<Record<string, unknown>>;
    const byHanzi = new Map(words.map((w) => [w.hanzi, w]));
    expect(byHanzi.get('蝾螈')).toEqual({
      hanzi: '蝾螈',
      wordId: ids.salamander,
      levelId: ids.level,
      levelCode: 'HSK3',
      pinyin: 'róngyuán',
      meaningVi: 'kỳ giông',
      occurrences: 1,
      status: 'linked',
    });
    expect(byHanzi.get('鼯鼠')).toMatchObject({
      wordId: ids.flyingSquirrel,
      levelId: null,
      pinyin: 'wúshǔ',
      meaningVi: 'sóc bay',
      status: 'pending',
    });
    // Two level-less single characters form one pending word with no link.
    expect(byHanzi.get('貘獴')).toMatchObject({
      wordId: null,
      levelId: null,
      status: 'pending',
    });
    // A draft word is not in the dictionary.
    expect(byHanzi.get('鼷鼱')).toMatchObject({
      wordId: null,
      status: 'pending',
    });
  });

  it('2. rejects overlapping cues and end <= start with 422 and the physical SRT line', async () => {
    const srt = [
      '1\n00:00:01,000 --> 00:00:05,000\n你好',
      '2\n00:00:04,000 --> 00:00:06,000\n谢谢',
      '3\n00:00:08,000 --> 00:00:08,000\n再见',
    ].join('\n\n');
    const response = await post('parse', { srt }).expect(422);
    expect(response.body.error.code).toBe('VIDEO_SUBTITLES_INVALID');
    expect(response.body.error.details).toEqual({
      errors: [
        { line: 6, code: 'LINE_OVERLAP' },
        { line: 10, code: 'LINE_END_NOT_AFTER_START' },
      ],
      errorsTotal: 2,
    });
  });

  it('3. rejects SRT over 90 000 UTF-8 bytes in the DTO with 400', async () => {
    // 30 001 Han characters: 90 003 bytes, under the 100 KB JSON body limit.
    const response = await post('parse', { srt: '好'.repeat(30_001) }).expect(
      400,
    );
    expect(response.body.error.code).toBe('REQUEST_VALIDATION_FAILED');
    expect(response.body.error.details.errors).toEqual([
      { path: '$.srt', codes: ['isByteLength'] },
    ]);
    await post('parse', { srt: '好'.repeat(30_000) }).expect(422);
  });

  it('3b. rejects a lone surrogate in srt with 400, not 500', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/cms/videos/subtitles/parse')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json')
      .send('{"srt":"\\ud800"}')
      .expect(400);
    expect(response.body.error.code).toBe('REQUEST_VALIDATION_FAILED');
    expect(response.body.error.details.errors).toEqual([
      { path: '$.srt', codes: ['isByteLength'] },
    ]);
  });

  it('4. previews manual lines, trimming text and turning blank pinyin/meaning into null', async () => {
    const response = await post('preview', {
      lines: [
        {
          startMs: 0,
          endMs: 1200,
          hanzi: ' 蝾螈 ',
          pinyin: ' róngyuán ',
          meaningVi: 'kỳ giông',
        },
        {
          startMs: 1200,
          endMs: 2000,
          hanzi: '鼯鼠',
          pinyin: '',
          meaningVi: '  ',
        },
      ],
    }).expect(201);
    expect(response.body.data.lines).toEqual([
      {
        lineIndex: 1,
        startMs: 0,
        endMs: 1200,
        hanzi: '蝾螈',
        pinyin: 'róngyuán',
        meaningVi: 'kỳ giông',
      },
      {
        lineIndex: 2,
        startMs: 1200,
        endMs: 2000,
        hanzi: '鼯鼠',
        pinyin: null,
        meaningVi: null,
      },
    ]);
    expect(
      (
        response.body.data.words as Array<{ hanzi: string; status: string }>
      ).map((w) => [w.hanzi, w.status]),
    ).toEqual([
      ['蝾螈', 'linked'],
      ['鼯鼠', 'pending'],
    ]);
  });

  it('5. rejects overlapping and out-of-order manual lines with 422 and the 1-based line', async () => {
    const response = await post('preview', {
      lines: [
        { startMs: 5000, endMs: 6000, hanzi: '你好' },
        { startMs: 5500, endMs: 7000, hanzi: '谢谢' },
        { startMs: 1000, endMs: 2000, hanzi: '再见' },
      ],
    }).expect(422);
    expect(response.body.error.details.errors).toEqual([
      { line: 2, code: 'LINE_OVERLAP' },
      { line: 3, code: 'LINE_OUT_OF_ORDER' },
    ]);
  });

  it('6. enforces the video CHECKs in the database', async () => {
    const video = await prisma.video.create({
      data: {
        levelId: ids.level,
        youtubeVideoId: 'dQw4w9WgXcQ',
        title: `Video CHECK ${suffix}`,
        orderIndex: 1,
      },
      select: { id: true },
    });
    try {
      await expect(
        prisma.video.update({
          where: { id: video.id },
          data: { youtubeVideoId: 'not-an-id' },
        }),
      ).rejects.toThrow(/Video_youtubeVideoId_check/u);
      await expect(
        prisma.videoSubtitleLine.create({
          data: {
            videoId: video.id,
            lineIndex: 1,
            startMs: 2000,
            endMs: 2000,
            hanzi: '你好',
          },
        }),
      ).rejects.toThrow(/VideoSubtitleLine_time_check/u);
      await expect(
        prisma.videoWord.create({
          data: {
            videoId: video.id,
            orderIndex: 1,
            hanzi: '你好',
            levelId: ids.level,
            occurrences: 1,
          },
        }),
      ).rejects.toThrow(/VideoWord_level_requires_word_check/u);
      await expect(
        prisma.contentRevision.create({
          data: {
            entityType: 'video',
            entityId: video.id,
            revision: 1,
            snapshot: {},
          },
        }),
      ).rejects.toThrow(/ContentRevision_video_hash_check/u);
      // A linked Word cannot be hard-deleted (RESTRICT): SET NULL would break the CHECK.
      await prisma.videoWord.create({
        data: {
          videoId: video.id,
          orderIndex: 1,
          hanzi: '蝾螈',
          wordId: ids.salamander,
          levelId: ids.level,
          occurrences: 1,
        },
      });
      await expect(
        prisma.word.delete({ where: { id: ids.salamander } }),
      ).rejects.toThrow(/VideoWord_wordId_fkey/u);
    } finally {
      await prisma.video.delete({ where: { id: video.id } });
    }
  });

  it('7. is admin-only', async () => {
    const srt = '1\n00:00:01,000 --> 00:00:02,000\n你好';
    await post('parse', { srt }, learnerToken).expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/admin/cms/videos/subtitles/preview')
      .send({ lines: [{ startMs: 0, endMs: 1, hanzi: '你' }] })
      .expect(401);
  });
});
