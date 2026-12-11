import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ContentStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { JSON_OBJECT_SCHEMA } from '../../../common/openapi/json-schemas';
import { VIDEO_SUBTITLE_MAX_LINES } from '../video/subtitle-lines';
import { YOUTUBE_URL_MAX_LENGTH } from '../video/youtube-url';

import {
  VideoSubtitleLineDto,
  VideoSubtitleLineInputDto,
} from './video-subtitles.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** Derived from the latest revision and its latest review (TL-11). */
export const VIDEO_REVIEW_STATES = [
  'draft',
  'pending',
  'approved',
  'changes_requested',
  'rejected',
] as const;
export type VideoReviewState = (typeof VIDEO_REVIEW_STATES)[number];

export class CreateVideoDto {
  /** `https://www.youtube.com/watch?v=…` or `https://youtu.be/…`; only the id is kept. */
  @IsString()
  @Length(1, YOUTUBE_URL_MAX_LENGTH)
  youtubeUrl!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 200)
  title!: string;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(120)
  channel?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId!: number;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  orderIndex!: number;
}

/** PATCH metadata; only while the video has no revision yet. */
export class UpdateVideoDto extends PartialType(CreateVideoDto) {}

/** "Gửi duyệt" (Q426): full metadata and subtitle lines. */
export class CreateVideoRevisionDto extends CreateVideoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(VIDEO_SUBTITLE_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => VideoSubtitleLineInputDto)
  lines!: VideoSubtitleLineInputDto[];
}

export class AdminVideosQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId?: number;

  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @ApiProperty({ enum: VIDEO_REVIEW_STATES, required: false })
  @IsOptional()
  @IsIn(VIDEO_REVIEW_STATES)
  reviewState?: VideoReviewState;

  /** Title or channel, case-insensitive. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  search?: string;
}

export class VideoAdminDto {
  id!: number;
  levelId!: number;
  youtubeVideoId!: string;
  title!: string;
  @ApiProperty({ type: String, nullable: true })
  channel!: string | null;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  orderIndex!: number;
  @ApiProperty({ enum: ContentStatus })
  status!: ContentStatus;
  @ApiProperty({ type: Number, nullable: true })
  createdById!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  updatedById!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  publishedById!: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
}

/** Live counts: x/y = completeLineCount/lineCount; duration = last endMs (Q424). */
export class VideoAdminSummaryDto extends VideoAdminDto {
  lineCount!: number;
  completeLineCount!: number;
  @ApiProperty({ type: Number, nullable: true })
  subtitleDurationMs!: number | null;
  wordCount!: number;
  linkedWordCount!: number;
  @ApiProperty({ enum: VIDEO_REVIEW_STATES })
  reviewState!: VideoReviewState;
}

export class VideoAdminListItemDto extends VideoAdminSummaryDto {
  @ApiProperty({ ...JSON_OBJECT_SCHEMA, nullable: true })
  latestRevision!: Record<string, unknown> | null;
}

export class VideoAdminWordDto {
  hanzi!: string;
  @ApiProperty({ type: Number, nullable: true })
  wordId!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  levelId!: number | null;
  @ApiProperty({ type: String, nullable: true })
  levelCode!: string | null;
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;
  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;
  occurrences!: number;
  @ApiProperty({ enum: ['linked', 'pending'] })
  status!: 'linked' | 'pending';
}

export class VideoAdminDetailDto {
  video!: VideoAdminSummaryDto;
  @ApiProperty({ type: [VideoSubtitleLineDto] })
  lines!: VideoSubtitleLineDto[];
  @ApiProperty({ type: [VideoAdminWordDto] })
  words!: VideoAdminWordDto[];
  @ApiProperty({ type: 'array', items: JSON_OBJECT_SCHEMA })
  revisions!: Record<string, unknown>[];
}

export class VideoMutationResultDto {
  video!: VideoAdminDto;
  @ApiPropertyOptional(JSON_OBJECT_SCHEMA)
  revision?: Record<string, unknown>;
  @ApiPropertyOptional()
  idempotent?: boolean;
}

export class VideoReviewResultDto {
  @ApiProperty(JSON_OBJECT_SCHEMA)
  revision!: Record<string, unknown>;
  @ApiProperty(JSON_OBJECT_SCHEMA)
  review!: Record<string, unknown>;
  idempotent!: boolean;
}
