/// <reference types="jest" />

import request from 'supertest';

import { WordImportService } from '../src/modules/cms/word-import.service';
import { CmsAdminE2e, randomHanzi } from './utils/cms-admin-e2e';

type Row = Record<string, unknown>;
type Payload = { dataSourceId: number; fileName: string; rows: Row[] };

const PREVIEW = '/admin/cms/word-imports/preview';
const COMMIT = '/admin/cms/word-imports';
const MISSING_ID = 2_147_483_000;

describe('M5.4 word import (A.8k, Q99)', () => {
  const t = CmsAdminE2e.setup();
  let levelId: number;
  let dataSourceId: number;
  let seq = 0;

  beforeAll(async () => {
    levelId = (await t.ensureLevel('HSK3')).id;
    dataSourceId = (
      await t.prisma.dataSource.create({
        data: {
          code: `WORD_IMPORT_${t.suffix}`,
          name: `Word import ${t.suffix}`,
          version: 'v1',
          license: 'test-only',
        },
      })
    ).id;
  });

  const row = (overrides: Row = {}): Row => ({
    hanzi: randomHanzi(),
    pinyin: 'ce shi',
    pinyinTone: 'ce4 shi4',
    hanViet: 'trắc thí',
    levelIds: [levelId],
    meanings: [{ meaningVi: 'kiểm thử', partOfSpeech: 'v' }],
    ...overrides,
  });
  const payload = (rows: Row[]): Payload => ({
    dataSourceId,
    fileName: `words-${t.suffix}-${++seq}.json`,
    rows,
  });
  const preview = (body: Payload) => t.admin('post', PREVIEW).send(body);
  const commit = (body: Payload, previewHash: string, key?: string) => {
    const req = t.admin('post', COMMIT);
    if (key) req.set('Idempotency-Key', key);
    return req.send({ ...body, previewHash });
  };
  const hashOf = async (body: Payload) =>
    (await preview(body).expect(201)).body.data.previewHash as string;
  const importRows = async (rows: Row[], name: string) => {
    const body = payload(rows);
    return (
      await commit(
        body,
        await hashOf(body),
        `w-import-${name}-${t.suffix}`,
      ).expect(201)
    ).body.data;
  };

  async function counts() {
    const { prisma } = t;
    const [words, revisions, meanings, jobs, audits] = await Promise.all([
      prisma.word.count(),
      prisma.contentRevision.count(),
      prisma.wordMeaning.count(),
      prisma.importJob.count(),
      prisma.auditLog.count(),
    ]);
    return { words, revisions, meanings, jobs, audits };
  }

  /** A published word, as the CMS leaves it. */
  async function publishedWord(body: Row) {
    const created = await t
      .admin('post', '/admin/cms/words')
      .send(body)
      .expect(201);
    const id = created.body.data.word.id as number;
    const revisionId = created.body.data.revision.id as number;
    const base = `/admin/cms/words/${id}/revisions/${revisionId}`;
    await t
      .admin('post', `${base}/reviews`)
      .send({ decision: 'approved' })
      .expect(201);
    await t.admin('post', `${base}/publish`).expect(201);
    return id;
  }
  const latestSnapshot = async (wordId: number) => {
    const revision = await t.prisma.contentRevision.findFirstOrThrow({
      where: { entityType: 'word', entityId: wordId },
      orderBy: { revision: 'desc' },
    });
    return {
      revision: revision.revision,
      snapshot: revision.snapshot as Record<string, unknown>,
    };
  };
  const publicWord = (id: number) =>
    request(t.app.getHttpServer()).get(`/api/v1/dictionary/words/${id}`);

  it('guards preview and commit (401 anonymous, 403 learner)', async () => {
    await t.expectGuarded([
      ['post', PREVIEW],
      ['post', COMMIT],
    ]);
  });

  it('previews row errors and writes nothing', async () => {
    const before = await counts();
    const dup = randomHanzi();
    const body = payload([
      row(),
      row({ hanzi: dup }),
      // Spacing does not make another word.
      row({ hanzi: dup, pinyin: 'ceshi', pinyinTone: 'CE4 SHI4' }),
      row({ hanzi: undefined }),
      row({ levelIds: [MISSING_ID] }),
      row({ lessonId: 1 }),
      row({ meanings: [{ partOfSpeech: 'n' }] }),
      row({ pinyinTone: 'cè shì' }),
    ]);
    const response = await preview(body).expect(201);
    expect(response.body.data).toMatchObject({
      totalRows: 8,
      validRows: 1,
      invalidRows: 7,
      newWords: 1,
      updatedWords: 0,
      unchangedWords: 0,
      hanVietKept: 0,
      previewHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    expect(response.body.data.errors).toEqual([
      { rowNumber: 2, code: 'DUPLICATE_WORD_IN_BATCH', path: 'hanzi' },
      { rowNumber: 3, code: 'DUPLICATE_WORD_IN_BATCH', path: 'hanzi' },
      { rowNumber: 4, code: 'REQUIRED_FIELD', path: 'hanzi' },
      { rowNumber: 5, code: 'LEVEL_NOT_FOUND', path: 'levelIds' },
      { rowNumber: 6, code: 'UNEXPECTED_FIELD', path: 'lessonId' },
      { rowNumber: 7, code: 'INVALID_VALUE', path: 'meanings' },
      { rowNumber: 8, code: 'INVALID_VALUE', path: 'pinyinTone' },
    ]);
    expect(await hashOf(body)).toBe(response.body.data.previewHash);
    expect(await counts()).toEqual(before);
  });

  describe('commit', () => {
    const rows = [row(), row(), row()];
    let body: Payload;
    let hash: string;
    const key = `w-import-main-${Date.now()}`;

    it('creates draft words with revision 1, one job and one audit; public routes hide them', async () => {
      rows.forEach((r) => (r.levelIds = [levelId]));
      body = payload(rows);
      hash = await hashOf(body);
      const before = await counts();
      const response = await commit(body, hash, key).expect(201);
      expect(response.body.data).toMatchObject({
        idempotent: false,
        importedRows: 3,
        importJob: {
          entityType: 'word',
          status: 'completed',
          dataSourceId,
          importedRows: 3,
          summary: {
            contractVersion: 'word-import-v1',
            atomicity: 'all_or_nothing',
          },
        },
      });
      const words = response.body.data.words as Array<{
        id: number;
        action: string;
      }>;
      expect(words.map((w) => w.action)).toEqual([
        'created',
        'created',
        'created',
      ]);
      for (const [index, word] of words.entries()) {
        await expect(
          t.prisma.word.findUniqueOrThrow({ where: { id: word.id } }),
        ).resolves.toMatchObject({
          hanzi: rows[index].hanzi,
          pinyin: 'ce shi',
          status: 'draft',
          publishedAt: null,
          createdById: t.adminId,
        });
        expect(await latestSnapshot(word.id)).toMatchObject({
          revision: 1,
          snapshot: { hanViet: 'trắc thí', levelIds: [levelId] },
        });
        await publicWord(word.id).expect(404);
      }
      expect(await counts()).toEqual({
        words: before.words + 3,
        revisions: before.revisions + 3,
        // Meanings are written on publish only.
        meanings: before.meanings,
        jobs: before.jobs + 1,
        audits: before.audits + 1,
      });
      await expect(
        t.prisma.auditLog.findMany({
          where: { action: 'word.import_completed', actorId: t.adminId },
          select: { targetType: true, targetId: true },
        }),
      ).resolves.toEqual([
        {
          targetType: 'word_import_job',
          targetId: String(response.body.data.importJob.id),
        },
      ]);
    });

    it('replays the same key idempotently and rejects it for another payload (409)', async () => {
      const before = await counts();
      const replay = await commit(body, hash, key).expect(201);
      expect(replay.body.data).toMatchObject({
        idempotent: true,
        importedRows: 3,
      });
      expect(replay.body.data.words).toHaveLength(3);
      const other = payload([row()]);
      await commit(other, await hashOf(other), key).expect(409);
      expect(await counts()).toEqual(before);
    });

    it('does not create a second word or revision for the same content', async () => {
      const before = await counts();
      const again = await importRows(rows, 'same-content');
      expect(again).toMatchObject({ importedRows: 0 });
      expect(again.words.map((w: { action: string }) => w.action)).toEqual([
        'unchanged',
        'unchanged',
        'unchanged',
      ]);
      const after = await counts();
      expect(after.words).toBe(before.words);
      expect(after.revisions).toBe(before.revisions);
    });

    it('keeps the job out of the meaning batch screen', async () => {
      const list = await t
        .admin('get', '/admin/cms/meaning-batches?limit=50')
        .expect(200);
      const jobs = await t.prisma.importJob.findMany({
        where: { dataSourceId },
        select: { id: true },
      });
      expect(jobs.length).toBeGreaterThan(0);
      const listed = (list.body.data as Array<{ id: number | null }>).map(
        (r) => r.id,
      );
      expect(jobs.filter((j) => listed.includes(j.id))).toEqual([]);
      await t
        .admin('get', `/admin/cms/meaning-batches/${jobs[0].id}`)
        .expect(404);
    });
  });

  it('adds a draft revision to a published word; the public word stays until publish', async () => {
    const hanzi = randomHanzi();
    const id = await publishedWord(row({ hanzi, hanViet: 'âm admin' }));
    const before = await counts();
    const body = payload([
      {
        hanzi,
        // Same key, other spacing: the live key is kept.
        pinyin: 'cèshì',
        pinyinTone: 'ce4 shi4',
        hanViet: 'âm từ tệp',
        meanings: [{ meaningVi: 'nghĩa mới' }],
      },
    ]);
    const previewed = await preview(body).expect(201);
    expect(previewed.body.data).toMatchObject({
      newWords: 0,
      updatedWords: 1,
      hanVietKept: 1,
      errors: [],
    });
    const result = await commit(
      body,
      previewed.body.data.previewHash as string,
      `w-import-update-${t.suffix}`,
    ).expect(201);
    expect(result.body.data.words).toEqual([
      expect.objectContaining({ id, action: 'updated', status: 'published' }),
    ]);
    expect((await counts()).words).toBe(before.words);
    expect(await latestSnapshot(id)).toEqual({
      revision: 2,
      snapshot: {
        hanzi,
        traditional: null,
        pinyin: 'ce shi',
        pinyinTone: 'ce4 shi4',
        // Entered in the CMS: a file never overwrites it.
        hanViet: 'âm admin',
        // Left out of the row: kept.
        levelIds: [levelId],
        meanings: [
          { meaningVi: 'nghĩa mới', meaningEn: null, partOfSpeech: null },
        ],
      },
    });
    const live = await publicWord(id).expect(200);
    expect(live.body.data.hanViet).toBe('âm admin');
    expect(JSON.stringify(live.body.data.meanings)).toContain('kiểm thử');
    expect(JSON.stringify(live.body.data.meanings)).not.toContain('nghĩa mới');
  });

  it('fills a missing âm Hán Việt when nobody entered one in the CMS', async () => {
    const hanzi = randomHanzi();
    const word = await t.prisma.word.create({
      data: {
        hanzi,
        pinyin: 'ce shi',
        pinyinNormalized: 'ce shi',
        pinyinTone: 'ce4 shi4',
        status: 'published',
        publishedAt: new Date(),
        hanViet: 'âm máy',
      },
    });
    await importRows([row({ hanzi, hanViet: 'trắc thí' })], 'hanviet');
    expect((await latestSnapshot(word.id)).snapshot.hanViet).toBe('trắc thí');
  });

  it('matches the CC-CEDICT spelling of ü and the neutral tone instead of adding a word', async () => {
    const hanzi = randomHanzi();
    const word = await t.prisma.word.create({
      data: {
        hanzi,
        pinyin: 'nu: sheng',
        pinyinNormalized: 'nu: sheng',
        pinyinTone: 'nu:3 sheng5',
        status: 'published',
        publishedAt: new Date(),
      },
    });
    const result = await importRows(
      [row({ hanzi, pinyin: 'nǚ sheng', pinyinTone: 'nü3 sheng' })],
      'umlaut',
    );
    expect(result.words).toEqual([
      expect.objectContaining({ id: word.id, action: 'updated' }),
    ]);
    const created = randomHanzi();
    const fresh = await importRows(
      [row({ hanzi: created, pinyin: 'nǚ sheng', pinyinTone: 'nü3 sheng' })],
      'umlaut-new',
    );
    await expect(
      t.prisma.word.findUniqueOrThrow({ where: { id: fresh.words[0].id } }),
    ).resolves.toMatchObject({ pinyinTone: 'nu:3 sheng5' });
  });

  it('does not add a word for a pinyinTone without any number', async () => {
    const hanzi = randomHanzi();
    await t.prisma.word.create({
      data: {
        hanzi,
        pinyin: 'xue sheng',
        pinyinNormalized: 'xue sheng',
        pinyinTone: 'xue2 sheng5',
      },
    });
    const body = payload([
      row(),
      row({ hanzi, pinyin: 'xué sheng', pinyinTone: 'xue sheng' }),
    ]);
    const before = await counts();
    const response = await preview(body).expect(201);
    expect(response.body.data).toMatchObject({ validRows: 1, newWords: 1 });
    expect(response.body.data.errors).toEqual([
      { rowNumber: 2, code: 'WORD_TONE_AMBIGUOUS', path: 'pinyinTone' },
    ]);
    await commit(
      body,
      response.body.data.previewHash as string,
      `w-import-no-number-${t.suffix}`,
    ).expect(422);
    // All or nothing: the valid first row is not written either.
    expect(await counts()).toEqual(before);
  });

  it('keeps values written to the live word after its last revision', async () => {
    const hanzi = randomHanzi();
    const id = await publishedWord(row({ hanzi, hanViet: null }));
    // What the approved-lot and provenance imports do: no revision.
    await t.prisma.word.update({
      where: { id },
      data: { hanViet: 'lô đã duyệt', traditional: '測試' },
    });
    await importRows(
      [
        row({
          hanzi,
          hanViet: undefined,
          meanings: [{ meaningVi: 'nghĩa khác' }],
        }),
      ],
      'live-values',
    );
    expect((await latestSnapshot(id)).snapshot).toMatchObject({
      hanViet: 'lô đã duyệt',
      traditional: '測試',
    });
  });

  it('keeps the key of the row when a pending revision changes it', async () => {
    const hanzi = randomHanzi();
    const id = await publishedWord(row({ hanzi }));
    await t
      .admin('post', `/admin/cms/words/${id}/revisions`)
      .send(row({ hanzi, pinyinTone: 'ce4 shi2', traditional: '測' }))
      .expect(201);
    await importRows(
      [row({ hanzi, meanings: [{ meaningVi: 'sửa từ tệp' }] })],
      'pending-key',
    );
    expect((await latestSnapshot(id)).snapshot).toMatchObject({
      pinyinTone: 'ce4 shi4',
      // Not part of the key: the pending value stays.
      traditional: '測',
      meanings: [expect.objectContaining({ meaningVi: 'sửa từ tệp' })],
    });
  });

  it('prefers the live word over an archived twin and refuses to pick between two live ones', async () => {
    const [hanzi, twice] = [randomHanzi(), randomHanzi()];
    const base = { pinyinNormalized: 'ce shi', pinyinTone: 'ce4 shi4' };
    await t.prisma.word.create({
      data: {
        ...base,
        hanzi,
        pinyin: 'ce shi',
        status: 'archived',
        deletedAt: new Date(),
      },
    });
    const live = await t.prisma.word.create({
      data: { ...base, hanzi, pinyin: 'ceshi' },
    });
    await t.prisma.word.createMany({
      data: [
        { ...base, hanzi: twice, pinyin: 'ce shi' },
        { ...base, hanzi: twice, pinyin: 'ceshi' },
      ],
    });
    const result = await importRows([row({ hanzi })], 'twin');
    expect(result.words[0]).toMatchObject({ id: live.id, action: 'updated' });
    const response = await preview(payload([row({ hanzi: twice })])).expect(
      201,
    );
    expect(response.body.data.errors).toEqual([
      { rowNumber: 1, code: 'WORD_MATCH_AMBIGUOUS', path: 'hanzi' },
    ]);
  });

  it('refuses an archived word and a tone it cannot match', async () => {
    const [archived, toneless, toned] = [
      randomHanzi(),
      randomHanzi(),
      randomHanzi(),
    ];
    const base = { pinyin: 'ce shi', pinyinNormalized: 'ce shi' };
    await t.prisma.word.createMany({
      data: [
        {
          ...base,
          hanzi: archived,
          pinyinTone: 'ce4 shi4',
          status: 'archived',
          deletedAt: new Date(),
        },
        { ...base, hanzi: toneless, pinyinTone: null },
        { ...base, hanzi: toned, pinyinTone: 'ce4 shi4' },
      ],
    });
    const body = payload([
      row({ hanzi: archived }),
      row({ hanzi: toneless }),
      row({ hanzi: toned, pinyinTone: null }),
      // Another reading of the same characters is another word.
      row({ hanzi: toned, pinyinTone: 'ce4 shi2' }),
    ]);
    const response = await preview(body).expect(201);
    expect(response.body.data).toMatchObject({ validRows: 1, newWords: 1 });
    expect(response.body.data.errors).toEqual([
      { rowNumber: 1, code: 'WORD_ARCHIVED', path: 'hanzi' },
      { rowNumber: 2, code: 'WORD_TONE_AMBIGUOUS', path: 'pinyinTone' },
      { rowNumber: 3, code: 'WORD_TONE_AMBIGUOUS', path: 'pinyinTone' },
    ]);
    const before = await counts();
    const rejected = await commit(
      body,
      response.body.data.previewHash as string,
      `w-import-refused-${t.suffix}`,
    ).expect(422);
    expect(rejected.body.error.code).toBe('IMPORT_VALIDATION_FAILED');
    expect(await counts()).toEqual(before);
  });

  it('rejects a changed payload (409), a missing key (422) and 151 rows (400) without writes', async () => {
    const body = payload([row()]);
    const hash = await hashOf(body);
    const before = await counts();
    await commit(
      { ...body, rows: [row()] },
      hash,
      `w-import-changed-${t.suffix}`,
    ).expect(409);
    await commit(body, hash).expect(422);
    await preview(payload(Array.from({ length: 151 }, () => row()))).expect(
      400,
    );
    expect(await counts()).toEqual(before);
  });

  it('writes nothing when a later row fails in the database', async () => {
    const body = payload([row(), row()]);
    const hash = await hashOf(body);
    const before = await counts();
    // The second word violates a real CHECK of "Word" inside the transaction.
    await t.prisma.$executeRawUnsafe(
      `ALTER TABLE "Word" ADD CONSTRAINT "word_import_e2e_check" CHECK ("hanzi" <> '${String(body.rows[1].hanzi)}') NOT VALID`,
    );
    try {
      await commit(body, hash, `w-import-atomic-${t.suffix}`).expect(500);
    } finally {
      await t.prisma.$executeRawUnsafe(
        `ALTER TABLE "Word" DROP CONSTRAINT "word_import_e2e_check"`,
      );
    }
    expect(await counts()).toEqual(before);
  });

  it('lets two concurrent imports of one word create it once', async () => {
    const same = row();
    const [a, b] = [payload([same]), payload([same])];
    const [hashA, hashB] = [await hashOf(a), await hashOf(b)];
    const results = await Promise.all([
      commit(a, hashA, `w-import-race-a-${t.suffix}`),
      commit(b, hashB, `w-import-race-b-${t.suffix}`),
    ]);
    // Serialised by the DataSource lock: the second finds the word unchanged.
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    await expect(
      t.prisma.word.count({ where: { hanzi: String(same.hanzi) } }),
    ).resolves.toBe(1);
  });

  it('re-checks the admin inside the transaction', async () => {
    const body = payload([row()]);
    const hash = await hashOf(body);
    const service = t.app.get(WordImportService);
    const demoted = await t.prisma.user.create({
      data: {
        email: `w-import-demoted-${t.suffix}@example.com`,
        password: 'not-a-real-hash',
        role: 'user',
      },
      select: { id: true },
    });
    const before = await counts();
    await expect(
      service.commit(
        { id: demoted.id, role: 'admin' },
        { ...body, previewHash: hash },
        `w-import-demoted-${t.suffix}`,
        { correlationId: 'w-import-demoted' },
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(await counts()).toEqual(before);
  });
});
