import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import {
  canonicalJson,
  sha256CanonicalJson,
} from '../../common/utils/canonical-json';
import { PrismaService } from '../../prisma/prisma.service';

import { lockActiveCmsActor } from './cms-actor-lock';
import {
  CmsTransactionCoordinator,
  CmsTransactionOperation,
} from './cms-transaction-coordinator';
import {
  assertAdminActor,
  CmsActor,
  decidePublishAction,
  runCmsMutation,
} from './cms-workflow';
import {
  REVISION_SELECT,
  REVISION_SUMMARY_SELECT,
  requireContentHash,
} from './cms.service';
import { pageMeta } from './course-authoring.service';
import {
  AdminStoriesQueryDto,
  StoryRevisionDto,
} from './dto/story-authoring.dto';
import { ReviewRevisionDto } from './dto/review-revision.dto';

type MutationContext = { correlationId: string };

type StorySnapshot = {
  levelId: number;
  lessonId: number | null;
  title: string;
  slug: string;
  orderIndex: number;
  content: Prisma.InputJsonValue;
};

const STORY_LIST_SELECT = {
  id: true,
  levelId: true,
  lessonId: true,
  title: true,
  slug: true,
  orderIndex: true,
  status: true,
  createdById: true,
  updatedById: true,
  publishedById: true,
  publishedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StorySelect;

const STORY_ADMIN_SELECT = {
  ...STORY_LIST_SELECT,
  content: true,
} satisfies Prisma.StorySelect;

/**
 * M5.4 (Q458): Story CMS on the Topic pattern — every edit is a
 * ContentRevision, the latest one is reviewed (self-review allowed, Q89) and
 * published. Lock order: actor → Level (FOR SHARE) → Story (FOR UPDATE).
 */
@Injectable()
export class StoryAuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coordinator: CmsTransactionCoordinator,
  ) {}

  async listStories(actor: CmsActor, query: AdminStoriesQueryDto) {
    assertAdminActor(actor);
    const where: Prisma.StoryWhereInput = {
      ...(query.levelId ? { levelId: query.levelId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [stories, total] = await this.prisma.$transaction([
      this.prisma.story.findMany({
        where,
        orderBy: [{ levelId: 'asc' }, { orderIndex: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: STORY_LIST_SELECT,
      }),
      this.prisma.story.count({ where }),
    ]);
    // shortcut: loads every revision of the page's stories; switch to
    // DISTINCT ON when revision histories grow large.
    const revisions = await this.prisma.contentRevision.findMany({
      where: {
        entityType: 'story',
        entityId: { in: stories.map((s) => s.id) },
      },
      orderBy: [{ entityId: 'asc' }, { revision: 'desc' }, { id: 'desc' }],
      select: REVISION_SUMMARY_SELECT,
    });
    return {
      success: true as const,
      data: stories.map((story) => ({
        ...story,
        latestRevision: revisions.find((r) => r.entityId === story.id) ?? null,
      })),
      meta: pageMeta(query, total),
    };
  }

  async getStory(actor: CmsActor, storyId: number) {
    assertAdminActor(actor);
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: STORY_ADMIN_SELECT,
    });
    if (!story) throw new NotFoundException('Story not found.');
    // shortcut: every revision, unpaginated; paginate when histories grow.
    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'story', entityId: storyId },
      orderBy: [{ revision: 'desc' }, { id: 'desc' }],
      select: REVISION_SELECT,
    });
    return { success: true as const, data: { story, revisions } };
  }

  async createStory(
    actor: CmsActor,
    dto: StoryRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const snapshot = storySnapshot(dto);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await lockActiveCmsActor(tx, actor.id);
        const checkpoint = {
          operation: 'story.create' as const,
          entityType: 'level' as const,
          entityId: snapshot.levelId,
          transaction: tx,
        };
        await this.coordinator.checkpoint({
          ...checkpoint,
          phase: 'before_lock',
        });
        await this.lockLevels(tx, [snapshot.levelId]);
        await this.coordinator.checkpoint({
          ...checkpoint,
          phase: 'after_lock',
        });
        await assertParents(tx, snapshot, false);
        const story = await tx.story.create({
          data: {
            ...snapshot,
            status: 'draft',
            createdById: actor.id,
            updatedById: actor.id,
          },
          select: STORY_ADMIN_SELECT,
        });
        const revision = await tx.contentRevision.create({
          data: {
            entityType: 'story',
            entityId: story.id,
            revision: 1,
            snapshot,
            contentHash: sha256CanonicalJson(snapshot),
            authorId: actor.id,
          },
          select: REVISION_SELECT,
        });
        await audit(tx, actor.id, context, 'story.created', story, revision);
        return {
          success: true as const,
          data: { story, revision, idempotent: false },
        };
      }),
    );
  }

  async createStoryRevision(
    actor: CmsActor,
    storyId: number,
    dto: StoryRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const snapshot = storySnapshot(dto);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const story = await this.lockStory(
          tx,
          actor.id,
          'story.create_revision',
          storyId,
          snapshot.levelId,
        );
        assertMutable(story);
        await assertParents(tx, snapshot, false);
        const latest = await latestRevision(tx, storyId);
        const contentHash = sha256CanonicalJson(snapshot);
        if (
          latest &&
          (latest.contentHash === contentHash ||
            canonicalJson(latest.snapshot) === canonicalJson(snapshot))
        ) {
          return {
            success: true as const,
            data: { story, revision: latest, idempotent: true },
          };
        }
        const revision = await tx.contentRevision.create({
          data: {
            entityType: 'story',
            entityId: storyId,
            revision: (latest?.revision ?? 0) + 1,
            snapshot,
            contentHash,
            authorId: actor.id,
          },
          select: REVISION_SELECT,
        });
        // A published story keeps serving its live row until the next publish.
        const current =
          story.status === 'draft'
            ? await tx.story.update({
                where: { id: storyId },
                data: { ...snapshot, updatedById: actor.id },
                select: STORY_ADMIN_SELECT,
              })
            : story;
        await audit(
          tx,
          actor.id,
          context,
          'story.revision_created',
          current,
          revision,
        );
        return {
          success: true as const,
          data: { story: current, revision, idempotent: false },
        };
      }),
    );
  }

  async reviewStoryRevision(
    actor: CmsActor,
    storyId: number,
    revisionId: number,
    dto: ReviewRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const story = await this.lockStory(
          tx,
          actor.id,
          'story.review',
          storyId,
        );
        assertMutable(story);
        const revision = await requestedLatestRevision(tx, storyId, revisionId);
        const note = dto.note?.trim() || null;
        const last = revision.reviews[0];
        if (
          last &&
          last.reviewerId === actor.id &&
          last.decision === dto.decision &&
          last.note === note
        ) {
          return {
            success: true as const,
            data: { revision, review: last, idempotent: true },
          };
        }
        const review = await tx.contentReview.create({
          data: {
            revisionId,
            reviewerId: actor.id,
            decision: dto.decision,
            note,
          },
          select: {
            id: true,
            revisionId: true,
            reviewerId: true,
            decision: true,
            note: true,
            createdAt: true,
          },
        });
        await audit(tx, actor.id, context, 'story.reviewed', story, revision, {
          status: dto.decision,
        });
        return {
          success: true as const,
          data: { revision, review, idempotent: false },
        };
      }),
    );
  }

  async publishStoryRevision(
    actor: CmsActor,
    storyId: number,
    revisionId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        // Revisions are immutable, so the target Level can be read before
        // the locks and then locked in order with the story's own Level.
        const requested = await tx.contentRevision.findFirst({
          where: { id: revisionId, entityType: 'story', entityId: storyId },
          select: { snapshot: true },
        });
        const target = requested
          ? parseStorySnapshot(requested.snapshot)
          : null;
        const story = await this.lockStory(
          tx,
          actor.id,
          'story.publish',
          storyId,
          target?.levelId,
        );
        assertMutable(story);
        const revision = await requestedLatestRevision(tx, storyId, revisionId);
        const snapshot = parseStorySnapshot(revision.snapshot);
        const live = canonicalJson(storySnapshot(story));
        const action = decidePublishAction({
          requestedRevisionId: revisionId,
          latestRevisionId: revision.id,
          latestDecision: revision.reviews[0]?.decision ?? null,
          liveContentHash:
            story.status === 'published'
              ? sha256CanonicalJson(storySnapshot(story))
              : null,
          requestedContentHash: requireContentHash(revision.contentHash),
          liveContentMatchesRevision:
            story.status === 'published' && live === canonicalJson(snapshot),
        });
        if (action === 'idempotent') {
          return {
            success: true as const,
            data: { story, revision, idempotent: true },
          };
        }
        await assertParents(tx, snapshot, true);
        const published = await tx.story.update({
          where: { id: storyId },
          data: {
            ...snapshot,
            status: 'published',
            publishedAt: new Date(),
            publishedById: actor.id,
            updatedById: actor.id,
          },
          select: STORY_ADMIN_SELECT,
        });
        await audit(
          tx,
          actor.id,
          context,
          'story.published',
          published,
          revision,
        );
        return {
          success: true as const,
          data: { story: published, revision, idempotent: false },
        };
      }),
    );
  }

  async archiveStory(
    actor: CmsActor,
    storyId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const story = await this.lockStory(
          tx,
          actor.id,
          'story.archive',
          storyId,
        );
        if (story.deletedAt !== null || story.status === 'archived') {
          return { success: true as const, data: { story, idempotent: true } };
        }
        const archived = await tx.story.update({
          where: { id: storyId },
          data: {
            status: 'archived',
            deletedAt: new Date(),
            updatedById: actor.id,
          },
          select: STORY_ADMIN_SELECT,
        });
        await audit(
          tx,
          actor.id,
          context,
          'story.archived',
          archived,
          await latestRevision(tx, storyId),
        );
        return {
          success: true as const,
          data: { story: archived, idempotent: false },
        };
      }),
    );
  }

  /** Actor → Level(s) FOR SHARE in id order → Story FOR UPDATE. */
  private async lockStory(
    tx: Prisma.TransactionClient,
    actorId: number,
    operation: CmsTransactionOperation,
    storyId: number,
    extraLevelId?: number,
  ) {
    await lockActiveCmsActor(tx, actorId);
    const checkpoint = {
      operation,
      entityType: 'story' as const,
      entityId: storyId,
      transaction: tx,
    };
    await this.coordinator.checkpoint({ ...checkpoint, phase: 'before_lock' });
    const current = await tx.story.findUnique({
      where: { id: storyId },
      select: { levelId: true },
    });
    if (!current) throw new NotFoundException('Story not found.');
    await this.lockLevels(tx, [
      current.levelId,
      extraLevelId ?? current.levelId,
    ]);
    const rows = await tx.$queryRaw<Array<{ levelId: number }>>`
      SELECT "levelId" FROM "Story" WHERE "id" = ${storyId} FOR UPDATE
    `;
    if (rows[0]?.levelId !== current.levelId) {
      throw new ConflictException({
        code: 'CONTENT_CONCURRENT_UPDATE',
        message: 'Concurrent content update detected; retry the request.',
      });
    }
    await this.coordinator.checkpoint({ ...checkpoint, phase: 'after_lock' });
    return tx.story.findUniqueOrThrow({
      where: { id: storyId },
      select: STORY_ADMIN_SELECT,
    });
  }

  private async lockLevels(tx: Prisma.TransactionClient, levelIds: number[]) {
    const ids = [...new Set(levelIds)].sort((a, b) => a - b);
    await tx.$queryRaw`
      SELECT "id" FROM "Level" WHERE "id" IN (${Prisma.join(ids)})
      ORDER BY "id" FOR SHARE
    `;
  }
}

function storySnapshot(input: {
  levelId: number;
  lessonId?: number | null;
  title: string;
  slug: string;
  orderIndex: number;
  content: unknown;
}): StorySnapshot {
  return {
    levelId: input.levelId,
    lessonId: input.lessonId ?? null,
    title: input.title.trim(),
    slug: input.slug.trim().toLowerCase(),
    orderIndex: input.orderIndex,
    content: input.content as Prisma.InputJsonValue,
  };
}

function parseStorySnapshot(snapshot: Prisma.JsonValue): StorySnapshot {
  const dto = plainToInstance(StoryRevisionDto, snapshot);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    throw new ConflictException({
      code: 'CONTENT_REVISION_INVALID',
      message: 'Story revision snapshot is invalid.',
    });
  }
  return storySnapshot(dto);
}

/** Level exists (published when publishing); lesson is live and in that Level. */
async function assertParents(
  tx: Prisma.TransactionClient,
  snapshot: StorySnapshot,
  publishing: boolean,
) {
  const level = await tx.level.findUnique({
    where: { id: snapshot.levelId },
    select: { status: true, deletedAt: true },
  });
  if (publishing && (level?.status !== 'published' || level.deletedAt)) {
    throw new ConflictException({
      code: 'STORY_LEVEL_NOT_PUBLISHED',
      message: 'Story requires a published, non-deleted Level.',
    });
  }
  if (!level || level.deletedAt)
    throw new NotFoundException('Level not found.');
  if (snapshot.lessonId === null) return;
  const lesson = await tx.lesson.findFirst({
    where: { id: snapshot.lessonId, deletedAt: null },
    select: { levelId: true },
  });
  if (!lesson) throw new NotFoundException('Lesson not found.');
  if (lesson.levelId !== snapshot.levelId) {
    throw new ConflictException({
      code: 'STORY_LESSON_LEVEL_MISMATCH',
      message: 'The lesson of a story must belong to the same Level.',
    });
  }
}

function assertMutable(story: { deletedAt: Date | null }) {
  if (story.deletedAt !== null) {
    throw new ConflictException({
      code: 'CONTENT_ARCHIVED',
      message: 'Archived Story cannot be changed.',
    });
  }
}

function latestRevision(tx: Prisma.TransactionClient, storyId: number) {
  return tx.contentRevision.findFirst({
    where: { entityType: 'story', entityId: storyId },
    orderBy: [{ revision: 'desc' }, { id: 'desc' }],
    select: REVISION_SELECT,
  });
}

async function requestedLatestRevision(
  tx: Prisma.TransactionClient,
  storyId: number,
  revisionId: number,
) {
  const latest = await latestRevision(tx, storyId);
  if (latest?.id === revisionId) return latest;
  const exists = await tx.contentRevision.count({
    where: { id: revisionId, entityType: 'story', entityId: storyId },
  });
  if (exists === 0) throw new NotFoundException('Content revision not found.');
  throw new ConflictException({
    code: 'REVISION_NOT_LATEST',
    message: 'Only the latest content revision can be used for this action.',
  });
}

function audit(
  tx: Prisma.TransactionClient,
  actorId: number,
  context: MutationContext,
  action: string,
  story: { id: number; status: string },
  revision: { revision: number; contentHash: string | null } | null,
  override: { status?: string } = {},
) {
  return tx.auditLog.create({
    data: {
      actorId,
      action,
      targetType: 'story',
      targetId: String(story.id),
      correlationId: context.correlationId,
      afterSummary: {
        entityType: 'story',
        entityId: story.id,
        revision: revision?.revision ?? null,
        status: override.status ?? story.status,
        contentHash: revision?.contentHash ?? null,
      },
    },
    select: { id: true },
  });
}
