import { ApiPropertyOptional } from '@nestjs/swagger';
import { ContentReportCategory, ContentReportStatus } from '@prisma/client';
import { IsIn, IsOptional } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { REPORT_CATEGORIES, REPORT_STATUSES } from '../content-report.policy';

export class AdminContentReportsQueryDto extends PaginationQueryDto {
  /** Default: every open row (`new` and `in_progress`). */
  @ApiPropertyOptional({ enum: REPORT_STATUSES })
  @IsOptional()
  @IsIn(REPORT_STATUSES)
  status?: ContentReportStatus;

  @ApiPropertyOptional({ enum: REPORT_CATEGORIES })
  @IsOptional()
  @IsIn(REPORT_CATEGORIES)
  category?: ContentReportCategory;

  /** `true`: late rows only. */
  @ApiPropertyOptional({ enum: ['true'] })
  @IsOptional()
  @IsIn(['true'])
  overdue?: 'true';
}
