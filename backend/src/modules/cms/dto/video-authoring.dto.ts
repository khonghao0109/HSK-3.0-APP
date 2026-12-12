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
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { JSON_OBJECT_SCHEMA } from '../../../common/openapi/json-schemas';
import {
  VIDEO_SUBTITLE_HANZI_MAX_LENGTH,
  VIDEO_SUBTITLE_MAX_LINES,
} from '../video/subtitle-lines';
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

/** Upper bound for `wordTags`; the service also caps it at the segmented word count. */
export const VIDEO_WORD_TAGS_MAX = 5_000;

/**
 * Manual tag for a segmented hanzi (Q427, Q467): a public Word (level from the
 * Word unless `levelId` is given) or only a level for a word that segmentation
 * already linked to a Word. Never free pinyin or meaning.
 */
export class VideoWordTagInputDto {
  @IsString()
  @Length(1, VIDEO_SUBTITLE_HANZI_MAX_LENGTH)
  hanzi!: string;

  // At least one of wordId/levelId: each is validated when sent or when the other is missing.
  @ValidateIf(
    (tag: VideoWordTagInputDto) =>
      tag.wordId !== undefined || tag.levelId === undefined,
  )
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  wordId?: number;

  @ValidateIf(
    (tag: VideoWordTagInputDto) =>
      tag.levelId !== undefined || tag.wordId === undefined,
  )
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId?: number;
}

/** A tag as stored in the latest revision, resolved (`levelId` always set). */
export class VideoWordTagDto {
  hanzi!: string;
  wordId!: number;
  levelId!: number;
  /** Code of the Level while it is published, else null. */
  @ApiProperty({ type: String, nullable: true })
  levelCode!: string | null;
  /** From the Word while it is public (PUBLIC_WORD_WHERE), else null. */
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;
  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;
}

/** "Gửi duyệt" (Q426): full metadata, subtitle lines and manual word tags. */
export class CreateVideoRevisionDto extends CreateVideoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(VIDEO_SUBTITLE_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => VideoSubtitleLineInputDto)
  lines!: VideoSubtitleLineInputDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VIDEO_WORD_TAGS_MAX)
  @ValidateNested({ each: true })
  @Type(() => VideoWordTagInputDto)
  wordTags?: VideoWordTagInputDto[];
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
  /** Manual tags of the latest revision, to send back with the next one. */
  @ApiProperty({ type: [VideoWordTagDto] })
  wordTags!: VideoWordTagDto[];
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
