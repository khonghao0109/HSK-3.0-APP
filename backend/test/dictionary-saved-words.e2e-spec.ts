/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ContentStatus } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { normalizeMeaning } from '../src/common/utils/normalize-meaning';
import { normalizePinyin } from '../src/common/utils/normalize-pinyin';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

type WordKey =
  | 'study'
  | 'student'
  | 'water'
  | 'mole'
  | 'impure'
  | 'unpublished'
  | 'otherOnly';

/**
 * Q481: `GET /dictionary/saved-words` (Sổ từ) lists the caller's own saved
 * public words, newest save first, filterable by first Level and by a
 * search-style `q`, paginated with `meta.pagination`.
 */
describe('Dictionary saved words E2E (Q481)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let otherToken: string;
  let userId: number;
  const levels: Record<'HSK4' | 'HSK5', number> = { HSK4: 0, HSK5: 0 };
  const levelsBefore = new Map<
    number,
    { status: ContentStatus; deletedAt: Date | null }
  >();
  const words = {} as Record<WordKey, number>;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';

  function api() {
    return request(app.getHttpServer());
  }
  const save = (wordId: number, bearer: string = token) =>
    api()
      .post(`/api/v1/dictionary/words/${wordId}/save`)
      .set('Authorization', `Bearer ${bearer}`)
      .set('Idempotency-Key', randomUUID())
      .expect(201);
  const unsave = (wordId: number) =>
    api()
      .delete(`/api/v1/dictionary/words/${wordId}/save`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  const list = (query: Record<string, string> = {}, bearer: string = token) =>
    api()
      .get('/api/v1/dictionary/saved-words')
      .query(query)
      .set('Authorization', `Bearer ${bearer}`);
  const listIds = async (
    query: Record<string, string> = {},
    bearer: string = token,
  ) =>
    (
      (await list(query, bearer).expect(200)).body.data as Array<{
        wordId: number;
      }>
    ).map((item) => item.wordId);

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

    const createWord = async (
      key: WordKey,
      hanzi: string,
      pinyin: string,
      meaning: { vi?: string; en?: string },
      levelIds: number[],
    ) => {
      words[key] = (
        await prisma.word.create({
          data: {
            hanzi,
            pinyin,
            pinyinNormalized: normalizePinyin(pinyin),
            status: 'published',
            meanings: {
              create: [
                {
                  meaningOrder: 1,
                  meaningVi: meaning.vi ?? null,
                  meaningViNormalized: meaning.vi
                    ? normalizeMeaning(meaning.vi)
                    : null,
                  meaningEn: meaning.en ?? null,
                  meaningEnNormalized: meaning.en
                    ? normalizeMeaning(meaning.en)
                    : null,
                },
              ],
            },
            wordLevels: {
              create: levelIds.map((levelId) => ({ levelId })),
            },
          },
          select: { id: true },
        })
      ).id;
    };
    // Made-up headwords: the full e2e run shares one DB, and other suites leave real words such as 学习 xué xí
    // behind in an order that changes run to run, so a real word could hit the (hanzi, pinyin, pinyinTone) key.
    await createWord('study', '学鹮', 'xué xí', { vi: 'học tập' }, [
      levels.HSK4,
    ]);
    await createWord('student', '学鹮生', 'xué sheng', { vi: 'học sinh' }, [
      levels.HSK5,
    ]);
    // Two Levels: its levelCode is the first by orderIndex, HSK4.
    await createWord('water', '鹮水', 'shuǐ', { vi: 'nước', en: 'water' }, [
      levels.HSK5,
      levels.HSK4,
    ]);
    await createWord('mole', '鹮鼠', 'yǎn shǔ', { en: 'mole' }, []);
    await createWord('impure', '鹮猫', 'māo', { vi: 'con mèo' }, [levels.HSK4]);
    await createWord('unpublished', '鹮狗', 'gǒu', { vi: 'con chó' }, [
      levels.HSK4,
    ]);
    await createWord('otherOnly', '鹮书', 'shū', { vi: 'sách' }, [levels.HSK4]);

    const register = async (name: string) => {
      const email = `saved-words-${name}-${suffix}@example.com`;
      const created = await api()
        .post('/api/v1/auth/register')
        .send({ email, password, name: `Saved words ${name}` })
        .expect(201);
      return {
        id: created.body.data.user.id as number,
        token: created.body.data.accessToken as string,
      };
    };
    const learner = await register('learner');
    userId = learner.id;
    token = learner.token;
    otherToken = (await register('other')).token;

    // Saved one after another: the newest save is `unpublished`.
    for (const key of [
      'study',
      'student',
      'water',
      'mole',
      'impure',
      'unpublished',
    ] as const) {
      await save(words[key]);
    }
    await save(words.otherOnly, otherToken);
    await save(words.study, otherToken);
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      // UserWord, ReviewCard, WordLevel and WordMeaning rows cascade.
      await prisma.word.deleteMany({
        where: { id: { in: Object.values(words) } },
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
      await prisma.rateLimitCounter.deleteMany();
      await app.close();
    }
  });

  it('1. needs a JWT and rejects a limit over 50 or an unknown levelCode', async () => {
    await api().get('/api/v1/dictionary/saved-words').expect(401);
    await list({ limit: '51' }).expect(400);
    await list({ levelCode: 'HSK8' }).expect(400);
  });

  it('2. lists only the caller’s own saved words, newest first, with the item shape', async () => {
    const response = await list().expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const ids = (response.body.data as Array<{ wordId: number }>).map(
      (item) => item.wordId,
    );
    expect(ids).toEqual([
      words.unpublished,
      words.impure,
      words.mole,
      words.water,
      words.student,
      words.study,
    ]);
    expect(response.body.meta.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 6,
      totalPages: 1,
    });

    const studySave = await prisma.userWord.findUniqueOrThrow({
      where: { userId_wordId: { userId, wordId: words.study } },
      select: { createdAt: true },
    });
    const items = response.body.data as Array<Record<string, unknown>>;
    expect(items[5]).toEqual({
      wordId: words.study,
      hanzi: '学鹮',
      pinyin: 'xué xí',
      meaningVi: 'học tập',
      levelCode: 'HSK4',
      audio: null,
      savedAt: studySave.createdAt.toISOString(),
    });
    expect(items[3]).toMatchObject({ wordId: words.water, levelCode: 'HSK4' });
    expect(items[2]).toMatchObject({
      wordId: words.mole,
      meaningVi: null,
      levelCode: null,
    });
    expect(JSON.stringify(response.body)).not.toContain('"userId"');

    // The other learner sees only their own saves, never this learner's.
    expect(await listIds({}, otherToken)).toEqual([
      words.study,
      words.otherOnly,
    ]);
  });

  it('3. hides a saved word that stops being public instead of failing', async () => {
    await prisma.word.update({
      where: { id: words.impure },
      data: { isPure: false },
    });
    await prisma.word.update({
      where: { id: words.unpublished },
      data: { status: 'draft' },
    });

    const response = await list().expect(200);
    expect(
      (response.body.data as Array<{ wordId: number }>).map(
        (item) => item.wordId,
      ),
    ).toEqual([words.mole, words.water, words.student, words.study]);
    expect(response.body.meta.pagination.total).toBe(4);
    // Still saved: the rows are kept, only the list leaves them out.
    expect(
      await prisma.userWord.count({
        where: { userId, wordId: { in: [words.impure, words.unpublished] } },
      }),
    ).toBe(2);
  });

  it('4. filters by the code of the first public Level', async () => {
    expect(await listIds({ levelCode: 'HSK4' })).toEqual([
      words.water,
      words.study,
    ]);
    // `water` is also on HSK5, but its first Level is HSK4.
    expect(await listIds({ levelCode: 'HSK5' })).toEqual([words.student]);
    expect(await listIds({ levelCode: 'HSK1' })).toEqual([]);
  });

  it('5. filters by q like the dictionary search: hanzi, pinyin, meaning', async () => {
    expect(await listIds({ q: '学' })).toEqual([words.student, words.study]);
    expect(await listIds({ q: '生' })).toEqual([words.student]);
    expect(await listIds({ q: 'xue' })).toEqual([words.student, words.study]);
    expect(await listIds({ q: 'xuesheng' })).toEqual([words.student]);
    expect(await listIds({ q: 'xué sheng' })).toEqual([words.student]);
    expect(await listIds({ q: 'shui' })).toEqual([words.water]);
    expect(await listIds({ q: 'hoc' })).toEqual([words.student, words.study]);
    expect(await listIds({ q: 'học sinh' })).toEqual([words.student]);
    expect(await listIds({ q: 'nước' })).toEqual([words.water]);
    expect(await listIds({ q: 'water' })).toEqual([words.water]);
    expect(await listIds({ q: 'xue', levelCode: 'HSK5' })).toEqual([
      words.student,
    ]);

    const response = await list({ q: 'tap' }).expect(200);
    expect(response.body.meta.pagination.total).toBe(1);
    expect(response.body.data[0].wordId).toBe(words.study);
    // A query search rejects is no filter at all.
    expect(await listIds({ q: '<script>' })).toHaveLength(4);
    expect(await listIds({ q: '   ' })).toHaveLength(4);
  });

  it('6. paginates with limit and page and reports the total', async () => {
    const first = await list({ limit: '1', page: '1' }).expect(200);
    expect(
      first.body.data.map((item: { wordId: number }) => item.wordId),
    ).toEqual([words.mole]);
    expect(first.body.meta.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 4,
      totalPages: 4,
    });
    expect(await listIds({ limit: '1', page: '2' })).toEqual([words.water]);
    expect(await listIds({ limit: '3', page: '2' })).toEqual([words.study]);

    const beyond = await list({ limit: '1', page: '5' }).expect(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.meta.pagination.total).toBe(4);
    expect(await listIds({ limit: '50' })).toHaveLength(4);
  });

  it('7. unsave removes a word and saving it again puts it first', async () => {
    await unsave(words.water);
    expect(await listIds()).toEqual([words.mole, words.student, words.study]);

    await save(words.water);
    expect(await listIds()).toEqual([
      words.water,
      words.mole,
      words.student,
      words.study,
    ]);
  });
});
