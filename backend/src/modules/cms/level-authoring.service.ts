import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PUBLIC_CONTENT_WHERE } from '../../common/policies/lesson-readiness.policy';
import { PrismaService } from '../../prisma/prisma.service';

import { lockActiveCmsActor } from './cms-actor-lock';
import {
  CmsTransactionCoordinator,
  CmsTransactionOperation,
} from './cms-transaction-coordinator';
import { assertAdminActor, CmsActor, runCmsMutation } from './cms-workflow';
import {
  assertExpectedUpdatedAt,
  assertNotArchived,
  changedFields,
  isArchived,
  pick,
  toJson,
} from './course-authoring.service';
import { UpdateLevelDto } from './dto/level-authoring.dto';

type MutationContext = { correlationId: string };

const LEVEL_ADMIN_SELECT = {
  id: true,
  name: true,
  code: true,
  orderIndex: true,
  minBand: true,
  maxBand: true,
  curriculumVersion: true,
  status: true,
  publishedAt: true,
  publishedById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LevelSelect;

type LevelRow = Prisma.LevelGetPayload<{ select: typeof LEVEL_ADMIN_SELECT }>;

/**
 * M5.4: Level CMS. Levels are fixed (HSK1..HSK7_9, SQL CHECK on code and
 * bands): only name/orderIndex change, plus publish and a soft archive that is
 * refused while published children still hang off the Level.
 */
@Injectable()
export class LevelAuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coordinator: CmsTransactionCoordinator,
  ) {}

  async listLevels(actor: CmsActor) {
    assertAdminActor(actor);
    const live = { deletedAt: null };
    const [levels, publishedLessons, publishedTests, publishedStories, audio] =
      await Promise.all([
        this.prisma.level.findMany({
          where: live,
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
          select: {
            ...LEVEL_ADMIN_SELECT,
            _count: {
              select: {
                wordLevels: true,
                lessons: { where: live },
                tests: { where: live },
                stories: { where: live },
              },
            },
          },
        }),
        this.prisma.lesson.groupBy({
          by: ['levelId'],
          where: PUBLIC_CONTENT_WHERE,
          _count: { _all: true },
        }),
        this.prisma.test.groupBy({
          by: ['levelId'],
          where: PUBLIC_CONTENT_WHERE,
          _count: { _all: true },
        }),
        this.prisma.story.groupBy({
          by: ['levelId'],
          where: PUBLIC_CONTENT_WHERE,
          _count: { _all: true },
        }),
        this.prisma.wordLevel.groupBy({
          by: ['levelId'],
          where: { word: { audioId: { not: null } } },
          _count: { _all: true },
        }),
      ]);
    const countOf = (
      rows: Array<{ levelId: number | null; _count: { _all: number } }>,
      levelId: number,
    ) => rows.find((row) => row.levelId === levelId)?._count._all ?? 0;
    return {
      success: true as const,
      data: levels.map(({ _count, ...level }) => ({
        ...level,
        counts: {
          words: _count.wordLevels,
          wordsWithAudio: countOf(audio, level.id),
          lessons: _count.lessons,
          publishedLessons: countOf(publishedLessons, level.id),
          tests: _count.tests,
          publishedTests: countOf(publishedTests, level.id),
          stories: _count.stories,
          publishedStories: countOf(publishedStories, level.id),
        },
      })),
    };
  }

  async getLevel(actor: CmsActor, levelId: number) {
    assertAdminActor(actor);
    const level = await this.prisma.level.findUnique({
      where: { id: levelId },
      select: LEVEL_ADMIN_SELECT,
    });
    if (!level) throw new NotFoundException('Level not found.');
    return { success: true as const, data: level };
  }

  async updateLevel(
    actor: CmsActor,
    levelId: number,
    dto: UpdateLevelDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const level = await this.lockLevel(tx, actor.id, levelId, 'update');
        assertNotArchived(level, 'Level');
        assertExpectedUpdatedAt(level.updatedAt, dto.expectedUpdatedAt);
        const data = changedFields(level, {
          name: dto.name,
          orderIndex: dto.orderIndex,
        });
        if (Object.keys(data).length === 0) {
          return { success: true as const, data: level };
        }
        const updated = await tx.level.update({
          where: { id: levelId },
          data: { ...data, updatedById: actor.id },
          select: LEVEL_ADMIN_SELECT,
        });
        await this.audit(tx, actor.id, context, 'level.updated', levelId, {
          before: pick(level, Object.keys(data)),
          after: pick(updated, Object.keys(data)),
        });
        return { success: true as const, data: updated };
      }),
    );
  }

  async publishLevel(
    actor: CmsActor,
    levelId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const level = await this.lockLevel(tx, actor.id, levelId, 'publish');
        assertNotArchived(level, 'Level');
        if (level.status === 'published') {
          return { success: true as const, data: { level, idempotent: true } };
        }
        const updated = await tx.level.update({
          where: { id: levelId },
          data: {
            status: 'published',
            publishedAt: new Date(),
            publishedById: actor.id,
            updatedById: actor.id,
          },
          select: LEVEL_ADMIN_SELECT,
        });
        await this.audit(tx, actor.id, context, 'level.published', levelId, {
          before: { status: level.status },
          after: {
            status: updated.status,
            publishedAt: updated.publishedAt,
            publishedById: updated.publishedById,
          },
        });
        return {
          success: true as const,
          data: { level: updated, idempotent: false },
        };
      }),
    );
  }

  async archiveLevel(
    actor: CmsActor,
    levelId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const level = await this.lockLevel(tx, actor.id, levelId, 'archive');
        if (isArchived(level)) {
          return { success: true as const, data: { level, idempotent: true } };
        }
        // shortcut: only Story publish locks its Level (FOR SHARE); any other
        // child published concurrently can slip past this count.
        // Add the same Level lock to those publish paths if that race matters.
        const where = { levelId, ...PUBLIC_CONTENT_WHERE };
        // GrammarPoint, ExamBlueprint and QuestionSet have no deletedAt.
        const published = { levelId, status: 'published' as const };
        const [
          lessons,
          stories,
          tests,
          courseUnits,
          videos,
          questions,
          grammarPoints,
          examBlueprints,
          questionSets,
          words,
        ] = await Promise.all([
          tx.lesson.count({ where }),
          tx.story.count({ where }),
          tx.test.count({ where }),
          tx.courseUnit.count({ where }),
          tx.video.count({ where }),
          tx.question.count({ where }),
          tx.grammarPoint.count({ where: published }),
          tx.examBlueprint.count({ where: published }),
          tx.questionSet.count({ where: published }),
          tx.word.count({
            where: {
              status: 'published',
              deletedAt: null,
              wordLevels: { some: { levelId } },
            },
          }),
        ]);
        const children = {
          lessons,
          stories,
          tests,
          courseUnits,
          videos,
          questions,
          grammarPoints,
          examBlueprints,
          questionSets,
          words,
        };
        if (Object.values(children).some((count) => count > 0)) {
          throw new ConflictException({
            code: 'LEVEL_HAS_PUBLISHED_CHILDREN',
            message:
              'Archive or unpublish the published content of this Level first.',
            children,
          });
        }
        const updated = await tx.level.update({
          where: { id: levelId },
          data: {
            status: 'archived',
            deletedAt: new Date(),
            updatedById: actor.id,
          },
          select: LEVEL_ADMIN_SELECT,
        });
        await this.audit(tx, actor.id, context, 'level.archived', levelId, {
          before: { status: level.status },
          after: { status: updated.status, deletedAt: updated.deletedAt },
        });
        return {
          success: true as const,
          data: { level: updated, idempotent: false },
        };
      }),
    );
  }

  private async lockLevel(
    tx: Prisma.TransactionClient,
    actorId: number,
    levelId: number,
    step: 'update' | 'publish' | 'archive',
  ): Promise<LevelRow> {
    await lockActiveCmsActor(tx, actorId);
    const operation: CmsTransactionOperation = `level.${step}`;
    const checkpoint = { operation, entityType: 'level' as const };
    await this.coordinator.checkpoint({
      ...checkpoint,
      phase: 'before_lock',
      entityId: levelId,
      transaction: tx,
    });
    const rows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "Level" WHERE "id" = ${levelId} FOR UPDATE
    `;
    if (rows.length !== 1) throw new NotFoundException('Level not found.');
    await this.coordinator.checkpoint({
      ...checkpoint,
      phase: 'after_lock',
      entityId: levelId,
      transaction: tx,
    });
    return tx.level.findUniqueOrThrow({
      where: { id: levelId },
      select: LEVEL_ADMIN_SELECT,
    });
  }

  private audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    context: MutationContext,
    action: string,
    levelId: number,
    summary: {
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    },
  ) {
    return tx.auditLog.create({
      data: {
        actorId,
        action,
        targetType: 'level',
        targetId: String(levelId),
        correlationId: context.correlationId,
        beforeSummary: toJson(summary.before),
        afterSummary: toJson(summary.after),
      },
      select: { id: true },
    });
  }
}
