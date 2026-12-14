import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';

/** Nội dung hẹn giờ được: mọi loại có đường publish riêng trong CMS. */
export const SCHEDULED_PUBLISH_ENTITY_TYPES = [
  'lesson',
  'topic',
  'lesson_exercise',
  'question',
  'story',
  'word',
  'test',
] as const;
export type ScheduledPublishEntityType =
  (typeof SCHEDULED_PUBLISH_ENTITY_TYPES)[number];

export const SCHEDULED_PUBLISH_STATUSES = [
  'pending',
  'done',
  'failed',
  'cancelled',
] as const;

export class CreateScheduledPublishDto {
  @ApiProperty({ enum: SCHEDULED_PUBLISH_ENTITY_TYPES })
  @IsIn(SCHEDULED_PUBLISH_ENTITY_TYPES)
  entityType!: ScheduledPublishEntityType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  entityId!: number;

  /** Bản sửa mới nhất đã duyệt; bắt buộc trừ `test`. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  revisionId?: number;

  /** `updatedAt` của đề thi lúc hẹn; bắt buộc với `test`. */
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;

  /** Thời điểm xuất bản (ISO 8601), từ 1 phút tới 366 ngày kể từ bây giờ. */
  @IsISO8601()
  publishAt!: string;
}

export class RescheduleScheduledPublishDto {
  /** Thời điểm xuất bản mới (ISO 8601), từ 1 phút tới 366 ngày kể từ bây giờ. */
  @IsISO8601()
  publishAt!: string;
}

export class ScheduledPublishQueryDto {
  @ApiPropertyOptional({ enum: SCHEDULED_PUBLISH_ENTITY_TYPES })
  @IsOptional()
  @IsIn(SCHEDULED_PUBLISH_ENTITY_TYPES)
  entityType?: ScheduledPublishEntityType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  entityId?: number;

  @ApiPropertyOptional({ enum: SCHEDULED_PUBLISH_STATUSES })
  @IsOptional()
  @IsIn(SCHEDULED_PUBLISH_STATUSES)
  status?: (typeof SCHEDULED_PUBLISH_STATUSES)[number];
}
