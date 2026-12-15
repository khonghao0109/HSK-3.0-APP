import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContentReportCategory, ContentReportOutcome } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import {
  REPORT_CATEGORIES,
  REPORT_OUTCOMES,
  REPORT_TARGET_TYPES,
  REPORT_TEXT_MAX_LENGTH,
  type ReportTargetType,
  TRANSITION_STATUSES,
} from '../content-report.policy';

/** NUL, and half of a surrogate pair (an emoji cut in two by the client). */
const UNSTORABLE = /\0|\p{Cs}/gu;

/**
 * Trims and drops what PostgreSQL cannot store; blank is absent. Reads the raw
 * body: implicit conversion would turn a number or an object into text.
 */
const Text = () =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
    const raw = obj[key];
    return typeof raw === 'string'
      ? raw.replace(UNSTORABLE, '').trim() || undefined
      : (raw ?? undefined);
  });

const isQuestion = (dto: CreateContentReportDto) =>
  dto.targetType === 'question';

export class CreateContentReportDto {
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  @IsIn(REPORT_TARGET_TYPES)
  targetType!: ReportTargetType;

  /** Id of the word, lesson or video. */
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @ValidateIf((dto: CreateContentReportDto) => !isQuestion(dto))
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  targetId?: number;

  /** `question` only: the caller's finished attempt. */
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @ValidateIf(isQuestion)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  attemptId?: number;

  /** `question` only: `questions[].key` of the attempt review. */
  @ApiPropertyOptional({ maxLength: 64 })
  @ValidateIf(isQuestion)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  questionKey?: string;

  @ApiProperty({ enum: REPORT_CATEGORIES })
  @IsIn(REPORT_CATEGORIES)
  category!: ContentReportCategory;

  /** Required for `other`. */
  @ApiPropertyOptional({ maxLength: REPORT_TEXT_MAX_LENGTH })
  @Text()
  @IsOptional()
  @IsString()
  @MaxLength(REPORT_TEXT_MAX_LENGTH)
  description?: string;
}

export class CreateContentReportAppealDto {
  @ApiProperty({ minLength: 1, maxLength: REPORT_TEXT_MAX_LENGTH })
  @Text()
  @IsString()
  @MaxLength(REPORT_TEXT_MAX_LENGTH)
  reason!: string;
}

export class TransitionContentReportDto {
  @ApiProperty({ enum: TRANSITION_STATUSES })
  @IsIn(TRANSITION_STATUSES)
  status!: (typeof TRANSITION_STATUSES)[number];

  /** `resolved`: fixed, removed, duplicate. `rejected`: not_an_error, cannot_reproduce. */
  @ApiPropertyOptional({ enum: REPORT_OUTCOMES })
  @IsOptional()
  @IsIn(REPORT_OUTCOMES)
  outcome?: ContentReportOutcome;

  /** Shown to the learner; required for `rejected`. */
  @ApiPropertyOptional({ maxLength: REPORT_TEXT_MAX_LENGTH })
  @Text()
  @IsOptional()
  @IsString()
  @MaxLength(REPORT_TEXT_MAX_LENGTH)
  reply?: string;
}
