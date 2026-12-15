/// <reference types="jest" />

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';

import { MeaningBatchAdminService } from '../src/modules/cms/meaning-batch-admin.service';
import {
  importMeaningBatch,
  loadHsk1LexiconFromDb,
  rollbackMeaningBatch,
} from '../src/modules/content-hsk1/import-meaning-batch';
import {
  buildMeaningLexicon,
  type MeaningBatch,
  meaningBatchContentSha256,
  validateMeaningBatch,
} from '../src/modules/content-hsk1/meaning-batch';
import { CmsAdminE2e, describeActorRecheck } from './utils/cms-admin-e2e';

/** Fixture HSK1 words (hanzi, Word.pinyin, pinyinTone); nothing read from final_words.json. */
const WORDS = [
  ['我', 'wo', 'wo3'],
  ['你', 'ni', 'ni3'],
  ['是', 'shi', 'shi4'],
  ['好', 'hao', 'hao3'],
  ['学生', 'xue sheng', 'xue2 sheng1'],
] as const;

const hcmToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

function makeBatch(
  nn: string,
  entries: MeaningBatch['entries'],
  review: Partial<MeaningBatch['review']> = {},
): MeaningBatch {
  return {
    schemaVersion: 1,
    batchId: `hsk1-vi-${nn}`,
    lessons: [1],
    dataSource: {
      code: `HSK30_VI_HSK1_B${nn}`,
      name: `Nghĩa tiếng Việt HSK1 lô ${nn}`,
      version: '1',
      license: 'Original content authored for HSK 3.0 APP',
      attribution: 'HSK 3.0 APP',
      notes: 'e2e',
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
      notes: [],
      ...review,
    },
    properNames: [],
    entries,
  };
}

const WO = {
  hanzi: '我',
  pinyin: 'wǒ',
  partOfSpeech: 'đại từ',
  meaningVi: 'tôi, mình',
  examples: [
    {
      hanzi: '我是学生。',
      pinyin: 'Wǒ shì xuéshēng.',
      translationVi: 'Tôi là học sinh.',
    },
  ],
};
const XUESHENG = {
  hanzi: '学生',
  pinyin: 'xuéshēng',
  partOfSpeech: 'danh từ',
  meaningVi: 'học sinh',
  examples: [
    {
      hanzi: '你是学生。',
      pinyin: 'Nǐ shì xuéshēng.',
      translationVi: 'Bạn là học sinh.',
    },
  ],
};
const HAO = {
  hanzi: '好',
  pinyin: 'hǎo',
  partOfSpeech: 'tính từ',
  meaningVi: 'tốt, hay',
  examples: [
    { hanzi: '你好。', pinyin: 'Nǐ hǎo.', translationVi: 'Chào bạn.' },
  ],
};
const NI = {
  hanzi: '你',
  pinyin: 'nǐ',
  partOfSpeech: 'đại từ',
  meaningVi: 'bạn',
  examples: [
    { hanzi: '你是我。', pinyin: 'Nǐ shì wǒ.', translationVi: 'Bạn là tôi.' },
  ],
};
/** Câu ví dụ trùng `我是学生。` của lô B97 đang nạp. */
const SHI = {
  hanzi: '是',
  pinyin: 'shì',
  partOfSpeech: 'động từ',
  meaningVi: 'là',
  examples: [
    {
      hanzi: '我是学生。',
      pinyin: 'Wǒ shì xuéshēng.',
      translationVi: 'Tôi là học sinh.',
    },
  ],
};

/**
 * M1.2a admin (Q460): duyệt cả lô như `content:import:meanings`, người duyệt
 * là admin đang đăng nhập (Q185), tự duyệt được nhưng có cờ (Q89).
 */
describe('CMS meaning batches (M1.2a, Q460) E2E', () => {
  const t = CmsAdminE2e.setup();
  const { admin } = t;
  const wordIds = new Map<string, number>();
  let key = 0;
  const nextKey = () => `mb-${t.suffix}-${++key}`;
  const recheck = { jobId: 0 };

  const upload = (batch: MeaningBatch, idempotencyKey = nextKey()) =>
    admin('post', '/admin/cms/meaning-batches')
      .set('Idempotency-Key', idempotencyKey)
      .send({ fileName: `${batch.batchId}.json`, batch });

  const approve = (id: number, contentSha256: string) =>
    admin('post', `/admin/cms/meaning-batches/${id}/approve`).send({
      contentSha256,
      confirmed: true,
    });

  const publicVi = async (hanzi: string) => {
    const response = await request(t.app.getHttpServer())
      .get(`/api/v1/dictionary/words/${wordIds.get(hanzi)}`)
      .expect(200);
    const data = response.body.data as {
      meanings: Array<{ vi: string | null }>;
      examples: Array<{ hanzi: string }>;
    };
    return {
      vi: data.meanings.map((m) => m.vi),
      examples: data.examples.map((e) => e.hanzi),
    };
  };

  beforeAll(async () => {
    const level = await t.ensureLevel('HSK1');
    for (const [hanzi, pinyin, pinyinTone] of WORDS) {
      const word = await t.prisma.word.upsert({
        where: { hanzi_pinyin_pinyinTone: { hanzi, pinyin, pinyinTone } },
        update: { status: 'published', deletedAt: null },
        create: {
          hanzi,
          pinyin,
          pinyinNormalized: pinyin,
          pinyinTone,
          status: 'published',
          publishedAt: new Date(),
          meanings: {
            create: { meaningOrder: 1, meaningEn: `${hanzi} (en)` },
          },
        },
        select: { id: true },
      });
      await t.prisma.wordLevel.upsert({
        where: { wordId_levelId: { wordId: word.id, levelId: level.id } },
        update: {},
        create: { wordId: word.id, levelId: level.id },
      });
      wordIds.set(hanzi, word.id);
    }
    const ready = await t.app
      .get(MeaningBatchAdminService)
      .upload(
        { id: t.adminId, role: 'admin' },
        { fileName: 'recheck.json', batch: makeBatch('90', [NI]) },
        nextKey(),
        { correlationId: `mb-recheck-${t.suffix}` },
      );
    recheck.jobId = (ready as { data: { id: number } }).data.id;
  });

  it('refuses a batch of another level with 400 and its own code; HSK1 still passes', async () => {
    const hsk2 = JSON.parse(
      readFileSync(
        join(__dirname, '../content/hsk2/meanings/batch-01.json'),
        'utf8',
      ),
    ) as MeaningBatch;
    const refused = await upload(hsk2).expect(400);
    expect(refused.body.error.code).toBe('MEANING_BATCH_LEVEL_MISMATCH');
    expect(
      await t.prisma.importJob.count({
        where: { fileName: 'hsk2-vi-01.json' },
      }),
    ).toBe(0);
    await upload(makeBatch('88', [HAO])).expect(201);
  });

  it('guards every route: 401 anonymous, 403 learner', async () => {
    await t.expectGuarded([
      ['get', '/admin/cms/meaning-batches'],
      ['post', '/admin/cms/meaning-batches'],
      ['get', '/admin/cms/meaning-batches/1'],
      ['post', '/admin/cms/meaning-batches/1/approve'],
      ['post', '/admin/cms/meaning-batches/1/reject'],
      ['post', '/admin/cms/meaning-batches/rollback'],
    ]);
  });

  it('builds the lexicon from DB like the file lexicon of the same rows', async () => {
    const fromDb = await loadHsk1LexiconFromDb(t.prisma);
    const fromFile = buildMeaningLexicon(
      WORDS.map(([hanzi, pinyin, tone]) => ({
        hanzi,
        pinyin,
        pinyin_tone: tone,
        level: 'HSK1',
      })),
      'HSK1',
    );
    for (const [hanzi] of WORDS) {
      expect(fromDb.readings.get(hanzi)).toEqual(fromFile.readings.get(hanzi));
    }
    for (const syllable of fromFile.syllables) {
      expect(fromDb.syllables.has(syllable)).toBe(true);
    }
    const batch = makeBatch('99', [WO, XUESHENG, HAO]);
    expect(validateMeaningBatch(batch, fromDb)).toEqual(
      validateMeaningBatch(batch, fromFile),
    );
    expect(validateMeaningBatch(batch, fromDb)).toEqual([]);
  });

  it('upload → diff → approve by the signed-in admin → public → rollback → re-upload', async () => {
    // AI-filled approval in the body is ignored (Q185): the batch stays pending.
    const batch = makeBatch('97', [WO, XUESHENG, HAO], {
      status: 'approved',
      reviewer: 'AI agent',
      reviewedAt: '2026-01-01',
    });
    const sha = meaningBatchContentSha256(batch);

    await admin('post', '/admin/cms/meaning-batches')
      .send({ fileName: 'x.json', batch })
      .expect(422);
    const idemKey = nextKey();
    const created = await upload(batch, idemKey).expect(201);
    expect(created.body.data).toMatchObject({
      status: 'ready',
      contentSha256: sha,
      batchId: 'hsk1-vi-97',
      dataSourceCode: 'HSK30_VI_HSK1_B97',
      entries: 3,
      issues: [],
      idempotent: false,
    });
    const id = created.body.data.id as number;
    const job = await t.prisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(job).toMatchObject({
      entityType: 'word',
      status: 'ready',
      fileChecksum: sha,
      idempotencyKey: idemKey,
      createdById: t.adminId,
    });
    expect(job.summary).toMatchObject({
      contentSha256: sha,
      batch: { review: { status: 'pending', reviewer: null } },
    });

    // Same key replays; same content under a new key is a duplicate.
    const replay = await upload(batch, idemKey).expect(201);
    expect(replay.body.data).toMatchObject({ id, idempotent: true });
    const duplicate = await upload(batch).expect(409);
    expect(duplicate.body.error.code).toBe('MEANING_BATCH_DUPLICATE');

    const list = await admin(
      'get',
      '/admin/cms/meaning-batches?status=ready',
    ).expect(200);
    expect(list.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id,
          batchId: 'hsk1-vi-97',
          status: 'ready',
          origin: 'cms',
          entries: 3,
          reviewer: null,
        }),
      ]),
    );

    const detail = await admin(
      'get',
      `/admin/cms/meaning-batches/${id}`,
    ).expect(200);
    expect(detail.body.data.plan).toMatchObject({
      meaningsToCreate: 3,
      examplesToCreate: 3,
      contentSha256: sha,
    });
    expect(detail.body.data.diff[0]).toEqual({
      hanzi: '我',
      pinyin: 'wǒ',
      wordId: wordIds.get('我'),
      current: [
        { order: 1, meaningVi: null, meaningEn: '我 (en)', source: null },
      ],
      proposed: { meaningVi: 'tôi, mình', partOfSpeech: 'đại từ' },
      change: 'new',
      examples: 1,
    });

    const mismatch = await approve(id, 'f'.repeat(64)).expect(409);
    expect(mismatch.body.error.code).toBe('MEANING_BATCH_HASH_MISMATCH');
    expect((await publicVi('我')).vi).not.toContain('tôi, mình');

    const approved = await approve(id, sha).expect(201);
    expect(approved.body.data).toMatchObject({
      reviewer: 'admin',
      reviewedAt: hcmToday(),
      selfApproved: true,
      plan: { meaningsToCreate: 3, exampleStatus: 'published' },
    });
    const done = await t.prisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(done).toMatchObject({
      status: 'completed',
      reviewedById: t.adminId,
      importedRows: 3,
    });
    expect(done.reviewedAt).toBeInstanceOf(Date);
    const source = await t.prisma.dataSource.findUniqueOrThrow({
      where: { code: 'HSK30_VI_HSK1_B97' },
    });
    expect(done.dataSourceId).toBe(source.id);
    expect(source.contentHash).toBe(sha);
    expect(source.notes).toContain(
      `Người duyệt: admin; ngày duyệt: ${hcmToday()}; contentSha256: ${sha}.`,
    );
    expect(await publicVi('我')).toEqual({
      vi: [null, 'tôi, mình'],
      examples: ['我是学生。'],
    });

    const again = await approve(id, sha).expect(409);
    expect(again.body.error.code).toBe('MEANING_BATCH_NOT_READY');
    const after = await admin('get', `/admin/cms/meaning-batches/${id}`).expect(
      200,
    );
    expect(after.body.data.diff[0].change).toBe('same-source-exists');

    const notLoaded = await admin('post', '/admin/cms/meaning-batches/rollback')
      .send({ dataSourceCode: 'HSK30_VI_HSK1_B90', reason: 'chưa nạp' })
      .expect(409);
    expect(notLoaded.body.error.code).toBe('MEANING_BATCH_NOT_LOADED');
    await admin('post', '/admin/cms/meaning-batches/rollback')
      .send({ dataSourceCode: 'CC_CEDICT', reason: 'không được' })
      .expect(400);

    const rolledBack = await admin(
      'post',
      '/admin/cms/meaning-batches/rollback',
    )
      .send({ dataSourceCode: 'HSK30_VI_HSK1_B97', reason: 'sai nghĩa' })
      .expect(201);
    expect(rolledBack.body.data.counts).toEqual({ examples: 3, meanings: 3 });
    expect(await publicVi('我')).toEqual({ vi: [null], examples: [] });
    expect(
      (
        await t.prisma.dataSource.findUniqueOrThrow({
          where: { code: 'HSK30_VI_HSK1_B97' },
        })
      ).contentHash,
    ).toBeNull();
    const rolledJob = await t.prisma.importJob.findUniqueOrThrow({
      where: { id },
    });
    expect(rolledJob.status).toBe('rolled_back');
    expect(rolledJob.summary).toMatchObject({
      rollback: { by: t.adminId, reason: 'sai nghĩa', counts: { meanings: 3 } },
    });
    await admin('post', '/admin/cms/meaning-batches/rollback')
      .send({ dataSourceCode: 'HSK30_VI_HSK1_B97', reason: 'lần hai' })
      .expect(409);

    // Re-upload is the only way to load a rolled-back batch again.
    const reupload = await upload(batch).expect(201);
    expect(reupload.body.data.status).toBe('ready');
    await approve(reupload.body.data.id as number, sha).expect(201);
    expect((await publicVi('我')).vi).toEqual([null, 'tôi, mình']);
  });

  it('stores a batch that fails validation as failed with its issues', async () => {
    const bad = makeBatch('96', [
      { ...WO, meaningVi: 'Tôi.' },
      { ...NI, hanzi: '猫', pinyin: 'māo', examples: NI.examples },
    ]);
    const created = await upload(bad).expect(201);
    expect(created.body.data.status).toBe('failed');
    const codes = (created.body.data.issues as Array<{ code: string }>).map(
      (i) => i.code,
    );
    expect(codes).toEqual(
      expect.arrayContaining([
        'meaning_capitalized',
        'meaning_trailing_period',
        'word_not_found',
      ]),
    );
    const id = created.body.data.id as number;
    const detail = await admin(
      'get',
      `/admin/cms/meaning-batches/${id}`,
    ).expect(200);
    expect(detail.body.data.plan).toBeNull();
    expect(detail.body.data.diff[1]).toMatchObject({
      hanzi: '猫',
      wordId: null,
      change: 'unresolved',
    });
    const blocked = await approve(id, meaningBatchContentSha256(bad)).expect(
      409,
    );
    expect(blocked.body.error.code).toBe('MEANING_BATCH_NOT_READY');
  });

  it('rejects a batch: cancelled, then it cannot be approved', async () => {
    const batch = makeBatch('94', [NI]);
    const created = await upload(batch).expect(201);
    expect(created.body.data.status).toBe('ready');
    const id = created.body.data.id as number;
    await admin('post', `/admin/cms/meaning-batches/${id}/reject`)
      .send({ note: 'x' })
      .expect(400);
    await admin('post', `/admin/cms/meaning-batches/${id}/reject`)
      .send({ note: 'Nghĩa chưa sát' })
      .expect(201);
    expect(
      (await t.prisma.importJob.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('cancelled');
    await approve(id, meaningBatchContentSha256(batch)).expect(409);
  });

  // Before batch 95: 你 has no loaded example yet.
  it.each([
    ['no name', null],
    ['a blank name', '   '],
    ['an email as the name', 'someone@example.com'],
  ])('never stores an email when the reviewer has %s', async (label, name) => {
    const code = 'HSK30_VI_HSK1_B96';
    const email = `mb-noname-${label.length}-${t.suffix}@example.com`;
    const reviewer = await t.prisma.user.create({
      data: { email, name, password: 'not-a-real-hash', role: 'admin' },
      select: { id: true },
    });
    const batch = makeBatch('96', [{ ...NI, meaningVi: `bạn (${label})` }]);
    const id = (await upload(batch).expect(201)).body.data.id as number;
    const approved = await t.app
      .get(MeaningBatchAdminService)
      .approve(
        { id: reviewer.id, role: 'admin' },
        id,
        { contentSha256: meaningBatchContentSha256(batch), confirmed: true },
        { correlationId: `mb-96-${t.suffix}` },
      );
    try {
      expect(approved.data.reviewer).toBe(`admin #${reviewer.id}`);
      const stored = JSON.stringify([
        await t.prisma.dataSource.findUniqueOrThrow({ where: { code } }),
        await t.prisma.importJob.findUniqueOrThrow({ where: { id } }),
        await t.prisma.auditLog.findMany({
          where: { action: 'meaning_batch.approved', targetId: String(id) },
          select: { afterSummary: true },
        }),
      ]);
      expect(stored).toContain(`admin #${reviewer.id}`);
      expect(stored).not.toContain(email);
      expect(stored).not.toContain('someone@example.com');
      const detail = await admin(
        'get',
        `/admin/cms/meaning-batches/${id}`,
      ).expect(200);
      expect(detail.body.data.reviewedBy).toEqual({
        id: reviewer.id,
        name: `admin #${reviewer.id}`,
      });
    } finally {
      await rollbackMeaningBatch(t.prisma, code, { dryRun: false });
    }
  });

  it('lets only one of two concurrent approvals through', async () => {
    const batch = makeBatch('95', [NI]);
    const sha = meaningBatchContentSha256(batch);
    const id = (await upload(batch).expect(201)).body.data.id as number;
    const statuses = (
      await Promise.all([approve(id, sha), approve(id, sha)])
    ).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 409]);
    expect(
      await t.prisma.wordMeaning.count({
        where: { dataSource: { code: 'HSK30_VI_HSK1_B95' } },
      }),
    ).toBe(1);
  });

  it('rejects an example sentence already loaded by another batch (like content:check:meanings)', async () => {
    const created = await upload(makeBatch('89', [SHI])).expect(201);
    expect(created.body.data.status).toBe('failed');
    expect(created.body.data.issues).toEqual([
      expect.objectContaining({
        code: 'example_duplicate',
        path: 'entries[0].examples[0].hanzi',
      }),
    ]);
  });

  it('import failure, another reviewer, CLI rollback + re-approve, rollback all, CLI reload', async () => {
    const code = 'HSK30_VI_HSK1_B98';
    // 是 has no loaded example yet: WordExample (wordId, orderIndex) is unique.
    const shi = (meaningVi: string) => ({
      ...SHI,
      meaningVi,
      examples: [
        { hanzi: '是我。', pinyin: 'Shì wǒ.', translationVi: 'Là tôi.' },
      ],
    });
    const x = makeBatch('98', [shi('là')]);
    const y = makeBatch('98', [shi('là, phải')]);
    const service = t.app.get(MeaningBatchAdminService);
    const other = await t.prisma.user.create({
      data: {
        email: `mb-reviewer-${t.suffix}@example.com`,
        name: 'Người duyệt hai',
        password: 'not-a-real-hash',
        role: 'admin',
      },
      select: { id: true },
    });
    const ctx = { correlationId: `mb-98-${t.suffix}` };
    const meanings = () =>
      t.prisma.wordMeaning.count({ where: { dataSource: { code } } });

    // Q89: another admin approving is not a self-approval.
    const xId = (await upload(x).expect(201)).body.data.id as number;
    const byOther = await service.approve(
      { id: other.id, role: 'admin' },
      xId,
      { contentSha256: meaningBatchContentSha256(x), confirmed: true },
      ctx,
    );
    expect(byOther.data).toMatchObject({
      selfApproved: false,
      reviewer: 'Người duyệt hai',
    });

    // Same DataSource, other content: the import refuses, job stays ready.
    const ySha = meaningBatchContentSha256(y);
    const yId = (await upload(y).expect(201)).body.data.id as number;
    const audits = () =>
      t.prisma.auditLog.count({
        where: { action: 'meaning_batch.approved', targetId: String(yId) },
      });
    const failed = await approve(yId, ySha).expect(409);
    expect(failed.body.error.code).toBe('MEANING_BATCH_IMPORT_FAILED');
    const yJob = await t.prisma.importJob.findUniqueOrThrow({
      where: { id: yId },
    });
    expect(yJob.status).toBe('ready');
    expect(yJob.summary).toMatchObject({
      lastError: expect.stringContaining('nội dung khác'),
    });
    expect(await audits()).toBe(0);
    expect(await meanings()).toBe(1);
    const yDetail = await admin(
      'get',
      `/admin/cms/meaning-batches/${yId}`,
    ).expect(200);
    expect(yDetail.body.data.plan).toBeNull();
    expect(yDetail.body.data.planError).toEqual(
      expect.stringContaining('nội dung khác'),
    );
    expect(yDetail.body.data.lastError).toEqual(
      expect.stringContaining('nội dung khác'),
    );

    // CLI `--rollback` bypasses the service: job x stays `completed`.
    await rollbackMeaningBatch(t.prisma, code, { dryRun: false });
    await approve(yId, ySha).expect(201);
    expect(await meanings()).toBe(1);
    expect(
      await t.prisma.importJob.count({
        where: { id: { in: [xId, yId] }, status: 'completed' },
      }),
    ).toBe(2);

    // A word import (M5.4) on the same source is no meaning batch.
    const wordImport = await t.prisma.importJob.create({
      data: {
        entityType: 'word',
        status: 'completed',
        idempotencyKey: `mb-word-import-${t.suffix}`,
        fileName: 'words.json',
        fileChecksum: 'f'.repeat(64),
        dataSource: { connect: { code } },
        summary: { contractVersion: 'word-import-v1', words: [] },
      },
      select: { id: true },
    });
    const rolled = await admin('post', '/admin/cms/meaning-batches/rollback')
      .send({ dataSourceCode: code, reason: 'gỡ hết' })
      .expect(201);
    await expect(
      t.prisma.importJob.findUniqueOrThrow({ where: { id: wordImport.id } }),
    ).resolves.toMatchObject({ status: 'completed' });
    expect(rolled.body.data.importJobId).toBe(yId);
    const jobs = await t.prisma.importJob.findMany({
      where: { id: { in: [xId, yId] } },
      select: { status: true },
    });
    expect(jobs.map((j) => j.status)).toEqual(['rolled_back', 'rolled_back']);

    // CLI reloads x: the live batch shows as a CLI row next to the CMS jobs.
    await importMeaningBatch(
      t.prisma,
      {
        ...x,
        review: {
          status: 'approved',
          reviewer: 'Khổng Văn Hào',
          reviewedAt: '2026-12-01',
          contentSha256: meaningBatchContentSha256(x),
          notes: [],
        },
      },
      await loadHsk1LexiconFromDb(t.prisma),
      { fileName: 'batch-98.json', dryRun: false },
    );
    const list = await admin(
      'get',
      '/admin/cms/meaning-batches?limit=100',
    ).expect(200);
    expect(
      (
        list.body.data as Array<{
          dataSourceCode: string;
          origin: string;
          status: string;
        }>
      )
        .filter((row) => row.dataSourceCode === code)
        .map((row) => [row.origin, row.status])
        .sort(),
    ).toEqual([
      ['cli', 'approved'],
      ['cms', 'rolled_back'],
      ['cms', 'rolled_back'],
    ]);
  });

  it('lists CLI-loaded batches with their reviewer from the DataSource notes', async () => {
    await t.prisma.dataSource.create({
      data: {
        code: 'HSK30_VI_HSK1_B93',
        name: 'CLI lô 93',
        version: '1',
        contentHash: 'a'.repeat(64),
        importedAt: new Date(),
        notes:
          'Lô hsk1-vi-93 (batch-93.json), bài 1.\nNgười duyệt: Khổng Văn Hào; ngày duyệt: 2026-11-17; contentSha256: x.',
      },
    });
    const list = await admin(
      'get',
      '/admin/cms/meaning-batches?limit=100',
    ).expect(200);
    expect(list.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: null,
          batchId: 'hsk1-vi-93',
          dataSourceCode: 'HSK30_VI_HSK1_B93',
          status: 'approved',
          origin: 'cli',
          reviewer: 'Khổng Văn Hào',
          reviewedAt: '2026-11-17',
        }),
      ]),
    );
    const approvedOnly = await admin(
      'get',
      '/admin/cms/meaning-batches?status=approved',
    ).expect(200);
    expect(
      (approvedOnly.body.data as Array<{ origin: string }>).every(
        (row) => row.origin === 'cli',
      ),
    ).toBe(true);
  });

  it('audits every mutation', async () => {
    const actions = await t.prisma.auditLog.groupBy({
      by: ['action'],
      where: { action: { startsWith: 'meaning_batch.' }, actorId: t.adminId },
      _count: true,
    });
    expect(
      Object.fromEntries(actions.map((a) => [a.action, a._count])),
    ).toMatchObject({
      'meaning_batch.uploaded': expect.any(Number),
      'meaning_batch.approved': 4,
      'meaning_batch.rejected': 1,
      'meaning_batch.rolled_back': 2,
    });
  });

  describeActorRecheck(t, [
    [
      'upload',
      (a) =>
        t.app
          .get(MeaningBatchAdminService)
          .upload(
            a,
            { fileName: 'r.json', batch: makeBatch('91', [NI]) },
            `mb-recheck-${a.id}-${t.suffix}`,
            { correlationId: 'mb-r' },
          ),
    ],
    [
      'approve',
      (a) =>
        t.app.get(MeaningBatchAdminService).approve(
          a,
          recheck.jobId,
          {
            contentSha256: meaningBatchContentSha256(makeBatch('90', [NI])),
            confirmed: true,
          },
          { correlationId: 'mb-r' },
        ),
    ],
    [
      'reject',
      (a) =>
        t.app
          .get(MeaningBatchAdminService)
          .reject(
            a,
            recheck.jobId,
            { note: 'không' },
            { correlationId: 'mb-r' },
          ),
    ],
    [
      'rollback',
      (a) =>
        t.app
          .get(MeaningBatchAdminService)
          .rollback(
            a,
            { dataSourceCode: 'HSK30_VI_HSK1_B97', reason: 'thử' },
            { correlationId: 'mb-r' },
          ),
    ],
  ]);
});
