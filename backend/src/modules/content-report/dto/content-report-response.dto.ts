import { ApiProperty } from '@nestjs/swagger';
import {
  ContentReportCategory,
  ContentReportOutcome,
  ContentReportStatus,
} from '@prisma/client';

import {
  REPORT_CATEGORIES,
  REPORT_OUTCOMES,
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  type ReportPriority,
  type ReportTargetType,
} from '../content-report.policy';

const QUEUE_KINDS = ['report', 'appeal'] as const;

class ContentReportProgressDto {
  @ApiProperty({ enum: REPORT_STATUSES })
  status!: ContentReportStatus;
  @ApiProperty({ enum: REPORT_OUTCOMES, nullable: true })
  outcome!: ContentReportOutcome | null;
  /** The admin's answer. */
  @ApiProperty({ type: String, nullable: true })
  reply!: string | null;
  createdAt!: Date;
  @ApiProperty({ type: Date, nullable: true })
  closedAt!: Date | null;
}

export class ContentReportAppealDto extends ContentReportProgressDto {
  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;
}

/** A report as its sender sees it: no admin, no internal question id. */
export class ContentReportDto extends ContentReportProgressDto {
  id!: number;
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  targetType!: ReportTargetType;
  /** Null for a question, whose id is never public. */
  @ApiProperty({ type: Number, nullable: true })
  targetId!: number | null;
  /** Name of the content when the report was sent. */
  targetLabel!: string;
  @ApiProperty({ enum: REPORT_CATEGORIES })
  category!: ContentReportCategory;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  /** Last change of the report or of its appeal. */
  updatedAt!: Date;
  canAppeal!: boolean;
  /** End of the 30-day window; null while the report is open. */
  @ApiProperty({ type: Date, nullable: true })
  appealUntil!: Date | null;
  @ApiProperty({ type: ContentReportAppealDto, nullable: true })
  appeal!: ContentReportAppealDto | null;
}

export class CreatedContentReportDto {
  /** True when `report` is the caller's earlier, still open report. */
  alreadyReported!: boolean;
  report!: ContentReportDto;
}

/** One queue row: a (content, category) pair, or one appeal. */
export class AdminContentReportRowDto {
  @ApiProperty({ enum: QUEUE_KINDS })
  kind!: (typeof QUEUE_KINDS)[number];
  /** Latest report of the row: the id for the detail and the actions. */
  reportId!: number;
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  targetType!: ReportTargetType;
  targetId!: number;
  targetLabel!: string;
  @ApiProperty({ enum: REPORT_CATEGORIES })
  category!: ContentReportCategory;
  @ApiProperty({ enum: REPORT_PRIORITIES })
  priority!: ReportPriority;
  @ApiProperty({ enum: REPORT_STATUSES })
  status!: ContentReportStatus;
  reporterCount!: number;
  /** Oldest report of the row. */
  createdAt!: Date;
  /** Nearest deadline; null once closed. */
  @ApiProperty({ type: Date, nullable: true })
  dueAt!: Date | null;
  overdue!: boolean;
}

export class ContentReportHandlerDto {
  id!: number;
  @ApiProperty({ type: String, nullable: true })
  name!: string | null;
}

class AdminContentReportProgressDto extends ContentReportProgressDto {
  @ApiProperty({ type: ContentReportHandlerDto, nullable: true })
  handledBy!: ContentReportHandlerDto | null;
  firstResponseDueAt!: Date;
  resolveDueAt!: Date;
  @ApiProperty({ type: Date, nullable: true })
  firstRespondedAt!: Date | null;
  overdue!: boolean;
}

export class AdminContentReportAppealDto extends AdminContentReportProgressDto {
  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;
  /** Q519: the appeal is handled by the admin who closed the report; null before it is claimed. */
  @ApiProperty({ type: Boolean, nullable: true })
  sameReviewer!: boolean | null;
}

/** The sender is not part of it; only the audit log names who appealed. */
export class AdminContentReportItemDto extends AdminContentReportProgressDto {
  id!: number;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  /** Question: version in the exam snapshot. Others: live CMS revision, 0 when never published there. */
  contentVersion!: number;
  @ApiProperty({ type: AdminContentReportAppealDto, nullable: true })
  appeal!: AdminContentReportAppealDto | null;
}

export class AdminContentReportDetailDto {
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  targetType!: ReportTargetType;
  targetId!: number;
  targetLabel!: string;
  @ApiProperty({ enum: REPORT_CATEGORIES })
  category!: ContentReportCategory;
  @ApiProperty({ enum: REPORT_PRIORITIES })
  priority!: ReportPriority;
  reporterCount!: number;
  /** The requested report first, then earlier ones in the same state, at most 50. */
  @ApiProperty({ type: [AdminContentReportItemDto] })
  reports!: AdminContentReportItemDto[];
}
