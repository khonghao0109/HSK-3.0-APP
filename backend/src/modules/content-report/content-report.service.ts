import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { dayStart, today } from '../../common/utils/vietnam-day';
import { PrismaService } from '../../prisma/prisma.service';

import { appealDeadlines, reportDeadlines } from './content-report-sla';
import {
  findReportTarget,
  type ReportTargetRequest,
} from './content-report-target';
import {
  alreadyAppealed,
  appealExpired,
  appealUntil,
  CATEGORIES_BY_TARGET,
  categoryNotAllowed,
  DAILY_REPORT_LIMIT,
  dailyLimitReached,
  descriptionRequired,
  isOpen,
  OPEN_STATUSES,
  REPORT_TARGET_TYPES,
  reportNotFound,
  reportTargetNotFound,
  stateConflict,
} from './content-report.policy';
import type { CreateContentReportDto } from './dto/content-report-request.dto';
import type {
  ContentReportDto,
  CreatedContentReportDto,
} from './dto/content-report-response.dto';

type Tx = Prisma.TransactionClient;

const REPORT_SELECT = {
  id: true,
  targetType: true,
  targetId: true,
  targetLabel: true,
  category: true,
  description: true,
  status: true,
  outcome: true,
  reply: true,
  createdAt: true,
  closedAt: true,
  updatedAt: true,
  appeal: {
    select: {
      reason: true,
      status: true,
      outcome: true,
      reply: true,
      createdAt: true,
      closedAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.ContentReportSelect;

type ReportRow = Prisma.ContentReportGetPayload<{
  select: typeof REPORT_SELECT;
}>;

/** M5.6, M5.7 (Q519): what a learner can do with content reports. */
@Injectable()
export class ContentReportService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: number,
    dto: CreateContentReportDto,
    now = new Date(),
  ): Promise<CreatedContentReportDto> {
    if (!CATEGORIES_BY_TARGET[dto.targetType].includes(dto.category)) {
      throw categoryNotAllowed(dto.targetType);
    }
    if (dto.category === 'other' && dto.description === undefined) {
      throw descriptionRequired();
    }
    return this.prisma.$transaction(async (tx) => {
      // Serializes the sends of one learner: without it two requests both
      // read "9 today" or "no open report" and both insert.
      await lockLearner(tx, userId);
      const target = await findReportTarget(tx, userId, targetRequest(dto));
      if (target === null) throw reportTargetNotFound();

      const earlier = await tx.contentReport.findFirst({
        where: {
          userId,
          targetType: target.targetType,
          targetId: target.targetId,
          category: dto.category,
          OR: [
            { status: { in: OPEN_STATUSES } },
            { appeal: { is: { status: { in: OPEN_STATUSES } } } },
          ],
        },
        orderBy: { id: 'desc' },
        select: REPORT_SELECT,
      });
      if (earlier) return { alreadyReported: true, report: view(earlier, now) };

      const sentToday = await tx.contentReport.count({
        where: { userId, createdAt: { gte: dayStart(today(now)) } },
      });
      if (sentToday >= DAILY_REPORT_LIMIT) throw dailyLimitReached();

      const created = await tx.contentReport.create({
        data: {
          userId,
          ...target,
          category: dto.category,
          description: dto.description ?? null,
          createdAt: now,
          ...reportDeadlines(dto.category, now),
        },
        select: REPORT_SELECT,
      });
      return { alreadyReported: false, report: view(created, now) };
    });
  }

  async list(
    userId: number,
    query: PaginationQueryDto,
    now = new Date(),
  ): Promise<ApiSuccessResponse<ContentReportDto[]>> {
    const where = { userId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.contentReport.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: REPORT_SELECT,
      }),
      this.prisma.contentReport.count({ where }),
    ]);
    return {
      success: true,
      data: rows.map((row) => view(row, now)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async get(
    userId: number,
    id: number,
    now = new Date(),
  ): Promise<ContentReportDto> {
    const row = await this.prisma.contentReport.findFirst({
      where: { id, userId },
      select: REPORT_SELECT,
    });
    if (!row) throw reportNotFound();
    return view(row, now);
  }

  /** Q519: once per report, within 30 days of its closing. */
  async appeal(
    userId: number,
    id: number,
    reason: string,
    context: { correlationId: string },
    now = new Date(),
  ): Promise<ContentReportDto> {
    return this.prisma.$transaction(async (tx) => {
      // Same lock as `create`: two appeals, or an appeal and the
      // anonymization of the account, cannot interleave.
      await lockLearner(tx, userId);
      const report = await tx.contentReport.findFirst({
        where: { id, userId },
        select: {
          status: true,
          closedAt: true,
          appeal: { select: { id: true } },
        },
      });
      if (!report) throw reportNotFound();
      if (report.appeal) throw alreadyAppealed();
      if (report.closedAt === null) {
        throw stateConflict('Only a closed content report can be appealed.');
      }
      if (now > appealUntil(report.closedAt)) throw appealExpired();

      await tx.contentReportAppeal.create({
        data: {
          reportId: id,
          reason,
          createdAt: now,
          ...appealDeadlines(now),
        },
      });
      // The reason itself stays out of the audit (Q519).
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'content_report.appeal_submitted',
          targetType: 'content_report',
          targetId: String(id),
          correlationId: context.correlationId,
          beforeSummary: { status: report.status },
          afterSummary: { status: report.status, appealStatus: 'new' },
        },
      });
      return view(
        await tx.contentReport.findUniqueOrThrow({
          where: { id },
          select: REPORT_SELECT,
        }),
        now,
      );
    });
  }
}

async function lockLearner(tx: Tx, userId: number): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM "User"
    WHERE id = ${userId} AND status = 'active' AND "deletedAt" IS NULL
    FOR UPDATE`;
  if (rows.length !== 1) {
    throw new UnauthorizedException('Account is not available.');
  }
}

/** Validation proved the fields of each target type are present. */
function targetRequest(dto: CreateContentReportDto): ReportTargetRequest {
  return dto.targetType === 'question'
    ? {
        targetType: 'question',
        attemptId: dto.attemptId!,
        questionKey: dto.questionKey!,
      }
    : { targetType: dto.targetType, targetId: dto.targetId! };
}

function view(row: ReportRow, now: Date): ContentReportDto {
  const targetType = REPORT_TARGET_TYPES.find(
    (type) => type === row.targetType,
  );
  // The CHECK on "targetType" rules this out.
  if (targetType === undefined) throw new Error('Unexpected report target.');
  const until = row.closedAt === null ? null : appealUntil(row.closedAt);
  const { appeal, ...report } = row;
  return {
    ...report,
    updatedAt:
      appeal && appeal.updatedAt > row.updatedAt
        ? appeal.updatedAt
        : row.updatedAt,
    appeal: appeal && {
      reason: appeal.reason,
      status: appeal.status,
      outcome: appeal.outcome,
      reply: appeal.reply,
      createdAt: appeal.createdAt,
      closedAt: appeal.closedAt,
    },
    targetType,
    targetId: targetType === 'question' ? null : row.targetId,
    canAppeal:
      !isOpen(row.status) &&
      row.appeal === null &&
      until !== null &&
      now <= until,
    appealUntil: until,
  };
}
