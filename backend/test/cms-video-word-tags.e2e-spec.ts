/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { ContentStatus } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.8a B1 (Q427, Q467): manual word tags go through the revision. "Gửi duyệt"
 * takes `wordTags` that pick a public Word or only a level for a segmented
 * hanzi; publish copies `snapshot.words` as reviewed. Fixture words use rare
 * characters so other suites cannot collide.
 */
describe('CMS video word tags E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const base = '/api/v1/admin/cms/videos';
  const levels: Record<'main' | 'other', number> = { main: 0, other: 0 };
  // HSK6 / HSK7_9 are shared with other suites: put back whatever state they had.
  const levelsBefore = new Map<
    number,
    { status: ContentStatus; deletedAt: Date | null }
  >();
  const words: Record<string, number> = {};
  const videoIds: number[] = [];

  const send = (method: 'get' | 'post', path: string, body?: object) => {
    const call = request(app.getHttpServer())
      [method](`${base}${path}`)
      .set('Authorization', `Bearer ${adminToken}`);
    return body ? call.send(body) : call;
  };
  // 鸊鷉 has a level, 鹈鹕 is a dictionary word without one, 甪 is not a word.
  const lines = [
    {
      startMs: 0,
      endMs: 4000,
      hanzi: '鸊鷉，鹈鹕，甪，鲦鱼',
      pinyin: 'pìtī, tíhú, lù',
      meaningVi: 'chim lặn, bồ nông, lục',
    },
  ];
  const metadata = () => ({
    youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    title: `Gắn tay ${suffix}`,
    levelId: levels.main,
    orderIndex: 1,
  });
  const create = async () => {
    const id = (await send('post', '', metadata()).expect(201)).body.data.video
      .id as number;
    videoIds.push(id);
    return id;
  };
  const submit = (id: number, wordTags?: object[]) =>
    send('post', `/${id}/revisions`, { ...metadata(), lines, wordTags });
  const revisionCount = (id: number) =>
    prisma.contentRevision.count({
      where: { entityType: 'video', entityId: id },
    });
  const wordOf = (list: Array<{ hanzi: string }>, hanzi: string) =>
    list.find((entry) => entry.hanzi === hanzi);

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

    const level = async (
      key: 'main' | 'other',
      code: string,
      orderIndex: number,
      maxBand = orderIndex,
    ) => {
      const before = await prisma.level.findUnique({
        where: { code },
        select: { id: true, status: true, deletedAt: true },
      });
      const row = await prisma.level.upsert({
        where: { code },
        update: { status: 'published', deletedAt: null },
        create: {
          code,
          name: `${code} ${suffix}`,
          orderIndex,
          minBand: orderIndex,
          maxBand,
          curriculumVersion: 'HSK_3_0',
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      });
      if (before) {
        levelsBefore.set(row.id, {
          status: before.status,
          deletedAt: before.deletedAt,
        });
      }
      levels[key] = row.id;
    };
    await level('main', 'HSK6', 6);
    await level('other', 'HSK7_9', 7, 9);

    const word = async (
      key: string,
      hanzi: string,
      pinyin: string,
      options: { level?: number; status?: ContentStatus } = {},
    ) => {
      words[key] = (
        await prisma.word.create({
          data: {
            hanzi,
            pinyin,
            pinyinNormalized: pinyin,
            status: options.status ?? 'published',
            meanings: { create: [{ meaningOrder: 1, meaningVi: hanzi }] },
            wordLevels: options.level
              ? { create: [{ levelId: options.level }] }
              : undefined,
          },
          select: { id: true },
        })
      ).id;
    };
    await word('grebe', '鸊鷉', 'pìtī', { level: levels.main });
    await word('pelican', '鹈鹕', 'tíhú');
    await word('armadillo', '犰狳', 'qiúyú', { level: levels.main });
    await word('pangolin', '穿山甲', 'chuānshānjiǎ', {
      level: levels.main,
      status: 'draft',
    });
    await word('levelless', '鲮鲤', 'línglǐ');
    // A blank first Vietnamese meaning (English only) is skipped, as the learner detail does (btrim <> '').
    await prisma.wordMeaning.updateMany({
      where: { wordId: words.armadillo, meaningOrder: 1 },
      data: { meaningVi: '  ', meaningEn: 'armadillo' },
    });
    await prisma.wordMeaning.create({
      data: { wordId: words.armadillo, meaningOrder: 2, meaningVi: '犰狳' },
    });
    // Published but not a public dictionary entry (isPure false): segmentation still links it.
    words.notPure = (
      await prisma.word.create({
        data: {
          hanzi: '鲦鱼',
          pinyin: 'tiáoyú',
          pinyinNormalized: 'tiaoyu',
          status: 'published',
          isPure: false,
          meanings: { create: [{ meaningOrder: 1, meaningVi: 'cá mương' }] },
        },
        select: { id: true },
      })
    ).id;

    const email = `video-tags-admin-${suffix}@example.com`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Video tags admin' })
      .expect(201);
    await prisma.user.update({
      where: { id: created.body.data.user.id as number },
      data: { role: 'admin' },
    });
    adminToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(201)
    ).body.data.accessToken as string;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.video.deleteMany({ where: { id: { in: videoIds } } });
      await prisma.word.deleteMany({
        where: { id: { in: Object.values(words) } },
      });
    } finally {
      for (const [id, before] of levelsBefore)
        await prisma.level.update({ where: { id }, data: before });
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

  it('1. applies a Word tag (level from the Word) and a level-only tag to the revision and the draft live rows', async () => {
    const id = await create();
    const response = await submit(id, [
      { hanzi: '甪', wordId: words.armadillo },
      { hanzi: '鹈鹕', levelId: levels.main },
    ]).expect(201);
    expect(response.body.data.idempotent).toBe(false);
    const snapshotWords = response.body.data.revision.snapshot.words as Array<{
      hanzi: string;
    }>;
    expect(wordOf(snapshotWords, '鸊鷉')).toEqual({
      hanzi: '鸊鷉',
      wordId: words.grebe,
      levelId: levels.main,
      occurrences: 1,
    });
    expect(wordOf(snapshotWords, '甪')).toEqual({
      hanzi: '甪',
      wordId: words.armadillo,
      levelId: levels.main,
      occurrences: 1,
      tagged: true,
    });
    // Level only: the word keeps the Word found by segmentation.
    expect(wordOf(snapshotWords, '鹈鹕')).toEqual({
      hanzi: '鹈鹕',
      wordId: words.pelican,
      levelId: levels.main,
      occurrences: 1,
      tagged: true,
    });

    const detail = (await send('get', `/${id}`).expect(200)).body.data;
    expect(wordOf(detail.words, '甪')).toMatchObject({
      wordId: words.armadillo,
      levelCode: 'HSK6',
      pinyin: 'qiúyú',
      meaningVi: '犰狳',
      status: 'linked',
    });
    expect(wordOf(detail.words, '鹈鹕')).toMatchObject({
      wordId: words.pelican,
      levelCode: 'HSK6',
      status: 'linked',
    });
    expect(detail.video.linkedWordCount).toBe(3);
    // After a reload the editor shows what it will send (V3): the level-only
    // tag keeps the segmented Word; 甪 is not a dictionary word but shows the picked one.
    expect(detail.wordTags).toEqual([
      {
        hanzi: '鹈鹕',
        wordId: words.pelican,
        levelId: levels.main,
        levelCode: 'HSK6',
        pinyin: 'tíhú',
        meaningVi: '鹈鹕',
      },
      {
        hanzi: '甪',
        wordId: words.armadillo,
        levelId: levels.main,
        levelCode: 'HSK6',
        pinyin: 'qiúyú',
        meaningVi: '犰狳',
      },
    ]);
  });

  it('2. treats the same wordTags as idempotent and different wordTags as a new revision', async () => {
    const id = await create();
    const tags = [{ hanzi: '甪', wordId: words.armadillo }];
    const first = await submit(id, tags).expect(201);
    const again = await submit(id, tags).expect(201);
    expect(again.body.data.idempotent).toBe(true);
    expect(again.body.data.revision.id).toBe(first.body.data.revision.id);
    // The explicit level gives the same snapshot as the Word's default level.
    const explicit = await submit(id, [
      { hanzi: '甪', wordId: words.armadillo, levelId: levels.main },
    ]).expect(201);
    expect(explicit.body.data.idempotent).toBe(true);
    const untagged = await submit(id).expect(201);
    expect(untagged.body.data.idempotent).toBe(false);
    expect(untagged.body.data.revision.revision).toBe(2);
    const detail = (await send('get', `/${id}`).expect(200)).body.data;
    expect(wordOf(detail.words, '甪')).toMatchObject({
      wordId: null,
      levelId: null,
      status: 'pending',
    });
    expect(detail.wordTags).toEqual([]);
  });

  it('3. rejects invalid tags with 400 and creates no revision', async () => {
    const id = await create();
    const rejected = async (wordTags: object[], code: string) => {
      const response = await submit(id, wordTags).expect(400);
      expect(response.body.error.code).toBe('VIDEO_WORD_TAGS_INVALID');
      expect(response.body.error.details.errors[0].code).toBe(code);
    };
    await rejected(
      [{ hanzi: '犰狳', wordId: words.armadillo }],
      'HANZI_NOT_SEGMENTED',
    );
    await rejected(
      [{ hanzi: '甪', wordId: words.pangolin }],
      'WORD_NOT_PUBLIC',
    );
    await rejected([{ hanzi: '甪', wordId: 2_000_000_000 }], 'WORD_NOT_PUBLIC');
    await rejected(
      [
        { hanzi: '甪', wordId: words.armadillo },
        { hanzi: '甪', wordId: words.grebe },
      ],
      'HANZI_DUPLICATE',
    );
    // 甪 has no Word from segmentation: a level alone would break the VideoWord CHECK.
    await rejected([{ hanzi: '甪', levelId: levels.main }], 'WORD_REQUIRED');
    await rejected(
      [{ hanzi: '鲦鱼', levelId: levels.main }],
      'WORD_NOT_PUBLIC',
    );
    await rejected(
      [{ hanzi: '甪', wordId: words.levelless }],
      'LEVEL_REQUIRED',
    );
    await prisma.level.update({
      where: { id: levels.other },
      data: { status: 'draft' },
    });
    try {
      await rejected(
        [{ hanzi: '鹈鹕', levelId: levels.other }],
        'LEVEL_NOT_PUBLISHED',
      );
    } finally {
      await prisma.level.update({
        where: { id: levels.other },
        data: { status: 'published' },
      });
    }
    // DTO: a tag needs wordId or levelId.
    await submit(id, [{ hanzi: '甪' }]).expect(400);
    expect(await revisionCount(id)).toBe(0);
  });

  it('4. changes a published video only when the tagged revision is approved and published', async () => {
    const id = await create();
    const firstRevision = (await submit(id).expect(201)).body.data.revision
      .id as number;
    await send('post', `/${id}/revisions/${firstRevision}/reviews`, {
      decision: 'approved',
    }).expect(201);
    await send('post', `/${id}/revisions/${firstRevision}/publish`).expect(201);

    const tagged = (
      await submit(id, [{ hanzi: '甪', wordId: words.armadillo }]).expect(201)
    ).body.data.revision.id as number;
    let detail = (await send('get', `/${id}`).expect(200)).body.data;
    expect(wordOf(detail.words, '甪')).toMatchObject({ status: 'pending' });
    // The editor reloads tags from the latest revision, not the live rows.
    expect(detail.wordTags).toEqual([
      {
        hanzi: '甪',
        wordId: words.armadillo,
        levelId: levels.main,
        levelCode: 'HSK6',
        pinyin: 'qiúyú',
        meaningVi: '犰狳',
      },
    ]);

    await send('post', `/${id}/revisions/${tagged}/reviews`, {
      decision: 'approved',
    }).expect(201);
    await send('post', `/${id}/revisions/${tagged}/publish`).expect(201);
    // Live rows carry no `tagged` mark, yet a repeat publish is idempotent.
    const again = await send(
      'post',
      `/${id}/revisions/${tagged}/publish`,
    ).expect(201);
    expect(again.body.data.idempotent).toBe(true);
    detail = (await send('get', `/${id}`).expect(200)).body.data;
    expect(wordOf(detail.words, '甪')).toMatchObject({
      wordId: words.armadillo,
      levelId: levels.main,
      status: 'linked',
    });
  });
});
