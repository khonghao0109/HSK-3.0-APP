import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ScheduledPublish } from '@prisma/client';

import {
  JOB_NAMES,
  JobQueuePort,
} from '../../../infrastructure/jobs/job-queue.port';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockActiveCmsActor } from '../cms-actor-lock';
import {
  assertAdminActor,
  CmsActor,
  decidePublishAction,
  runCmsMutation,
} from '../cms-workflow';
import {
  CreateScheduledPublishDto,
  RescheduleScheduledPublishDto,
  ScheduledPublishQueryDto,
} from './scheduled-publish.dto';

type MutationContext = { correlationId: string };

const MINUTE = 60_000;
const MAX_AHEAD = 366 * 24 * 60 * MINUTE;

/** M5.4: hẹn giờ xuất bản. Job `cms.scheduled-publish` làm phần xuất bản. */
const LIST_LIMIT = 200;

@Injectable()
export class ScheduledPublishService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(JobQueuePort) private readonly jobQueue: JobQueuePort,
  ) {}

  async list(actor: CmsActor, query: ScheduledPublishQueryDto) {
    assertAdminActor(actor);
    // shortcut: at most 200 rows, no pagination; add it when the list needs it.
    // Pending schedules come first (soonest first) so finished history can
    // never push them off the cap; finished ones follow, most recent first.
    const where = {
      entityType: query.entityType,
      entityId: query.entityId,
    };
    const pending =
      query.status === undefined || query.status === 'pending'
        ? await this.prisma.scheduledPublish.findMany({
            where: { ...where, status: 'pending' },
            orderBy: [{ publishAt: 'asc' }, { id: 'asc' }],
            take: LIST_LIMIT,
          })
        : [];
    const finished =
      query.status === 'pending' || pending.length >= LIST_LIMIT
        ? []
        : await this.prisma.scheduledPublish.findMany({
            where: {
              ...where,
              status: query.status ?? { not: 'pending' },
            },
            orderBy: [{ publishAt: 'desc' }, { id: 'desc' }],
            take: LIST_LIMIT - pending.length,
          });
    return { success: true as const, data: [...pending, ...finished] };
  }

  async create(
    actor: CmsActor,
    dto: CreateScheduledPublishDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const publishAt = assertPublishAt(dto.publishAt);
    const isTest = dto.entityType === 'test';
    if (isTest ? !dto.expectedUpdatedAt : !dto.revisionId) {
      throw new BadRequestException({
        code: 'REQUEST_VALIDATION_FAILED',
        message: isTest
          ? 'expectedUpdatedAt is required to schedule a test.'
          : 'revisionId is required to schedule this content.',
      });
    }
    try {
      return await runCmsMutation(() =>
        this.prisma.$transaction(async (tx) => {
          await lockActiveCmsActor(tx, actor.id);
          if (isTest) {
            await assertTestUnchanged(tx, dto.entityId, dto.expectedUpdatedAt!);
          } else {
            await assertLatestApproved(tx, dto);
          }
          const row = await tx.scheduledPublish.create({
            data: {
              entityType: dto.entityType,
              entityId: dto.entityId,
              revisionId: isTest ? null : dto.revisionId,
              expectedUpdatedAt: isTest
                ? new Date(dto.expectedUpdatedAt!)
                : null,
              publishAt,
              requestedById: actor.id,
            },
          });
          await this.enqueue(tx, row);
          await scheduledPublishAudit(
            tx,
            actor.id,
            context,
            'scheduled_publish.created',
            row,
          );
          return { success: true as const, data: row };
        }),
      );
    } catch (error: unknown) {
      if (
        error instanceof ConflictException &&
        (error.getResponse() as { code?: string }).code ===
          'CONTENT_UNIQUE_CONFLICT'
      ) {
        throw alreadyPending();
      }
      throw error;
    }
  }

  async reschedule(
    actor: CmsActor,
    id: number,
    dto: RescheduleScheduledPublishDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const publishAt = assertPublishAt(dto.publishAt);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await lockActiveCmsActor(tx, actor.id);
        const before = await lockPending(tx, id);
        const row = await tx.scheduledPublish.update({
          where: { id },
          data: { publishAt },
        });
        // The old job stays queued and becomes a no-op (publishAt moved).
        await this.enqueue(tx, row);
        await scheduledPublishAudit(
          tx,
          actor.id,
          context,
          'scheduled_publish.rescheduled',
          row,
          {
            publishAt: before.publishAt.toISOString(),
          },
        );
        return { success: true as const, data: row };
      }),
    );
  }

  async cancel(actor: CmsActor, id: number, context: MutationContext) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await lockActiveCmsActor(tx, actor.id);
        await lockPending(tx, id);
        const row = await tx.scheduledPublish.update({
          where: { id },
          data: { status: 'cancelled', cancelledAt: new Date() },
        });
        await scheduledPublishAudit(
          tx,
          actor.id,
          context,
          'scheduled_publish.cancelled',
          row,
        );
        return { success: true as const, data: row };
      }),
    );
  }

  private enqueue(tx: Prisma.TransactionClient, row: ScheduledPublish) {
    return this.jobQueue.send(
      JOB_NAMES.CMS_SCHEDULED_PUBLISH,
      { scheduleId: row.id },
      {
        startAfter: row.publishAt,
        singletonKey: scheduledPublishJobKey(row),
        tx,
      },
    );
  }
}

export function scheduledPublishJobKey(
  row: Pick<ScheduledPublish, 'id' | 'updatedAt'>,
) {
  return `cms-scheduled-publish:${row.id}:${row.updatedAt.getTime()}`;
}

function assertPublishAt(value: string): Date {
  const publishAt = new Date(value);
  const ahead = publishAt.getTime() - Date.now();
  if (!(ahead >= MINUTE && ahead <= MAX_AHEAD)) {
    throw new BadRequestException({
      code: 'PUBLISH_AT_OUT_OF_RANGE',
      message: 'publishAt must be between 1 minute and 366 days from now.',
    });
  }
  return publishAt;
}

function alreadyPending() {
  return new ConflictException({
    code: 'SCHEDULE_ALREADY_PENDING',
    message: 'This content already has a pending scheduled publish.',
  });
}

/** Same rule as the publish path, checked early so the admin sees it now. */
async function assertLatestApproved(
  tx: Prisma.TransactionClient,
  dto: CreateScheduledPublishDto,
) {
  const where = { entityType: dto.entityType, entityId: dto.entityId };
  const [requested, latest] = await Promise.all([
    tx.contentRevision.findFirst({
      where: { ...where, id: dto.revisionId },
      select: { id: true },
    }),
    tx.contentRevision.findFirst({
      where,
      orderBy: [{ revision: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        reviews: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { decision: true },
        },
      },
    }),
  ]);
  if (!requested || !latest) {
    throw new NotFoundException('Content revision not found.');
  }
  decidePublishAction({
    requestedRevisionId: requested.id,
    latestRevisionId: latest.id,
    latestDecision: latest.reviews[0]?.decision ?? null,
    liveContentHash: null,
    requestedContentHash: '',
    liveContentMatchesRevision: false,
  });
}

async function assertTestUnchanged(
  tx: Prisma.TransactionClient,
  testId: number,
  expectedUpdatedAt: string,
) {
  const test = await tx.test.findFirst({
    where: { id: testId, deletedAt: null },
    select: { updatedAt: true },
  });
  if (!test) throw new NotFoundException('Test not found.');
  if (test.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()) {
    throw new ConflictException({
      code: 'TEST_CONCURRENT_UPDATE',
      message: 'The Test changed since it was read; reload and retry.',
    });
  }
}

async function lockPending(tx: Prisma.TransactionClient, id: number) {
  const rows = await tx.$queryRaw<
    Array<{ status: string; publishAt: Date }>
  >`SELECT status::text AS status, "publishAt" FROM "ScheduledPublish" WHERE id = ${id} FOR UPDATE`;
  if (rows.length === 0) {
    throw new NotFoundException('Scheduled publish not found.');
  }
  if (rows[0].status !== 'pending') {
    throw new ConflictException({
      code: 'SCHEDULE_NOT_PENDING',
      message: 'Only a pending scheduled publish can be changed.',
    });
  }
  return rows[0];
}

export function scheduledPublishAudit(
  tx: Prisma.TransactionClient,
  actorId: number,
  context: MutationContext,
  action: string,
  row: ScheduledPublish,
  extra: Prisma.InputJsonObject = {},
) {
  return tx.auditLog.create({
    data: {
      actorId,
      action,
      targetType: 'scheduled_publish',
      targetId: String(row.id),
      correlationId: context.correlationId,
      afterSummary: {
        entityType: row.entityType,
        entityId: row.entityId,
        revisionId: row.revisionId,
        publishAt: row.publishAt.toISOString(),
        status: row.status,
        ...extra,
      },
    },
    select: { id: true },
  });
}

/** True for errors the scheduler records as `failed` instead of retrying. */
export function isBusinessPublishError(error: unknown): error is HttpException {
  if (!(error instanceof HttpException)) return false;
  const status = error.getStatus();
  const code = (error.getResponse() as { code?: unknown }).code;
  return status >= 400 && status < 500 && code !== 'CONTENT_CONCURRENT_UPDATE';
}
