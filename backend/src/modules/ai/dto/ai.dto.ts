import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { IsStrictBoolean } from '../../../common/decorators/is-strict-boolean.decorator';
import type { AiLabelledCitation } from '../ai-citations';
import { AI_CITATION_MODELS, AI_CITATIONS_SCHEMA } from './ai-citation.dto';

export const AI_FEEDBACK_RATINGS = ['helpful', 'unclear', 'report'] as const;
export type AiFeedbackRatingValue = (typeof AI_FEEDBACK_RATINGS)[number];

const CONVERSATION_KINDS = ['assistant', 'roleplay', 'explain', 'coach'];

/** Cursor paging of the AI lists: `cursor` is the `nextCursor` of the page before. */
export class AiCursorQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  cursor?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export const AI_MESSAGE_ORDERS = ['asc', 'desc'] as const;

/** `GET /ai/conversations/:id/messages`: `asc` is oldest first. */
export class AiMessageListQueryDto extends AiCursorQueryDto {
  @ApiPropertyOptional({ enum: AI_MESSAGE_ORDERS, default: 'asc' })
  @IsOptional()
  @IsIn(AI_MESSAGE_ORDERS)
  order: (typeof AI_MESSAGE_ORDERS)[number] = 'asc';
}

/** `GET /ai/status` (chat-spec §6): everything but `available` only when it is `true`. */
export class AiStatusDto {
  available!: boolean;

  /** Only with `available: false`, and only while conversations remain (§1.2). */
  hasHistory?: boolean;

  /** The learner's AI-tutor switch (Q391). */
  tutorEnabled?: boolean;

  /** Turns charged on the learner's local day (profile timezone). */
  @ApiPropertyOptional({ type: 'integer' })
  used?: number;

  @ApiPropertyOptional({ type: 'integer' })
  limit?: number;

  @ApiPropertyOptional({ type: 'integer' })
  remaining?: number;

  /** The next local midnight. */
  resetsAt?: Date;

  /** Present while the shared provider quota is paused (§5). */
  pausedUntil?: Date;
}

export class AiConversationDto {
  id!: number;

  @ApiProperty({ enum: CONVERSATION_KINDS })
  kind!: string;

  /** The learner's first message on one line, at most 80 characters. */
  @ApiPropertyOptional({ type: 'string', nullable: true, maxLength: 80 })
  title?: string | null;

  /** The start of the first answer on one line, at most 120 characters. */
  @ApiPropertyOptional({ type: 'string', nullable: true, maxLength: 120 })
  preview?: string | null;
  // `title` and `preview` are always sent; optional in the contract only
  // until the mobile contract check (mobile/src/api/ai-contract.ts) lists them.

  createdAt!: Date;
}

export class AiConversationPageDto {
  items!: AiConversationDto[];

  /** `cursor` of the next page, or `null` on the last one. */
  @ApiProperty({ type: 'integer', nullable: true })
  nextCursor!: number | null;
}

@ApiExtraModels(...AI_CITATION_MODELS)
export class AiMessageDto {
  id!: number;

  @ApiProperty({ enum: ['user', 'model'] })
  role!: string;

  text!: string;

  /** Sources of a model answer (chat-spec §3.2); empty for a learner message. */
  @ApiProperty(AI_CITATIONS_SCHEMA)
  citations!: AiLabelledCitation[];

  incomplete!: boolean;
  refused!: boolean;
  outOfCurriculum!: boolean;
  createdAt!: Date;

  /** The learner's own rating of this answer, if any. */
  @ApiProperty({ enum: AI_FEEDBACK_RATINGS, nullable: true })
  feedbackRating!: string | null;
}

export class AiMessagePageDto {
  items!: AiMessageDto[];

  @ApiProperty({ type: 'integer', nullable: true })
  nextCursor!: number | null;
}

/** Body of `POST /ai/messages/:id/feedback` (Q392). */
export class SaveAiFeedbackDto {
  @ApiProperty({ enum: AI_FEEDBACK_RATINGS })
  @IsIn(AI_FEEDBACK_RATINGS)
  rating!: AiFeedbackRatingValue;

  @ApiPropertyOptional({ minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  reason?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AiFeedbackSavedDto {
  messageId!: number;

  @ApiProperty({ enum: AI_FEEDBACK_RATINGS })
  rating!: string;

  @ApiProperty({ type: 'string', nullable: true })
  reason!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  note!: string | null;
}

/** Body and answer of `PUT /ai/settings` (Q391). */
export class AiSettingsDto {
  @ApiProperty()
  @IsStrictBoolean()
  tutorEnabled!: boolean;
}
