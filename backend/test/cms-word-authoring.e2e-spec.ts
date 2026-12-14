/// <reference types="jest" />

import request from 'supertest';

import { sha256CanonicalJson } from '../src/common/utils/canonical-json';
import { WordAuthoringService } from '../src/modules/cms/word-authoring.service';
import { wordSnapshot } from '../src/modules/cms/word-snapshot';
import { PrismaService } from '../src/prisma/prisma.service';
import { CmsAdminE2e, describeActorRecheck } from './utils/cms-admin-e2e';

/** Three random common Han characters: unique per run, pure Han (isPure). */
const randomHanzi = () =>
  Array.from({ length: 3 }, () =>
    String.fromCodePoint(0x4e00 + Math.floor(Math.random() * 0x51a5)),
  ).join('');

type Meaning = {
  meaningVi?: string | null;
  meaningEn?: string | null;
  partOfSpeech?: string | null;
};

/**
 * M5.4 Word CMS (Từ vựng): revision → review → publish → archive. Admin
 * meanings are `WordMeaning.dataSourceId IS NULL`; rows of a DataSource
 * (CC-CEDICT, M1.2a batches, textbooks) are never touched by a publish.
 */
describe('CMS Word authoring (M5.4) E2E', () => {
  const t = CmsAdminE2e.setup();
  const { admin, ensureLevel, suffix } = t;
  let prisma: PrismaService;
  let adminId: number;
  const recheck = { wordId: 0, revisionId: 0 };

  const wordPayload = (
    overrides: Partial<{
      hanzi: string;
      pinyin: string;
      pinyinTone: string | null;
      hanViet: string | null;
      levelIds: number[];
      meanings: Meaning[];
    }> = {},
  ) => ({
    hanzi: randomHanzi(),
    traditional: null,
    pinyin: 'ce shi',
    pinyinTone: 'ce4 shi4',
    hanViet: 'trắc thí',
    levelIds: [] as number[],
    meanings: [{ meaningVi: `Kiểm thử ${suffix}`, partOfSpeech: 'v' }],
    ...overrides,
  });

  beforeAll(async () => {
    prisma = t.prisma;
    adminId = t.adminId;
    // Actor re-check fixture written directly: it must not depend on the API.
    const snapshot = wordSnapshot(wordPayload());
    const word = await prisma.word.create({
      data: {
        hanzi: snapshot.hanzi,
        pinyin: snapshot.pinyin,
        pinyinNormalized: snapshot.pinyin,
        pinyinTone: snapshot.pinyinTone,
        status: 'draft',
      },
      select: { id: true },
    });
    const revision = await prisma.contentRevision.create({
      data: {
        entityType: 'word',
        entityId: word.id,
        revision: 1,
        snapshot,
        contentHash: sha256CanonicalJson(snapshot),
        authorId: adminId,
      },
      select: { id: true },
    });
    recheck.wordId = word.id;
    recheck.revisionId = revision.id;
  });

  it('guards every word route: 401 without login, 403 for a learner', async () => {
    await t.expectGuarded([
      ['get', '/admin/cms/words'],
      ['get', '/admin/cms/words/1'],
      ['post', '/admin/cms/words'],
      ['post', '/admin/cms/words/1/revisions'],
      ['post', '/admin/cms/words/1/revisions/1/reviews'],
      ['post', '/admin/cms/words/1/revisions/1/publish'],
      ['post', '/admin/cms/words/1/archive'],
    ]);
  });

  it('runs the word lifecycle: draft → revision → review → publish → archive', async () => {
    const level = await ensureLevel('HSK3');
    const payload = wordPayload({ levelIds: [level.id] });
    const created = await admin('post', '/admin/cms/words')
      .send(payload)
      .expect(201);
    const wordId = created.body.data.word.id as number;
    expect(created.body.data.word).toMatchObject({
      status: 'draft',
      hanzi: payload.hanzi,
      pinyin: 'ce shi',
    });
    expect(created.body.data.revision.revision).toBe(1);
    // Draft: meanings and levels are written only on publish.
    await expect(prisma.wordMeaning.count({ where: { wordId } })).resolves.toBe(
      0,
    );

    const duplicate = await admin('post', '/admin/cms/words')
      .send(wordPayload({ hanzi: payload.hanzi }))
      .expect(409);
    expect(duplicate.body.error.code).toBe('CONTENT_UNIQUE_CONFLICT');
    for (const body of [
      wordPayload({ meanings: [{ partOfSpeech: 'n' }] }),
      wordPayload({ meanings: [{ meaningVi: '   ' }] }),
      { ...wordPayload(), audioId: 1 },
      { ...wordPayload(), pinyinTone: 'cè shì' },
    ]) {
      await admin('post', '/admin/cms/words').send(body).expect(400);
    }
    await admin('post', '/admin/cms/words')
      .send(wordPayload({ levelIds: [2147483647] }))
      .expect(404);

    await expectPublic(payload.hanzi, wordId, false);

    const same = await admin('post', `/admin/cms/words/${wordId}/revisions`)
      .send(payload)
      .expect(201);
    expect(same.body.data.idempotent).toBe(true);
    const revised = {
      ...payload,
      meanings: [
        { meaningVi: `Kiểm thử ${suffix}`, partOfSpeech: 'v' },
        { meaningEn: 'to test' },
      ],
    };
    const revision2 = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions`,
    )
      .send(revised)
      .expect(201);
    expect(revision2.body.data.revision.revision).toBe(2);
    const revisionId = revision2.body.data.revision.id as number;

    const notReviewed = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
    ).expect(409);
    expect(notReviewed.body.error.code).toBe('REVIEW_NOT_APPROVED');
    const old = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${created.body.data.revision.id}/reviews`,
    )
      .send({ decision: 'approved' })
      .expect(409);
    expect(old.body.error.code).toBe('REVISION_NOT_LATEST');
    await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/reviews`,
    )
      .send({ decision: 'approved', note: 'OK' })
      .expect(201);

    const published = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
    ).expect(201);
    expect(published.body.data).toMatchObject({
      idempotent: false,
      word: { status: 'published' },
    });
    const republished = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
    ).expect(201);
    expect(republished.body.data.idempotent).toBe(true);

    const publicWord = await expectPublic(payload.hanzi, wordId, true);
    expect(publicWord.meanings).toEqual([
      expect.objectContaining({ vi: `Kiểm thử ${suffix}`, partOfSpeech: 'v' }),
      expect.objectContaining({ vi: null, en: 'to test' }),
    ]);

    // Admin list: q by hanzi, by toneless pinyin prefix, by a meaning without
    // diacritics; levelId, status and hasMeaningVi filters.
    const listed = async (query: string) =>
      (
        (await admin('get', `/admin/cms/words?${query}&limit=50`).expect(200))
          .body.data as Array<Record<string, unknown>>
      ).find((row) => row.id === wordId);
    const row = await listed(`q=${encodeURIComponent(payload.hanzi)}`);
    expect(row).toEqual(
      expect.objectContaining({
        hanzi: payload.hanzi,
        pinyin: 'ce shi',
        meaningVi: `Kiểm thử ${suffix}`,
        meaningEn: 'to test',
        levels: ['HSK3'],
        hasAudio: false,
        status: 'published',
        latestRevision: expect.objectContaining({
          id: revisionId,
          revision: 2,
          reviews: [expect.objectContaining({ decision: 'approved' })],
        }),
      }),
    );
    expect(await listed(`q=${encodeURIComponent('ce sh')}`)).toBeDefined();
    expect(await listed(`q=${encodeURIComponent('cè sh')}`)).toBeDefined();
    expect(await listed(`q=${encodeURIComponent('e sh')}`)).toBeUndefined();
    const byMeaning = encodeURIComponent(`kiem thu ${suffix}`);
    expect(await listed(`q=${byMeaning}`)).toBeDefined();
    expect(await listed(`q=${byMeaning}&levelId=${level.id}`)).toBeDefined();
    const other = await ensureLevel('HSK1');
    expect(await listed(`q=${byMeaning}&levelId=${other.id}`)).toBeUndefined();
    expect(await listed(`q=${byMeaning}&status=published`)).toBeDefined();
    expect(await listed(`q=${byMeaning}&status=draft`)).toBeUndefined();
    expect(await listed(`q=${byMeaning}&hasMeaningVi=true`)).toBeDefined();
    expect(await listed(`q=${byMeaning}&hasMeaningVi=false`)).toBeUndefined();
    await admin('get', `/admin/cms/words?q=${'a'.repeat(65)}`).expect(400);
    await admin('get', '/admin/cms/words?limit=51').expect(400);
    await admin('get', '/admin/cms/words?hasMeaningVi=yes').expect(400);

    const detail = await admin('get', `/admin/cms/words/${wordId}`).expect(200);
    expect(detail.body.data.word.id).toBe(wordId);
    expect(detail.body.data.meanings).toEqual([
      expect.objectContaining({
        meaningVi: `Kiểm thử ${suffix}`,
        source: null,
      }),
      expect.objectContaining({ meaningEn: 'to test', source: null }),
    ]);
    expect(detail.body.data.levels).toEqual([
      expect.objectContaining({
        levelId: level.id,
        code: 'HSK3',
        source: null,
      }),
    ]);
    expect(detail.body.data.revisions).toHaveLength(2);
    expect(detail.body.data.currentSnapshot).toEqual(wordSnapshot(revised));

    await admin('post', `/admin/cms/words/${wordId}/archive`).expect(201);
    const archivedAgain = await admin(
      'post',
      `/admin/cms/words/${wordId}/archive`,
    ).expect(201);
    expect(archivedAgain.body.data.idempotent).toBe(true);
    expect(archivedAgain.body.data.word).toMatchObject({ status: 'archived' });
    expect(archivedAgain.body.data.word.deletedAt).not.toBeNull();
    await expectPublic(payload.hanzi, wordId, false);
    const afterArchive = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions`,
    )
      .send(payload)
      .expect(409);
    expect(afterArchive.body.error.code).toBe('CONTENT_ARCHIVED');

    const actions = await prisma.auditLog.findMany({
      where: { targetType: 'word', targetId: String(wordId) },
      orderBy: { id: 'asc' },
      select: { action: true, actorId: true },
    });
    expect(actions.map((a) => a.action)).toEqual([
      'word.created',
      'word.revision_created',
      'word.reviewed',
      'word.published',
      'word.archived',
    ]);
    expect(actions.every((a) => a.actorId === adminId)).toBe(true);
  });

  it('refuses to publish a word left without any meaning (WORD_NO_MEANING)', async () => {
    const payload = wordPayload({ meanings: [] });
    const created = await admin('post', '/admin/cms/words')
      .send(payload)
      .expect(201);
    const wordId = created.body.data.word.id as number;
    const revisionId = created.body.data.revision.id as number;
    await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/reviews`,
    )
      .send({ decision: 'approved' })
      .expect(201);
    const response = await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
    ).expect(409);
    expect(response.body.error.code).toBe('WORD_NO_MEANING');
    await expect(
      prisma.word.findUniqueOrThrow({ where: { id: wordId } }),
    ).resolves.toMatchObject({ status: 'draft' });
    await expectPublic(payload.hanzi, wordId, false);
  });

  it('keeps meanings and levels of a data source when publishing admin meanings', async () => {
    const hsk1 = await ensureLevel('HSK1');
    const hsk3 = await ensureLevel('HSK3');
    const source = await prisma.dataSource.create({
      data: {
        code: `m54-word-batch-${suffix}`,
        name: 'M5.4 batch',
        version: '1',
      },
      select: { id: true, code: true },
    });
    const hanzi = randomHanzi();
    const word = await prisma.word.create({
      data: {
        hanzi,
        pinyin: 'yuan',
        pinyinNormalized: 'yuan',
        pinyinTone: 'yuan2',
        // Like a textbook import: a draft word that already has meanings.
        status: 'draft',
        meanings: {
          create: [
            {
              meaningOrder: 1,
              meaningEn: 'batch meaning',
              meaningEnNormalized: 'batch meaning',
              dataSourceId: source.id,
            },
            { meaningOrder: 2, meaningVi: 'nghĩa admin cũ' },
          ],
        },
        wordLevels: {
          create: [{ levelId: hsk1.id, dataSourceId: source.id }],
        },
      },
      select: { id: true },
    });
    const wordId = word.id;
    const batchRow = await prisma.wordMeaning.findFirstOrThrow({
      where: { wordId, dataSourceId: source.id },
    });

    await expectPublic(hanzi, wordId, false);
    const before = await admin('get', `/admin/cms/words/${wordId}`).expect(200);
    expect(before.body.data.revisions).toEqual([]);
    expect(before.body.data.currentSnapshot).toMatchObject({
      hanzi,
      levelIds: [],
      meanings: [{ meaningVi: 'nghĩa admin cũ', meaningEn: null }],
    });
    expect(before.body.data.meanings).toEqual([
      expect.objectContaining({
        meaningEn: 'batch meaning',
        source: source.code,
      }),
      expect.objectContaining({ meaningVi: 'nghĩa admin cũ', source: null }),
    ]);
    expect(before.body.data.levels).toEqual([
      expect.objectContaining({ levelId: hsk1.id, source: source.code }),
    ]);

    const publishRevision = async (body: ReturnType<typeof wordPayload>) => {
      const revision = await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions`,
      )
        .send(body)
        .expect(201);
      const revisionId = revision.body.data.revision.id as number;
      await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions/${revisionId}/reviews`,
      )
        .send({ decision: 'approved' })
        .expect(201);
      await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
      ).expect(201);
      return prisma.wordMeaning.findMany({
        where: { wordId },
        orderBy: { meaningOrder: 'asc' },
      });
    };

    const base = { hanzi, pinyin: 'yuan', pinyinTone: 'yuan2', hanViet: null };
    const afterFirst = await publishRevision(
      wordPayload({
        ...base,
        levelIds: [hsk3.id],
        meanings: [{ meaningVi: 'nghĩa admin mới' }],
      }),
    );
    expect(afterFirst).toEqual([
      expect.objectContaining({ id: batchRow.id, meaningEn: 'batch meaning' }),
      expect.objectContaining({
        meaningVi: 'nghĩa admin mới',
        meaningViNormalized: 'nghia admin moi',
        dataSourceId: null,
      }),
    ]);
    expect(afterFirst[1].meaningOrder).toBeGreaterThan(1);
    const levels = async () =>
      (
        await prisma.wordLevel.findMany({
          where: { wordId },
          orderBy: { levelId: 'asc' },
          select: { levelId: true, dataSourceId: true },
        })
      ).sort((a, b) => a.levelId - b.levelId);
    await expect(levels()).resolves.toEqual(
      [
        { levelId: hsk1.id, dataSourceId: source.id },
        { levelId: hsk3.id, dataSourceId: null },
      ].sort((a, b) => a.levelId - b.levelId),
    );
    const publicWord = await expectPublic(hanzi, wordId, true);
    expect(publicWord.meanings).toEqual([
      expect.objectContaining({ en: 'batch meaning' }),
      expect.objectContaining({ vi: 'nghĩa admin mới' }),
    ]);

    // Clearing every admin meaning is allowed: the batch meaning remains.
    const afterClear = await publishRevision(
      wordPayload({ ...base, levelIds: [], meanings: [] }),
    );
    expect(afterClear).toEqual([
      expect.objectContaining({ id: batchRow.id, dataSourceId: source.id }),
    ]);
    await expect(levels()).resolves.toEqual([
      { levelId: hsk1.id, dataSourceId: source.id },
    ]);
    const list = await admin(
      'get',
      `/admin/cms/words?q=${encodeURIComponent(hanzi)}&hasMeaningVi=false`,
    ).expect(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({
        id: wordId,
        meaningVi: null,
        meaningEn: 'batch meaning',
      }),
    ]);
  });

  it('revises an existing published source word without hiding it; levels shared with a source stay idempotent', async () => {
    const hsk1 = await ensureLevel('HSK1');
    const hsk3 = await ensureLevel('HSK3');
    const source = await prisma.dataSource.create({
      data: {
        code: `m54-word-cedict-${suffix}`,
        name: 'M5.4 CEDICT',
        version: '1',
      },
      select: { id: true },
    });
    const hanzi = randomHanzi();
    const { id: wordId } = await prisma.word.create({
      data: {
        hanzi,
        pinyin: 'yuan',
        pinyinNormalized: 'yuan',
        pinyinTone: 'yuan2',
        isPure: true,
        // Like CC-CEDICT: already public, no revision yet.
        status: 'published',
        publishedAt: new Date(),
        meanings: {
          create: [
            {
              meaningOrder: 1,
              meaningEn: 'source meaning',
              meaningEnNormalized: 'source meaning',
              dataSourceId: source.id,
            },
          ],
        },
        wordLevels: { create: [{ levelId: hsk1.id, dataSourceId: source.id }] },
      },
      select: { id: true },
    });
    await expectPublic(hanzi, wordId, true);
    const publishCount = () =>
      prisma.auditLog.count({
        where: {
          targetType: 'word',
          targetId: String(wordId),
          action: 'word.published',
        },
      });
    const approveAndPublish = async (body: object) => {
      const revision = await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions`,
      )
        .send(body)
        .expect(201);
      const revisionId = revision.body.data.revision.id as number;
      await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions/${revisionId}/reviews`,
      )
        .send({ decision: 'approved' })
        .expect(201);
      const url = `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`;
      return {
        url,
        published: (await admin('post', url).expect(201)).body.data,
      };
    };

    // Revision 1 = the prefill: publishing it changes nothing.
    const before = await admin('get', `/admin/cms/words/${wordId}`).expect(200);
    const first = await approveAndPublish(before.body.data.currentSnapshot);
    expect(first.published.idempotent).toBe(true);
    await expect(publishCount()).resolves.toBe(0);

    // A level the source already gives (HSK1) plus an admin level (HSK3).
    const second = await approveAndPublish(
      wordPayload({
        hanzi,
        pinyin: 'yuan',
        pinyinTone: 'yuan2',
        hanViet: null,
        levelIds: [hsk1.id, hsk3.id],
        meanings: [{ meaningVi: 'nghĩa admin' }],
      }),
    );
    expect(second.published).toMatchObject({
      idempotent: false,
      word: { status: 'published' },
    });
    const publicWord = await expectPublic(hanzi, wordId, true);
    expect(publicWord.meanings).toEqual([
      expect.objectContaining({ en: 'source meaning' }),
      expect.objectContaining({ vi: 'nghĩa admin' }),
    ]);
    const meaningIds = await prisma.wordMeaning.findMany({
      where: { wordId },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    const again = await admin('post', second.url).expect(201);
    expect(again.body.data.idempotent).toBe(true);
    await expect(publishCount()).resolves.toBe(1);
    await expect(
      prisma.wordMeaning.findMany({
        where: { wordId },
        orderBy: { id: 'asc' },
        select: { id: true },
      }),
    ).resolves.toEqual(meaningIds);
    const after = await admin('get', `/admin/cms/words/${wordId}`).expect(200);
    expect(after.body.data.currentSnapshot.levelIds).toEqual(
      [hsk1.id, hsk3.id].sort((a, b) => a - b),
    );
  });

  it('answers 404 for an archived level on create and on publish', async () => {
    const level = await ensureLevel('HSK2');
    const original = await t.levelRow(level.id);
    const created = await admin('post', '/admin/cms/words')
      .send(wordPayload({ levelIds: [level.id] }))
      .expect(201);
    const wordId = created.body.data.word.id as number;
    const revisionId = created.body.data.revision.id as number;
    await admin(
      'post',
      `/admin/cms/words/${wordId}/revisions/${revisionId}/reviews`,
    )
      .send({ decision: 'approved' })
      .expect(201);
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await admin('post', '/admin/cms/words')
        .send(wordPayload({ levelIds: [level.id] }))
        .expect(404);
      await admin(
        'post',
        `/admin/cms/words/${wordId}/revisions/${revisionId}/publish`,
      ).expect(404);
    } finally {
      await t.restoreLevel(original);
    }
    await expect(
      prisma.word.findUniqueOrThrow({ where: { id: wordId } }),
    ).resolves.toMatchObject({ status: 'draft' });
  });

  describeActorRecheck(t, [
    [
      'createWord',
      (a) =>
        t.app.get(WordAuthoringService).createWord(a, wordPayload(), ctx()),
    ],
    [
      'createWordRevision',
      (a) =>
        t.app
          .get(WordAuthoringService)
          .createWordRevision(
            a,
            recheck.wordId,
            wordPayload({ meanings: [{ meaningEn: 'changed' }] }),
            ctx(),
          ),
    ],
    [
      'reviewWordRevision',
      (a) =>
        t.app
          .get(WordAuthoringService)
          .reviewWordRevision(
            a,
            recheck.wordId,
            recheck.revisionId,
            { decision: 'approved' },
            ctx(),
          ),
    ],
    [
      'publishWordRevision',
      (a) =>
        t.app
          .get(WordAuthoringService)
          .publishWordRevision(a, recheck.wordId, recheck.revisionId, ctx()),
    ],
    [
      'archiveWord',
      (a) =>
        t.app.get(WordAuthoringService).archiveWord(a, recheck.wordId, ctx()),
    ],
  ]);

  // ---------------------------------------------------------------- helpers

  function ctx() {
    return { correlationId: `m54-word-actor-${suffix}` };
  }

  /** Search by exact hanzi and the public detail route agree on visibility. */
  async function expectPublic(hanzi: string, wordId: number, shown: boolean) {
    const search = await request(t.app.getHttpServer())
      .get(`/api/v1/dictionary?query=${encodeURIComponent(hanzi)}`)
      .expect(200);
    expect(
      (search.body.data as Array<{ id: number }>).some((w) => w.id === wordId),
    ).toBe(shown);
    const detail = await request(t.app.getHttpServer())
      .get(`/api/v1/dictionary/words/${wordId}`)
      .expect(shown ? 200 : 404);
    return detail.body.data as {
      meanings: Array<{ vi: string | null; en: string | null }>;
    };
  }
});
