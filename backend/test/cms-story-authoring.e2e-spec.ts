/// <reference types="jest" />

import request from 'supertest';

import { PrismaService } from '../src/prisma/prisma.service';
import { CmsAdminE2e, describeActorRecheck } from './utils/cms-admin-e2e';

/**
 * M5.4 (Q458): Story CMS (revision → review → publish) and the public story
 * routes. Shared setup and Level restore rules: cms-admin-e2e.
 */
describe('CMS Story authoring (M5.4) E2E', () => {
  const t = CmsAdminE2e.setup();
  const { admin, ensureLevel, levelRow, restoreLevel, levelCounts } = t;
  const { storyPayload, createdStoryIds, suffix } = t;
  let prisma: PrismaService;
  let adminId: number;
  beforeAll(() => {
    prisma = t.prisma;
    adminId = t.adminId;
  });

  it('guards every story route: 401 without login, 403 for a learner', async () => {
    await t.expectGuarded([
      ['get', '/admin/cms/stories'],
      ['get', '/admin/cms/stories/1'],
      ['post', '/admin/cms/stories'],
      ['post', '/admin/cms/stories/1/revisions'],
      ['post', '/admin/cms/stories/1/revisions/1/reviews'],
      ['post', '/admin/cms/stories/1/revisions/1/publish'],
      ['post', '/admin/cms/stories/1/archive'],
    ]);
  });

  it('runs the story lifecycle: draft → revision → review → publish → archive', async () => {
    const level = await ensureLevel('HSK3');
    const original = await levelRow(level.id);
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published', publishedAt: new Date(), deletedAt: null },
      });
      const payload = storyPayload(level.id, {
        content: [
          { type: 'text', value: 'Mở đầu' },
          {
            type: 'paragraph',
            hanzi: '我是学生。',
            pinyin: 'Wǒ shì xuésheng.',
            meaningVi: 'Tôi là học sinh.',
          },
        ],
      });
      const countsBefore = await levelCounts(level.id);
      const created = await admin('post', '/admin/cms/stories')
        .send(payload)
        .expect(201);
      const storyId = created.body.data.story.id as number;
      createdStoryIds.push(storyId);
      await expect(levelCounts(level.id)).resolves.toMatchObject({
        stories: (countsBefore?.stories ?? 0) + 1,
        publishedStories: countsBefore?.publishedStories,
      });
      expect(created.body.data.story.status).toBe('draft');
      expect(created.body.data.revision.revision).toBe(1);

      const duplicateSlug = await admin('post', '/admin/cms/stories')
        .send(storyPayload(level.id, { slug: payload.slug }))
        .expect(409);
      expect(duplicateSlug.body.error.code).toBe('CONTENT_UNIQUE_CONFLICT');
      for (const content of [
        [],
        [{ type: 'paragraph', hanzi: '' }],
        [{ type: 'paragraph', hanzi: '好', audioId: 1 }],
      ]) {
        await admin('post', '/admin/cms/stories')
          .send(storyPayload(level.id, { content }))
          .expect(400);
      }

      // Draft: invisible to the public routes.
      await expectPublic(level.id, storyId, false);

      const same = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions`,
      )
        .send(payload)
        .expect(201);
      expect(same.body.data.idempotent).toBe(true);
      const revised = { ...payload, title: `Revised ${suffix}` };
      const revision2 = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions`,
      )
        .send(revised)
        .expect(201);
      expect(revision2.body.data.revision.revision).toBe(2);
      expect(revision2.body.data.story.title).toBe(revised.title);
      const revisionId = revision2.body.data.revision.id as number;

      const notReviewed = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/publish`,
      ).expect(409);
      expect(notReviewed.body.error.code).toBe('REVIEW_NOT_APPROVED');
      const old = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${created.body.data.revision.id}/reviews`,
      )
        .send({ decision: 'approved' })
        .expect(409);
      expect(old.body.error.code).toBe('REVISION_NOT_LATEST');

      await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/reviews`,
      )
        .send({ decision: 'approved', note: 'OK' })
        .expect(201);

      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'draft' },
      });
      const levelDraft = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/publish`,
      ).expect(409);
      expect(levelDraft.body.error.code).toBe('STORY_LEVEL_NOT_PUBLISHED');
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published' },
      });

      const published = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/publish`,
      ).expect(201);
      expect(published.body.data).toMatchObject({
        idempotent: false,
        story: { status: 'published', title: revised.title },
      });
      const republished = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/publish`,
      ).expect(201);
      expect(republished.body.data.idempotent).toBe(true);
      await expect(levelCounts(level.id)).resolves.toMatchObject({
        stories: (countsBefore?.stories ?? 0) + 1,
        publishedStories: (countsBefore?.publishedStories ?? 0) + 1,
      });

      const publicStory = await expectPublic(level.id, storyId, true);
      expect(publicStory?.content).toEqual(payload.content);

      const list = await admin(
        'get',
        `/admin/cms/stories?levelId=${level.id}&q=${encodeURIComponent(revised.title)}`,
      ).expect(200);
      expect(list.body.data).toEqual([
        expect.objectContaining({
          id: storyId,
          status: 'published',
          latestRevision: expect.objectContaining({
            id: revisionId,
            revision: 2,
            reviews: [expect.objectContaining({ decision: 'approved' })],
          }),
        }),
      ]);
      expect(list.body.data[0]).not.toHaveProperty('content');
      const detail = await admin('get', `/admin/cms/stories/${storyId}`).expect(
        200,
      );
      expect(detail.body.data.story.content).toEqual(payload.content);
      expect(detail.body.data.revisions).toHaveLength(2);

      await admin('post', `/admin/cms/stories/${storyId}/archive`).expect(201);
      const archivedAgain = await admin(
        'post',
        `/admin/cms/stories/${storyId}/archive`,
      ).expect(201);
      expect(archivedAgain.body.data.idempotent).toBe(true);
      expect(archivedAgain.body.data.story.deletedAt).not.toBeNull();
      await expectPublic(level.id, storyId, false);
      const afterArchive = await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions`,
      )
        .send(payload)
        .expect(409);
      expect(afterArchive.body.error.code).toBe('CONTENT_ARCHIVED');

      const actions = await prisma.auditLog.findMany({
        where: { targetType: 'story', targetId: String(storyId) },
        orderBy: { id: 'asc' },
        select: { action: true, actorId: true },
      });
      expect(actions.map((row) => row.action)).toEqual([
        'story.created',
        'story.revision_created',
        'story.reviewed',
        'story.published',
        'story.archived',
      ]);
      expect(actions.every((row) => row.actorId === adminId)).toBe(true);
    } finally {
      await restoreLevel(original);
    }
  });

  it('keeps legacy text stories readable on the public routes', async () => {
    const level = await ensureLevel('HSK3');
    const original = await levelRow(level.id);
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published', publishedAt: new Date(), deletedAt: null },
      });
      const legacy = await prisma.story.create({
        data: {
          levelId: level.id,
          title: 'Legacy',
          slug: `m54-legacy-${suffix}`,
          content: [{ type: 'text', value: 'Truyện cũ' }],
          status: 'published',
        },
        select: { id: true },
      });
      createdStoryIds.push(legacy.id);
      const story = await expectPublic(level.id, legacy.id, true);
      expect(story?.content).toEqual([{ type: 'text', value: 'Truyện cũ' }]);
    } finally {
      await restoreLevel(original);
    }
  });

  it('checks the parent level and lesson on create and again on publish', async () => {
    const level = await ensureLevel('HSK3');
    const other = await ensureLevel('HSK1');
    const original = await levelRow(level.id);
    const lessonIn = async (levelId: number, tag: string) =>
      prisma.lesson.create({
        data: {
          levelId,
          title: `Lesson ${tag}`,
          orderIndex: 800_000_000 + Math.floor(Math.random() * 100_000_000),
          slug: `m54-lesson-${tag}-${suffix}`,
        },
        select: { id: true },
      });
    const otherLesson = await lessonIn(other.id, 'other');
    const ownLesson = await lessonIn(level.id, 'own');
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published', publishedAt: new Date(), deletedAt: null },
      });
      const mismatch = await admin('post', '/admin/cms/stories')
        .send(storyPayload(level.id, { lessonId: otherLesson.id }))
        .expect(409);
      expect(mismatch.body.error.code).toBe('STORY_LESSON_LEVEL_MISMATCH');
      await admin('post', '/admin/cms/stories')
        .send(storyPayload(2147483647))
        .expect(404);

      const created = await admin('post', '/admin/cms/stories')
        .send(storyPayload(level.id, { lessonId: ownLesson.id }))
        .expect(201);
      const storyId = created.body.data.story.id as number;
      const revisionId = created.body.data.revision.id as number;
      createdStoryIds.push(storyId);
      await admin(
        'post',
        `/admin/cms/stories/${storyId}/revisions/${revisionId}/reviews`,
      )
        .send({ decision: 'approved' })
        .expect(201);
      const publish = `/admin/cms/stories/${storyId}/revisions/${revisionId}/publish`;

      // A DB trigger forbids moving a lesson that has stories, so the only
      // parent change left after approval is the lesson being archived.
      await prisma.lesson.update({
        where: { id: ownLesson.id },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await admin('post', publish).expect(404);
      await expect(
        prisma.story.findUniqueOrThrow({ where: { id: storyId } }),
      ).resolves.toMatchObject({ status: 'draft' });
    } finally {
      await prisma.lesson.updateMany({
        where: { id: { in: [otherLesson.id, ownLesson.id] } },
        data: { status: 'archived', deletedAt: new Date() },
      });
      await restoreLevel(original);
    }
  });

  describeActorRecheck(t, [
    [
      'createStory',
      (a, s) => s.stories.createStory(a, storyPayload(s.levelId), s.ctx),
    ],
    [
      'createStoryRevision',
      (a, s) =>
        s.stories.createStoryRevision(
          a,
          s.storyId,
          storyPayload(s.levelId, { title: 'Changed' }),
          s.ctx,
        ),
    ],
    [
      'reviewStoryRevision',
      (a, s) =>
        s.stories.reviewStoryRevision(
          a,
          s.storyId,
          s.revisionId,
          { decision: 'approved' },
          s.ctx,
        ),
    ],
    [
      'publishStoryRevision',
      (a, s) =>
        s.stories.publishStoryRevision(a, s.storyId, s.revisionId, s.ctx),
    ],
    ['archiveStory', (a, s) => s.stories.archiveStory(a, s.storyId, s.ctx)],
  ]);

  // ---------------------------------------------------------------- helpers

  async function expectPublic(
    levelId: number,
    storyId: number,
    shown: boolean,
  ) {
    let found: { id: number; content: unknown } | undefined;
    for (const path of ['/stories', '/learning/stories']) {
      const response = await request(t.app.getHttpServer())
        .get(`/api/v1${path}?levelId=${levelId}&limit=100`)
        .expect(200);
      found = (
        response.body.data as Array<{ id: number; content: unknown }>
      ).find((row) => row.id === storyId);
      expect(Boolean(found)).toBe(shown);
    }
    return found;
  }
});
