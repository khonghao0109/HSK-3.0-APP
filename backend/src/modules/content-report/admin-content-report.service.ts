import { Injectable } from '@nestjs/common';
import { type ContentReportStatus, Prisma } from '@prisma/client';

import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { lockActiveCmsActor } from '../cms/cms-actor-lock';
import { assertAdminActor, type CmsActor } from '../cms/cms-workflow';

import { queuePage, queueTotal } from './content-report-queue';
import { isOverdue } from './content-report-sla';
import {
  assertTransition,
  isOpen,
  OPEN_STATUSES,
  priorityOf,
  REPORT_TARGET_TYPES,
  reportNotFound,
  type ReportTransition,
  stateConflict,
} from './content-report.policy';
import type { AdminContentReportsQueryDto } from './dto/admin-content-reports-query.dto';
import type {
  AdminContentReportDetailDto,
  AdminContentReportRowDto,
} from './dto/content-report-response.dto';

type Tx = Prisma.TransactionClient;
type Context = { correlationId: string };

const DETAIL_LIMIT = 50;
const HANDLER_SELECT = { select: { id: true, name: true } } as const;
const PROGRESS_SELECT = {
  status: true,
  outcome: true,
  reply: true,
  createdAt: true,
  firstResponseDueAt: true,
  resolveDueAt: true,
  firstRespondedAt: true,
  closedAt: true,
  handledBy: HANDLER_SELECT,
} as const;

const ACTION_OF: Record<ReportTransition['status'], string> = {
  in_progress: 'claimed',
  resolved: 'resolved',
  rejected: 'rejected',
};

/** M5.6, M5.7 (Q519): the admin queue. It never changes the content itself. */
@Injectable()
export class AdminContentReportService {
  constructor(private readonly prisma: PrismaService) {}

  async queue(
    actor: CmsActor,
    query: AdminContentReportsQueryDto,
    now = new Date(),
  ): Promise<ApiSuccessResponse<AdminContentReportRowDto[]>> {
    assertAdminActor(actor);
    const filter = {
      status: query.status,
      category: query.category,
      overdue: query.overdue === 'true',
    };
    const [rows, total] = await this.prisma.$transaction(async (tx) => [
      await queuePage(tx, filter, now, {
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      await queueTotal(tx, filter, now),
    ]);
    return {
      success: true,
      data: rows.map((row) => ({ ...row, priority: priorityOf(row.category) })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async detail(
    actor: CmsActor,
    reportId: number,
    now = new Date(),
  ): Promise<AdminContentReportDetailDto> {
    assertAdminActor(actor);
    return loadDetail(this.prisma, reportId, now);
  }

  /**
   * One answer for the whole queue row: every open report of the same content
   * and category up to `reportId`. A report sent after the admin loaded the
   * row has a higher id and stays open.
   */
  async transition(
    actor: CmsActor,
    reportId: number,
    input: ReportTransition,
    context: Context,
    now = new Date(),
  ): Promise<AdminContentReportDetailDto> {
    assertAdminActor(actor);
    assertTransition(input);
    return this.prisma.$transaction(async (tx) => {
      await lockActiveCmsActor(tx, actor.id);
      const report = await tx.contentReport.findUnique({
        where: { id: reportId },
        select: { targetType: true, targetId: true, category: true },
      });
      if (!report) throw reportNotFound();
      const rows = await tx.$queryRaw<
        Array<{ id: number; status: ContentReportStatus }>
      >`
        SELECT id, status::text AS status FROM "ContentReport"
        WHERE "targetType" = ${report.targetType}::"ContentEntityType"
          AND "targetId" = ${report.targetId}
          AND category = ${report.category}::"ContentReportCategory"
          AND id <= ${reportId}
          AND status IN ('new', 'in_progress')
        ORDER BY id FOR UPDATE`;
      const changed =
        input.status === 'in_progress'
          ? rows.filter((row) => row.status === 'new')
          : rows;
      if (changed.length === 0) throw nothingToChange(input);

      await this.apply(tx, actor, 'report', changed, input, now);
      await tx.auditLog.createMany({
        data: changed.map((row) => ({
          actorId: actor.id,
          action: `content_report.${ACTION_OF[input.status]}`,
          targetType: 'content_report',
          targetId: String(row.id),
          correlationId: context.correlationId,
          beforeSummary: { status: row.status },
          // Q519: never the description or the reply.
          afterSummary: {
            status: input.status,
            outcome: input.outcome ?? null,
          },
        })),
      });
      return loadDetail(tx, reportId, now);
    });
  }

  /**
   * The admin who closed the report may handle its appeal (Q519): allowed,
   * and recorded as `sameReviewer`.
   */
  async transitionAppeal(
    actor: CmsActor,
    reportId: number,
    input: ReportTransition,
    context: Context,
    now = new Date(),
  ): Promise<AdminContentReportDetailDto> {
    assertAdminActor(actor);
    assertTransition(input);
    return this.prisma.$transaction(async (tx) => {
      await lockActiveCmsActor(tx, actor.id);
      const [appeal] = await tx.$queryRaw<
        Array<{
          id: number;
          status: ContentReportStatus;
          reviewerId: number | null;
        }>
      >`
        SELECT a.id, a.status::text AS status, r."handledById" AS "reviewerId"
        FROM "ContentReportAppeal" a
        JOIN "ContentReport" r ON r.id = a."reportId"
        WHERE a."reportId" = ${reportId}
        FOR UPDATE OF a`;
      if (!appeal) throw reportNotFound();
      if (
        input.status === 'in_progress'
          ? appeal.status !== 'new'
          : !isOpen(appeal.status)
      ) {
        throw nothingToChange(input);
      }

      await this.apply(tx, actor, 'appeal', [appeal], input, now);
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `content_report.appeal_${ACTION_OF[input.status]}`,
          targetType: 'content_report',
          targetId: String(reportId),
          correlationId: context.correlationId,
          beforeSummary: { appealStatus: appeal.status },
          afterSummary: {
            appealStatus: input.status,
            outcome: input.outcome ?? null,
            sameReviewer: appeal.reviewerId === actor.id,
          },
        },
      });
      return loadDetail(tx, reportId, now);
    });
  }

  private async apply(
    tx: Tx,
    actor: CmsActor,
    kind: 'report' | 'appeal',
    rows: Array<{ id: number; status: ContentReportStatus }>,
    input: ReportTransition,
    now: Date,
  ): Promise<void> {
    const data = {
      status: input.status,
      outcome: input.outcome ?? null,
      reply: input.reply ?? null,
      handledById: actor.id,
      closedAt: input.status === 'in_progress' ? null : now,
    };
    const update = (ids: number[], extra: { firstRespondedAt?: Date }) => {
      const args = { where: { id: { in: ids } }, data: { ...data, ...extra } };
      return kind === 'report'
        ? tx.contentReport.updateMany(args)
        : tx.contentReportAppeal.updateMany(args);
    };
    const idsOf = (status: ContentReportStatus) =>
      rows.filter((row) => row.status === status).map((row) => row.id);
    // Q519: the first response is the moment a report leaves `new`.
    await update(idsOf('new'), { firstRespondedAt: now });
    await update(idsOf('in_progress'), {});
  }
}

function nothingToChange(input: ReportTransition) {
  return stateConflict(
    input.status === 'in_progress'
      ? 'Already claimed or closed; reload the queue.'
      : 'Already closed; reload the queue.',
  );
}

async function loadDetail(
  db: Tx,
  reportId: number,
  now: Date,
): Promise<AdminContentReportDetailDto> {
  const report = await db.contentReport.findUnique({
    where: { id: reportId },
    select: {
      targetType: true,
      targetId: true,
      targetLabel: true,
      category: true,
      status: true,
    },
  });
  const targetType = REPORT_TARGET_TYPES.find(
    (type) => type === report?.targetType,
  );
  if (!report || targetType === undefined) throw reportNotFound();

  const where: Prisma.ContentReportWhereInput = {
    targetType: report.targetType,
    targetId: report.targetId,
    category: report.category,
    id: { lte: reportId },
    status: isOpen(report.status) ? { in: OPEN_STATUSES } : report.status,
  };
  const rows = await db.contentReport.findMany({
    where,
    orderBy: { id: 'desc' },
    take: DETAIL_LIMIT,
    select: {
      id: true,
      description: true,
      contentVersion: true,
      ...PROGRESS_SELECT,
      appeal: { select: { reason: true, ...PROGRESS_SELECT } },
    },
  });
  const reporters = await db.contentReport.groupBy({ by: ['userId'], where });
  return {
    targetType,
    targetId: report.targetId,
    targetLabel: report.targetLabel,
    category: report.category,
    priority: priorityOf(report.category),
    reporterCount: reporters.length,
    reports: rows.map(({ appeal, ...row }) => ({
      ...row,
      overdue: isOverdue(row, now),
      appeal: appeal && {
        ...appeal,
        overdue: isOverdue(appeal, now),
        sameReviewer:
          appeal.handledBy && appeal.handledBy.id === row.handledBy?.id,
      },
    })),
  };
}
