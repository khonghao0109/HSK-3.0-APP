/// <reference types="jest" />

import { PrismaService } from '../src/prisma/prisma.service';
import { CmsAdminE2e, describeActorRecheck } from './utils/cms-admin-e2e';

/**
 * M5.4 (Q458): Level CMS (edit name/order, publish, archive guarded by
 * published children). Shared setup and Level restore rules: cms-admin-e2e.
 */
describe('CMS Level authoring (M5.4) E2E', () => {
  const t = CmsAdminE2e.setup();
  const { admin, ensureLevel, levelRow, restoreLevel, levelCounts } = t;
  const { storyPayload, createdStoryIds, suffix } = t;
  let prisma: PrismaService;
  let adminId: number;
  beforeAll(() => {
    prisma = t.prisma;
    adminId = t.adminId;
  });

  it('guards every level route: 401 without login, 403 for a learner', async () => {
    await t.expectGuarded([
      ['get', '/admin/cms/levels'],
      ['get', '/admin/cms/levels/1'],
      ['patch', '/admin/cms/levels/1'],
      ['post', '/admin/cms/levels/1/publish'],
      ['post', '/admin/cms/levels/1/archive'],
    ]);
  });

  it('lists levels with counts and edits name/order with audit, never code or bands', async () => {
    const level = await ensureLevel('HSK7_9');
    const original = await levelRow(level.id);
    try {
      const list = await admin('get', '/admin/cms/levels').expect(200);
      const listed = (
        list.body.data as Array<{ id: number; counts: object }>
      ).find((row) => row.id === level.id);
      expect(listed?.counts).toEqual({
        words: expect.any(Number),
        wordsWithAudio: expect.any(Number),
        lessons: expect.any(Number),
        publishedLessons: expect.any(Number),
        tests: expect.any(Number),
        publishedTests: expect.any(Number),
        stories: expect.any(Number),
        publishedStories: expect.any(Number),
      });
      const orders = (list.body.data as Array<{ orderIndex: number }>).map(
        (row) => row.orderIndex,
      );
      expect(orders).toEqual([...orders].sort((a, b) => a - b));

      const detail = await admin('get', `/admin/cms/levels/${level.id}`).expect(
        200,
      );
      const updatedAt = detail.body.data.updatedAt as string;

      for (const field of [
        { code: 'HSK6' },
        { minBand: 1 },
        { maxBand: 1 },
        { curriculumVersion: 'HSK_2_0' },
      ]) {
        const response = await admin('patch', `/admin/cms/levels/${level.id}`)
          .send({ expectedUpdatedAt: updatedAt, ...field })
          .expect(400);
        expect(response.body.error.code).toBe('REQUEST_VALIDATION_FAILED');
      }
      await admin('patch', `/admin/cms/levels/${level.id}`)
        .send({ name: 'No token' })
        .expect(400);

      const newName = `HSK 7-9 ${suffix}`;
      const patched = await admin('patch', `/admin/cms/levels/${level.id}`)
        .set('x-request-id', `m54-level-${suffix}`)
        .send({ expectedUpdatedAt: updatedAt, name: newName })
        .expect(200);
      expect(patched.body.data).toMatchObject({
        name: newName,
        code: 'HSK7_9',
        minBand: 7,
        maxBand: 9,
      });
      const audit = await prisma.auditLog.findFirst({
        where: {
          action: 'level.updated',
          targetType: 'level',
          targetId: String(level.id),
          actorId: adminId,
        },
        orderBy: { id: 'desc' },
      });
      expect(audit?.beforeSummary).toEqual({ name: original.name });
      expect(audit?.afterSummary).toEqual({ name: newName });

      const stale = await admin('patch', `/admin/cms/levels/${level.id}`)
        .send({ expectedUpdatedAt: updatedAt, name: `${newName} b` })
        .expect(409);
      expect(stale.body.error.code).toBe('CONTENT_CONCURRENT_UPDATE');

      const other = await ensureLevel('HSK1');
      const otherRow = await levelRow(other.id);
      const duplicate = await admin('patch', `/admin/cms/levels/${level.id}`)
        .send({
          expectedUpdatedAt: patched.body.data.updatedAt,
          orderIndex: otherRow.orderIndex,
        })
        .expect(409);
      expect(duplicate.body.error.code).toBe('CONTENT_UNIQUE_CONFLICT');

      const publish = await admin(
        'post',
        `/admin/cms/levels/${level.id}/publish`,
      ).expect(201);
      expect(publish.body.data.level.status).toBe('published');
      await admin('post', '/admin/cms/levels/2147483647/publish').expect(404);
      await admin('patch', '/admin/cms/levels/2147483647')
        .send({ expectedUpdatedAt: updatedAt, name: 'x' })
        .expect(404);
    } finally {
      await restoreLevel(original);
    }
    await expect(levelRow(level.id)).resolves.toMatchObject({
      code: 'HSK7_9',
      minBand: 7,
      maxBand: 9,
    });
  });

  it('publishes a draft level idempotently with audit', async () => {
    const level = await ensureLevel('HSK3');
    const original = await levelRow(level.id);
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'draft', publishedAt: null, deletedAt: null },
      });
      const first = await admin(
        'post',
        `/admin/cms/levels/${level.id}/publish`,
      ).expect(201);
      expect(first.body.data).toMatchObject({
        idempotent: false,
        level: { status: 'published', publishedById: adminId },
      });
      const second = await admin(
        'post',
        `/admin/cms/levels/${level.id}/publish`,
      ).expect(201);
      expect(second.body.data.idempotent).toBe(true);
      await expect(
        prisma.auditLog.count({
          where: {
            action: 'level.published',
            targetId: String(level.id),
            actorId: adminId,
          },
        }),
      ).resolves.toBe(1);
    } finally {
      await restoreLevel(original);
    }
  });

  it('refuses to archive a level with any published child, then archives it softly', async () => {
    const level = await ensureLevel('HSK2');
    const original = await levelRow(level.id);
    let restoreChildren = async () => {};
    let wordId: number | undefined;
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published', publishedAt: new Date(), deletedAt: null },
      });
      // Other suites may own published children of this shared Level: hide
      // them so each child kind below is the only blocker, restore in `finally`.
      restoreChildren = await hidePublishedChildren(level.id);
      const none = {
        lessons: 0,
        stories: 0,
        tests: 0,
        courseUnits: 0,
        videos: 0,
        questions: 0,
        grammarPoints: 0,
        examBlueprints: 0,
        questionSets: 0,
        words: 0,
      };
      const expectBlocked = async (kind: keyof typeof none) => {
        const blocked = await admin(
          'post',
          `/admin/cms/levels/${level.id}/archive`,
        ).expect(409);
        expect(blocked.body.error.code).toBe('LEVEL_HAS_PUBLISHED_CHILDREN');
        expect(blocked.body.error.details.children).toEqual({
          ...none,
          [kind]: 1,
        });
        await expect(levelRow(level.id)).resolves.toMatchObject({
          status: 'published',
          deletedAt: null,
        });
      };

      const story = await publishedStory(level.id);
      await expectBlocked('stories');
      await admin('post', `/admin/cms/stories/${story.id}/archive`).expect(201);

      const lesson = await prisma.lesson.create({
        data: {
          levelId: level.id,
          title: 'Published child lesson',
          orderIndex: 800_000_000 + Math.floor(Math.random() * 100_000_000),
          slug: `m54-child-lesson-${suffix}`,
          status: 'published',
        },
        select: { id: true },
      });
      expect((await levelCounts(level.id))?.publishedLessons).toBe(1);
      // ADR-009 C4: a Level-only lesson joins the HSK3_TOPIC unit of its
      // Level, created published like the Level when none exists. That unit
      // is a published child too; draft it so the lesson is the only blocker.
      const autoUnits = await prisma.courseUnit.findMany({
        where: { levelId: level.id, status: 'published', deletedAt: null },
        select: { id: true },
      });
      if (autoUnits.length > 0) {
        const both = await admin(
          'post',
          `/admin/cms/levels/${level.id}/archive`,
        ).expect(409);
        expect(both.body.error.details.children).toEqual({
          ...none,
          lessons: 1,
          courseUnits: autoUnits.length,
        });
        const unitIds = autoUnits.map((unit) => unit.id);
        await prisma.courseUnit.updateMany({
          where: { id: { in: unitIds } },
          data: { status: 'draft' },
        });
        const restoreHidden = restoreChildren;
        restoreChildren = async () => {
          await prisma.courseUnit.updateMany({
            where: { id: { in: unitIds } },
            data: { status: 'published' },
          });
          await restoreHidden();
        };
      }
      await expectBlocked('lessons');
      await prisma.lesson.update({
        where: { id: lesson.id },
        data: { status: 'archived', deletedAt: new Date() },
      });

      // Codes are CHECKed as HSKn-G### and never hard-deleted: take a free one.
      const taken = new Set(
        (
          await prisma.grammarPoint.findMany({
            where: { code: { startsWith: 'HSK2-G' } },
            select: { code: true },
          })
        ).map((row) => row.code),
      );
      const code = Array.from(
        { length: 1000 },
        (_, i) => `HSK2-G${String(999 - i).padStart(3, '0')}`,
      ).find((candidate) => !taken.has(candidate));
      const grammar = await prisma.grammarPoint.create({
        data: {
          code: code ?? 'HSK2-G000',
          levelId: level.id,
          orderIndex: 800_000_000 + Math.floor(Math.random() * 100_000_000),
          title: '是字句',
          pattern: 'A 是 B',
          status: 'published',
        },
        select: { id: true },
      });
      await expectBlocked('grammarPoints');
      await prisma.grammarPoint.update({
        where: { id: grammar.id },
        data: { status: 'archived' },
      });

      ({ id: wordId } = await prisma.word.create({
        data: {
          hanzi: '级',
          pinyin: 'jí',
          pinyinNormalized: 'ji',
          status: 'published',
          wordLevels: { create: { levelId: level.id } },
        },
        select: { id: true },
      }));
      await expectBlocked('words');
      await archiveWord(wordId);

      const archived = await admin(
        'post',
        `/admin/cms/levels/${level.id}/archive`,
      ).expect(201);
      expect(archived.body.data).toMatchObject({
        idempotent: false,
        level: { status: 'archived', code: 'HSK2', minBand: 2, maxBand: 2 },
      });
      expect(archived.body.data.level.deletedAt).not.toBeNull();
      await expect(
        prisma.level.findUnique({ where: { id: level.id } }),
      ).resolves.not.toBeNull();
      await expect(
        prisma.auditLog.count({
          where: { action: 'level.archived', targetId: String(level.id) },
        }),
      ).resolves.toBe(1);

      const again = await admin(
        'post',
        `/admin/cms/levels/${level.id}/archive`,
      ).expect(201);
      expect(again.body.data.idempotent).toBe(true);
      const republish = await admin(
        'post',
        `/admin/cms/levels/${level.id}/publish`,
      ).expect(409);
      expect(republish.body.error.code).toBe('CONTENT_ARCHIVED');
      const rename = await admin('patch', `/admin/cms/levels/${level.id}`)
        .send({
          expectedUpdatedAt: archived.body.data.level.updatedAt,
          name: 'Archived rename',
        })
        .expect(409);
      expect(rename.body.error.code).toBe('CONTENT_ARCHIVED');
      const listed = await admin('get', '/admin/cms/levels').expect(200);
      expect(
        (listed.body.data as Array<{ id: number }>).map((row) => row.id),
      ).not.toContain(level.id);
    } finally {
      if (wordId !== undefined) await archiveWord(wordId);
      await restoreChildren();
      await restoreLevel(original);
    }
  });

  describeActorRecheck(t, [
    [
      'updateLevel',
      async (a, s) =>
        s.levels.updateLevel(
          a,
          s.levelId,
          {
            expectedUpdatedAt: (
              await levelRow(s.levelId)
            ).updatedAt.toISOString(),
            name: `Actor ${suffix}`,
          },
          s.ctx,
        ),
    ],
    ['publishLevel', (a, s) => s.levels.publishLevel(a, s.levelId, s.ctx)],
    ['archiveLevel', (a, s) => s.levels.archiveLevel(a, s.levelId, s.ctx)],
  ]);

  // ---------------------------------------------------------------- helpers

  async function publishedStory(levelId: number) {
    const created = await admin('post', '/admin/cms/stories')
      .send(storyPayload(levelId))
      .expect(201);
    const id = created.body.data.story.id as number;
    const revisionId = created.body.data.revision.id as number;
    createdStoryIds.push(id);
    await admin(
      'post',
      `/admin/cms/stories/${id}/revisions/${revisionId}/reviews`,
    )
      .send({ decision: 'approved' })
      .expect(201);
    await admin(
      'post',
      `/admin/cms/stories/${id}/revisions/${revisionId}/publish`,
    ).expect(201);
    return { id };
  }

  async function archiveWord(id: number) {
    await prisma.word.update({
      where: { id },
      data: { status: 'archived', deletedAt: new Date() },
    });
  }

  /** Sets every published child of the Level to draft; returns the undo. */
  async function hidePublishedChildren(levelId: number) {
    const pub = { levelId, status: 'published' as const };
    const live = { ...pub, deletedAt: null };
    const select = { id: true };
    const ids = async (rows: Promise<Array<{ id: number }>>) => ({
      id: { in: (await rows).map((row) => row.id) },
    });
    const [
      lessons,
      stories,
      tests,
      units,
      videos,
      questions,
      grammar,
      blueprints,
      sets,
      words,
    ] = await Promise.all([
      ids(prisma.lesson.findMany({ where: live, select })),
      ids(prisma.story.findMany({ where: live, select })),
      ids(prisma.test.findMany({ where: live, select })),
      ids(prisma.courseUnit.findMany({ where: live, select })),
      ids(prisma.video.findMany({ where: live, select })),
      ids(prisma.question.findMany({ where: live, select })),
      ids(prisma.grammarPoint.findMany({ where: pub, select })),
      ids(prisma.examBlueprint.findMany({ where: pub, select })),
      ids(prisma.questionSet.findMany({ where: pub, select })),
      ids(
        prisma.word.findMany({
          where: {
            status: 'published',
            deletedAt: null,
            wordLevels: { some: { levelId } },
          },
          select,
        }),
      ),
    ]);
    const setStatus = async (status: 'draft' | 'published') => {
      const data = { status };
      await Promise.all([
        prisma.lesson.updateMany({ where: lessons, data }),
        prisma.story.updateMany({ where: stories, data }),
        prisma.test.updateMany({ where: tests, data }),
        prisma.courseUnit.updateMany({ where: units, data }),
        prisma.video.updateMany({ where: videos, data }),
        prisma.question.updateMany({ where: questions, data }),
        prisma.grammarPoint.updateMany({ where: grammar, data }),
        prisma.examBlueprint.updateMany({ where: blueprints, data }),
        prisma.questionSet.updateMany({ where: sets, data }),
        prisma.word.updateMany({ where: words, data }),
      ]);
    };
    await setStatus('draft');
    return () => setStatus('published');
  }
});
