/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import request from 'supertest';

import { QuestionImportService } from '../src/modules/cms/question-import.service';
import { PLACEMENT_MIN_POOL_PER_RUNG } from '../src/modules/placement/placement-ladder';
import { PlacementService } from '../src/modules/placement/placement.service';
import { isPlacementSnapshot } from '../src/modules/placement/placement-snapshot';
import { CmsAdminE2e, describeActorRecheck } from './utils/cms-admin-e2e';

// Placement is the learner route that reads the question bank directly.
process.env.PLACEMENT_ENABLED = 'true';

type Row = Record<string, unknown>;
type Payload = { dataSourceId: number; fileName: string; rows: Row[] };

const PREVIEW = '/admin/cms/question-imports/preview';
const COMMIT = '/admin/cms/question-imports';
const MISSING_ID = 2_147_483_000;

describe('M5.4 question import (A.8i, Q99/Q114)', () => {
  const t = CmsAdminE2e.setup();
  let levelId: number;
  let dataSourceId: number;
  let seq = 0;
  const liveIds: number[] = [];

  beforeAll(async () => {
    levelId = (await t.ensureLevel('HSK1')).id;
    dataSourceId = (
      await t.prisma.dataSource.create({
        data: {
          code: `QUESTION_IMPORT_${t.suffix}`,
          name: `Question import ${t.suffix}`,
          version: 'v1',
          license: 'test-only',
        },
      })
    ).id;
  });

  // question-authoring counts every HSK1 row: remove our fixtures as placement.e2e does.
  afterAll(async () => {
    const ids = (
      await t.prisma.question.findMany({
        where: { dataSourceId },
        select: { id: true },
      })
    )
      .map((question) => question.id)
      .concat(liveIds);
    await t.prisma.questionTag.deleteMany({
      where: { questionId: { in: ids } },
    });
    await t.prisma.question.deleteMany({ where: { id: { in: ids } } });
  });

  const row = (key: string, overrides: Row = {}): Row => ({
    sourceKey: `${key}-${t.suffix}`,
    type: 'mcq',
    skill: 'reading',
    levelId,
    content: `Câu nhập ${key} ${t.suffix}`,
    answers: {
      options: [
        { id: 'a', text: 'Xin chào' },
        { id: 'b', text: 'Tạm biệt' },
      ],
    },
    correctAnswer: { optionId: 'a' },
    tags: ['Nhập liệu'],
    ...overrides,
  });

  const payload = (rows: Row[]): Payload => ({
    dataSourceId,
    fileName: `questions-${t.suffix}-${++seq}.json`,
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

  async function counts() {
    const { prisma } = t;
    const [questions, revisions, tags, jobs, audits] = await Promise.all([
      prisma.question.count(),
      prisma.contentRevision.count(),
      prisma.questionTag.count(),
      prisma.importJob.count(),
      prisma.auditLog.count(),
    ]);
    return { questions, revisions, tags, jobs, audits };
  }

  it('guards preview and commit (401 anonymous, 403 learner)', async () => {
    await t.expectGuarded([
      ['post', PREVIEW],
      ['post', COMMIT],
    ]);
  });

  it('previews row errors with the question validator and writes nothing', async () => {
    const before = await counts();
    const body = payload([
      row('ok'),
      row('dup'),
      row('dup'),
      row('bad-type', { type: 'essay' }),
      row('no-level', { levelId: MISSING_ID }),
      row('no-audio', { audioId: MISSING_ID }),
      row('extra', { lessonId: 1 }),
      { ...row('bad-key'), sourceKey: 'has space' },
    ]);
    const response = await preview(body).expect(201);
    expect(response.body.data).toMatchObject({
      totalRows: 8,
      validRows: 1,
      invalidRows: 7,
      previewHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    expect(response.body.data.errors).toEqual([
      {
        rowNumber: 2,
        code: 'DUPLICATE_SOURCE_KEY_IN_BATCH',
        path: 'sourceKey',
      },
      {
        rowNumber: 3,
        code: 'DUPLICATE_SOURCE_KEY_IN_BATCH',
        path: 'sourceKey',
      },
      { rowNumber: 4, code: 'INVALID_QUESTION_TYPE', path: 'type' },
      { rowNumber: 5, code: 'LEVEL_NOT_FOUND', path: 'levelId' },
      { rowNumber: 6, code: 'MEDIA_NOT_USABLE', path: 'audioId' },
      { rowNumber: 7, code: 'UNEXPECTED_FIELD', path: '$.$unknown' },
      { rowNumber: 8, code: 'INVALID_SOURCE_KEY', path: 'sourceKey' },
    ]);
    // Same payload → same hash (canonical JSON).
    expect(await hashOf(body)).toBe(response.body.data.previewHash);
    expect(await counts()).toEqual(before);
  });

  it('treats an archived Level as missing on preview and commit', async () => {
    const level = await t.ensureLevel('HSK3');
    const original = await t.levelRow(level.id);
    try {
      await t.prisma.level.update({
        where: { id: level.id },
        data: { status: 'archived', deletedAt: new Date() },
      });
      const body = payload([row('archived-level', { levelId: level.id })]);
      const response = await preview(body).expect(201);
      expect(response.body.data.errors).toEqual([
        { rowNumber: 1, code: 'LEVEL_NOT_FOUND', path: 'levelId' },
      ]);
      const before = await counts();
      await commit(
        body,
        response.body.data.previewHash as string,
        `q-import-archived-level-${t.suffix}`,
      ).expect(422);
      expect(await counts()).toEqual(before);
    } finally {
      await t.restoreLevel(original);
    }
  });

  describe('commit', () => {
    const keys = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
    let committed: Payload;
    let hash: string;
    const idemKey = `q-import-${Date.now()}`;

    it('creates N draft questions with sourceKey, revision 1, tags, one job and one audit', async () => {
      committed = payload(keys.map((key) => row(key)));
      hash = await hashOf(committed);
      const before = await counts();
      const response = await commit(committed, hash, idemKey).expect(201);
      expect(response.body.data).toMatchObject({
        idempotent: false,
        importedRows: 6,
        importJob: {
          entityType: 'question',
          status: 'completed',
          dataSourceId,
          fileChecksum: hash,
          importedRows: 6,
          summary: {
            contractVersion: 'question-import-v1',
            atomicity: 'all_or_nothing',
            duplicatePolicy: 'reject',
            sourceKeys: keys.map((key) => `${key}-${t.suffix}`),
          },
        },
      });
      const questions = await t.prisma.question.findMany({
        where: { dataSourceId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          sourceKey: true,
          status: true,
          publishedAt: true,
          version: true,
          createdById: true,
          tags: { select: { tag: { select: { slug: true } } } },
        },
      });
      expect(questions).toHaveLength(6);
      for (const [index, question] of questions.entries()) {
        expect(question).toMatchObject({
          sourceKey: `${keys[index]}-${t.suffix}`,
          status: 'draft',
          publishedAt: null,
          version: 1,
          createdById: t.adminId,
          tags: [{ tag: { slug: 'nhap-lieu' } }],
        });
      }
      const ids = questions.map((question) => question.id);
      await expect(
        t.prisma.contentRevision.count({
          where: { entityType: 'question', entityId: { in: ids }, revision: 1 },
        }),
      ).resolves.toBe(6);
      const audits = await t.prisma.auditLog.findMany({
        where: { action: 'question.import_completed' },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorId: t.adminId,
        targetType: 'question_import_job',
        targetId: String(response.body.data.importJob.id),
      });
      expect(await counts()).toEqual({
        questions: before.questions + 6,
        revisions: before.revisions + 6,
        tags: before.tags + 6,
        jobs: before.jobs + 1,
        audits: before.audits + 1,
      });
    });

    it('replays the same key and payload idempotently', async () => {
      const before = await counts();
      const response = await commit(committed, hash, idemKey).expect(201);
      expect(response.body.data).toMatchObject({
        idempotent: true,
        importedRows: 6,
      });
      expect(await counts()).toEqual(before);
    });

    it('rejects the same key with a different payload (409)', async () => {
      const other = payload([row('other-1')]);
      const before = await counts();
      await commit(other, await hashOf(other), idemKey).expect(409);
      expect(await counts()).toEqual(before);
    });

    it('rejects an existing sourceKey of the same DataSource as a row error', async () => {
      const again = payload([row('c1'), row('fresh-1')]);
      const before = await counts();
      const response = await preview(again).expect(201);
      expect(response.body.data).toMatchObject({
        validRows: 1,
        invalidRows: 1,
      });
      expect(response.body.data.errors).toEqual([
        { rowNumber: 1, code: 'SOURCE_KEY_ALREADY_EXISTS', path: 'sourceKey' },
      ]);
      const rejected = await commit(
        again,
        response.body.data.previewHash as string,
        `q-import-again-${t.suffix}`,
      ).expect(422);
      expect(JSON.stringify(rejected.body)).toMatch(
        /SOURCE_KEY_ALREADY_EXISTS/u,
      );
      expect(await counts()).toEqual(before);
      await expect(
        t.prisma.question.count({
          where: { dataSourceId, sourceKey: `c1-${t.suffix}` },
        }),
      ).resolves.toBe(1);
    });

    it('keeps imported drafts out of the learner placement bank', async () => {
      const imported = await t.prisma.question.findMany({
        where: { dataSourceId },
        select: { id: true, status: true },
      });
      expect(imported).toHaveLength(6);
      expect(imported.every((q) => q.status === 'draft')).toBe(true);
      const importedIds = new Set(imported.map((q) => q.id));
      // Own published HSK1 rung: the route serves a question whatever other specs left.
      for (let index = 0; index < PLACEMENT_MIN_POOL_PER_RUNG; index += 1) {
        const live = await t.prisma.question.create({
          data: {
            content: `Câu live ${String(index)} ${t.suffix}`,
            type: 'mcq',
            skill: 'reading',
            levelId,
            answers: {
              options: [
                { id: 'a', text: '一' },
                { id: 'b', text: '二' },
              ],
            },
            correctAnswer: { optionId: 'a' },
            status: 'published',
            publishedAt: new Date(),
            version: 1,
          },
          select: { id: true },
        });
        liveIds.push(live.id);
      }

      // The bank the route draws from: every live fixture, no imported draft.
      const pool = (
        await t.app.get(PlacementService)['candidates'](t.prisma, levelId)
      ).map((candidate) => candidate.id);
      expect(pool).toEqual(expect.arrayContaining(liveIds));
      expect(pool.filter((id) => importedIds.has(id))).toEqual([]);

      const start = await request(t.app.getHttpServer())
        .post('/api/v1/onboarding/placements')
        .set('Authorization', `Bearer ${t.learnerToken}`)
        .send({ idempotencyKey: randomUUID() })
        .expect(201);
      const attempt = await t.prisma.placementAttempt.findUniqueOrThrow({
        where: { id: start.body.data.id as number },
      });
      if (!isPlacementSnapshot(attempt.detailSnapshot))
        throw new Error('no placement snapshot');
      const served = attempt.detailSnapshot.items.map((i) => i.questionId);
      expect(served.length).toBeGreaterThan(0);
      expect(served.filter((id) => importedIds.has(id))).toEqual([]);
    });
  });

  it('rejects a changed payload after preview (409) without writes', async () => {
    const body = payload([row('hash-1')]);
    const hash = await hashOf(body);
    const changed = {
      ...body,
      rows: [row('hash-1', { content: 'Đổi sau preview' })],
    };
    const before = await counts();
    await commit(changed, hash, `q-import-hash-${t.suffix}`).expect(409);
    expect(await counts()).toEqual(before);
  });

  it('rejects invalid rows on commit (422) and writes nothing', async () => {
    const body = payload([
      row('mixed-ok'),
      row('mixed-bad', { skill: 'cooking' }),
    ]);
    const before = await counts();
    await commit(
      body,
      await hashOf(body),
      `q-import-invalid-${t.suffix}`,
    ).expect(422);
    expect(await counts()).toEqual(before);
  });

  it('requires an Idempotency-Key on commit', async () => {
    const body = payload([row('nokey-1')]);
    const before = await counts();
    await commit(body, await hashOf(body)).expect(422);
    expect(await counts()).toEqual(before);
  });

  it('refuses more than 150 rows (400)', async () => {
    const body = payload(
      Array.from({ length: 151 }, (_, index) => row(`over-${index}`)),
    );
    await preview(body).expect(400);
    await commit(body, '0'.repeat(64), `q-import-over-${t.suffix}`).expect(400);
  });

  it('lets exactly one of two concurrent commits claim a sourceKey', async () => {
    const first = payload([row('race-1')]);
    const second = payload([row('race-1')]);
    const [hashA, hashB] = [await hashOf(first), await hashOf(second)];
    const results = await Promise.all([
      commit(first, hashA, `q-import-race-a-${t.suffix}`),
      commit(second, hashB, `q-import-race-b-${t.suffix}`),
    ]);
    const statuses = results.map((r) => r.status).sort();
    // The DataSource row lock serialises both: the loser sees the key in the app check.
    expect(statuses).toEqual([201, 422]);
    const loser = results.find((r) => r.status === 422);
    expect(JSON.stringify(loser?.body)).toMatch(/SOURCE_KEY_ALREADY_EXISTS/u);
    await expect(
      t.prisma.question.count({
        where: { dataSourceId, sourceKey: `race-1-${t.suffix}` },
      }),
    ).resolves.toBe(1);
  });

  it('enforces (dataSourceId, sourceKey) uniqueness in the database', async () => {
    const data = {
      content: `Câu unique ${t.suffix}`,
      type: 'mcq' as const,
      skill: 'reading' as const,
      levelId,
      answers: { options: [{ id: 'a', text: '一' }] },
      correctAnswer: { optionId: 'a' },
      dataSourceId,
      sourceKey: `db-unique-${t.suffix}`,
    };
    await t.prisma.question.create({ data });
    await expect(t.prisma.question.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  describeActorRecheck(t, [
    [
      'question import commit',
      async (actor) => {
        const body = payload([row(`recheck-${actor.id}`)]);
        return t.app
          .get(QuestionImportService)
          .commit(
            actor,
            { ...body, previewHash: await hashOf(body) },
            `q-import-recheck-${actor.id}-${t.suffix}`,
            { correlationId: 'q-import-recheck' },
          );
      },
    ],
  ]);
});
