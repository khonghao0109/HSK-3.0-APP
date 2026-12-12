/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ContentStatus } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.8a A3: `GET /learning/videos` and `/learning/videos/:id` serve only
 * published, non-deleted videos on a published Level, with the live subtitle
 * lines ordered by `startMs` and word links only to public dictionary words.
 */
describe('Learner videos E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let learnerToken: string;
  let adminToken: string;
  const levels: Record<'HSK4' | 'HSK5', number> = { HSK4: 0, HSK5: 0 };
  const levelsBefore = new Map<
    number,
    { status: ContentStatus; deletedAt: Date | null }
  >();
  const videoIds: Record<string, number> = {};
  const wordIds: Record<string, number> = {};
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';

  const get = (path: string, token: string | null = learnerToken) => {
    const call = request(app.getHttpServer()).get(
      `/api/v1/learning/videos${path}`,
    );
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  };
  const listIds = async (query: string) =>
    (
      (await get(`?limit=100&${query}`).expect(200)).body.data as Array<{
        id: number;
      }>
    )
      .map((video) => video.id)
      .filter((id) => Object.values(videoIds).includes(id));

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

    for (const [code, band] of [
      ['HSK4', 4],
      ['HSK5', 5],
    ] as const) {
      const before = await prisma.level.findUnique({
        where: { code },
        select: { id: true, status: true, deletedAt: true },
      });
      if (before) levelsBefore.set(before.id, before);
      levels[code] = (
        await prisma.level.upsert({
          where: { code },
          update: { status: 'published', deletedAt: null },
          create: {
            code,
            name: `${code} ${suffix}`,
            orderIndex: band,
            minBand: band,
            maxBand: band,
            curriculumVersion: 'HSK_3_0',
            status: 'published',
            publishedAt: new Date(),
          },
          select: { id: true },
        })
      ).id;
    }

    const word = async (
      key: string,
      hanzi: string,
      data: { status?: ContentStatus; deletedAt?: Date } = {},
    ) => {
      wordIds[key] = (
        await prisma.word.create({
          data: {
            hanzi,
            pinyin: `py-${key}`,
            pinyinNormalized: `py ${key}`,
            status: data.status ?? 'published',
            deletedAt: data.deletedAt ?? null,
            meanings: { create: [{ meaningOrder: 1, meaningVi: `vi-${key}` }] },
            wordLevels: { create: [{ levelId: levels.HSK4 }] },
          },
          select: { id: true },
        })
      ).id;
    };
    await word('public', '鼹鼠');
    await word('draft', '鼩鼱', { status: 'draft' });
    await word('deleted', '貂熊', {
      status: 'archived',
      deletedAt: new Date(),
    });

    const video = async (
      key: string,
      data: {
        levelId?: number;
        orderIndex?: number;
        status?: ContentStatus;
      } = {},
    ) => {
      const status = data.status ?? 'published';
      videoIds[key] = (
        await prisma.video.create({
          data: {
            levelId: data.levelId ?? levels.HSK4,
            youtubeVideoId: 'dQw4w9WgXcQ',
            title: `Video ${key} ${suffix}`,
            channel: key === 'main' ? 'Hán Lộ Studio' : null,
            orderIndex: data.orderIndex ?? 1,
            status,
            publishedAt: status === 'draft' ? null : new Date(),
            deletedAt: status === 'archived' ? new Date() : null,
          },
          select: { id: true },
        })
      ).id;
    };
    await video('main');
    await video('second', { orderIndex: 2 });
    await video('third', { orderIndex: 3 });
    await video('draft', { status: 'draft' });
    await video('archived', { status: 'archived' });
    await video('hsk5', { levelId: levels.HSK5 });

    // Neither row ids nor lineIndex follow startMs, so only ORDER BY startMs passes.
    await prisma.videoSubtitleLine.createMany({
      data: [
        { lineIndex: 1, startMs: 8000, endMs: 9500, hanzi: '鼹鼠走了。' },
        {
          lineIndex: 2,
          startMs: 0,
          endMs: 3000,
          hanzi: '鼹鼠在这里。',
          pinyin: 'yǎnshǔ zài zhèlǐ.',
          meaningVi: 'Chuột chũi ở đây.',
        },
        { lineIndex: 3, startMs: 4000, endMs: 6000, hanzi: '鼩鼱和貂熊。' },
      ].map((line) => ({ videoId: videoIds.main, ...line })),
    });
    await prisma.videoWord.createMany({
      data: [
        {
          hanzi: '鼹鼠',
          wordId: wordIds.public,
          levelId: levels.HSK4,
          occurrences: 2,
        },
        {
          hanzi: '鼩鼱',
          wordId: wordIds.draft,
          levelId: levels.HSK4,
          occurrences: 1,
        },
        {
          hanzi: '貂熊',
          wordId: wordIds.deleted,
          levelId: levels.HSK4,
          occurrences: 1,
        },
        { hanzi: '这里', wordId: null, levelId: null, occurrences: 1 },
      ].map((entry, index) => ({
        videoId: videoIds.main,
        orderIndex: index + 1,
        ...entry,
      })),
    });

    const register = async (role: 'admin' | 'user') => {
      const email = `learner-videos-${role}-${suffix}@example.com`;
      const created = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email, password, name: `Videos ${role}` })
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
    learnerToken = await register('user');
    adminToken = await register('admin');
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.video.deleteMany({
        where: { id: { in: Object.values(videoIds) } },
      });
      await prisma.word.deleteMany({
        where: { id: { in: Object.values(wordIds) } },
      });
    } finally {
      for (const [id, before] of levelsBefore) {
        await prisma.level.update({ where: { id }, data: before });
      }
      // Other suites create HSK4/HSK5 with level.create: drop the ones made here.
      await prisma.level.deleteMany({
        where: {
          id: {
            in: Object.values(levels).filter((id) => !levelsBefore.has(id)),
          },
        },
      });
      await app.close();
    }
  });

  it('1. requires a JWT on both routes', async () => {
    await get('', null).expect(401);
    await get(`/${videoIds.main}`, null).expect(401);
  });

  it('2. lists only published videos on a published level, ordered and filterable by level', async () => {
    expect(await listIds('')).toEqual([
      videoIds.main,
      videoIds.second,
      videoIds.third,
      videoIds.hsk5,
    ]);
    expect(await listIds(`levelId=${levels.HSK5}`)).toEqual([videoIds.hsk5]);
    const list = await get(`?levelId=${levels.HSK4}&limit=100`).expect(200);
    const main = (list.body.data as Array<{ id: number }>).find(
      (item) => item.id === videoIds.main,
    );
    expect(main).toEqual({
      id: videoIds.main,
      title: `Video main ${suffix}`,
      channel: 'Hán Lộ Studio',
      description: null,
      youtubeVideoId: 'dQw4w9WgXcQ',
      level: { id: levels.HSK4, code: 'HSK4', name: expect.any(String) },
      subtitleDurationMs: 9500,
      lineCount: 3,
    });
    const third = (list.body.data as Array<{ id: number }>).find(
      (item) => item.id === videoIds.third,
    );
    expect(third).toMatchObject({ subtitleDurationMs: null, lineCount: 0 });
  });

  it('3. paginates with PaginationQueryDto', async () => {
    const all = await get(`?levelId=${levels.HSK4}&limit=100`).expect(200);
    const total = all.body.meta.pagination.total as number;
    const page = await get(`?levelId=${levels.HSK4}&limit=1&page=2`).expect(
      200,
    );
    expect(page.body.meta.pagination).toEqual({
      page: 2,
      limit: 1,
      total,
      totalPages: total,
    });
    expect(page.body.data).toEqual([all.body.data[1]]);
    await get('?limit=101').expect(400);
    await get('?levelId=0').expect(400);
  });

  it('4. returns live lines ordered by startMs and links only public words', async () => {
    const detail = await get(`/${videoIds.main}`).expect(200);
    expect(detail.body.data).toMatchObject({
      id: videoIds.main,
      subtitleDurationMs: 9500,
      lineCount: 3,
    });
    expect(detail.body.data.lines).toEqual([
      {
        startMs: 0,
        endMs: 3000,
        hanzi: '鼹鼠在这里。',
        pinyin: 'yǎnshǔ zài zhèlǐ.',
        meaningVi: 'Chuột chũi ở đây.',
      },
      {
        startMs: 4000,
        endMs: 6000,
        hanzi: '鼩鼱和貂熊。',
        pinyin: null,
        meaningVi: null,
      },
      {
        startMs: 8000,
        endMs: 9500,
        hanzi: '鼹鼠走了。',
        pinyin: null,
        meaningVi: null,
      },
    ]);
    const hidden = {
      wordId: null,
      levelCode: null,
      pinyin: null,
      meaningVi: null,
      saved: false,
    };
    expect(detail.body.data.words).toEqual([
      {
        hanzi: '鼹鼠',
        wordId: wordIds.public,
        levelCode: 'HSK4',
        pinyin: 'py-public',
        meaningVi: 'vi-public',
        occurrences: 2,
        saved: false,
      },
      { hanzi: '鼩鼱', ...hidden, occurrences: 1 },
      { hanzi: '貂熊', ...hidden, occurrences: 1 },
      { hanzi: '这里', ...hidden, occurrences: 1 },
    ]);
    expect(JSON.stringify(detail.body.data)).not.toContain(
      `"wordId":${wordIds.draft}`,
    );
  });

  it('5. answers 404 with one shape for a missing, draft or archived video', async () => {
    const bodies = [];
    for (const id of [videoIds.draft, videoIds.archived, 2_000_000_000]) {
      const response = await get(`/${id}`).expect(404);
      bodies.push(response.body.error);
    }
    expect(bodies[0]).toEqual({
      code: 'NOT_FOUND',
      message: 'Video not found.',
    });
    expect(bodies).toEqual([bodies[0], bodies[0], bodies[0]]);
    await get('/0').expect(400);
  });

  it('6. hides videos whose level is not published or is deleted', async () => {
    for (const data of [
      { status: 'draft' as const },
      { deletedAt: new Date() },
    ]) {
      await prisma.level.update({ where: { id: levels.HSK5 }, data });
      try {
        expect(await listIds('')).not.toContain(videoIds.hsk5);
        const response = await get(`/${videoIds.hsk5}`).expect(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
      } finally {
        await prisma.level.update({
          where: { id: levels.HSK5 },
          data: { status: 'published', deletedAt: null },
        });
      }
    }
    await get(`/${videoIds.hsk5}`).expect(200);
  });

  it('8. says which words the reader saved (Q473), from the table the save route writes', async () => {
    const save = (method: 'post' | 'delete', token: string) =>
      request(app.getHttpServer())
        [method](`/api/v1/dictionary/words/${wordIds.public}/save`)
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', `learner-videos-${method}-${suffix}`);
    const savedOf = async (token: string) =>
      Object.fromEntries(
        (
          (await get(`/${videoIds.main}`, token).expect(200)).body.data
            .words as Array<{ hanzi: string; saved: boolean }>
        ).map((word) => [word.hanzi, word.saved]),
      );
    await save('post', learnerToken).expect(201);
    // A saved word that is no longer public is shown as text only, never as saved.
    const learner = await prisma.user.findUniqueOrThrow({
      where: { email: `learner-videos-user-${suffix}@example.com` },
      select: { id: true },
    });
    await prisma.userWord.create({
      data: { userId: learner.id, wordId: wordIds.draft },
    });
    expect(await savedOf(learnerToken)).toEqual({
      鼹鼠: true,
      鼩鼱: false,
      貂熊: false,
      这里: false,
    });
    // Someone else's save does not show for this reader.
    expect((await savedOf(adminToken))['鼹鼠']).toBe(false);
    await save('delete', learnerToken).expect(200);
    expect((await savedOf(learnerToken))['鼹鼠']).toBe(false);
  });

  it('7. has no admin variant: an admin reads the same learner view', async () => {
    const learner = await get(`/${videoIds.main}`).expect(200);
    const admin = await get(`/${videoIds.main}`, adminToken).expect(200);
    expect(admin.body.data).toEqual(learner.body.data);
    await get(`/${videoIds.draft}`, adminToken).expect(404);
  });
});
