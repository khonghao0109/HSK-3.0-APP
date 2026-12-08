import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { Transform, type TransformFnParams, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import type { AiLabelledCitation } from '../ai-citations';
import { AI_CITATION_MODELS, AI_CITATIONS_SCHEMA } from './ai-citation.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * The value as the client sent it. The pipe converts implicitly, which would
 * read `attemptId: true` as attempt 1 and `questionKey: 12` as "12": a context
 * names a row, so its fields are taken as typed or refused.
 */
const asSent = ({ obj, key }: TransformFnParams): unknown =>
  (obj as Record<string, unknown>)[key];

export const AI_CHAT_CONTEXT_TYPES = [
  'exam_question',
  'exercise_attempt',
  'roleplay',
  'coach_review',
] as const;

/**
 * chat-spec §6.1: a context carries ids only. The backend reads the question,
 * the answers and the explanation itself; any other key is a 400.
 */
export class AiChatExamQuestionContextDto {
  @ApiProperty({ enum: ['exam_question'] })
  @IsIn(['exam_question'])
  type!: 'exam_question';

  @ApiProperty({ type: 'integer', minimum: 1 })
  @Transform(asSent)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  attemptId!: number;

  @ApiProperty({ minLength: 1, maxLength: 200 })
  @Transform(asSent)
  @IsString()
  @Length(1, 200)
  questionKey!: string;
}

export class AiChatExerciseAttemptContextDto {
  @ApiProperty({ enum: ['exercise_attempt'] })
  @IsIn(['exercise_attempt'])
  type!: 'exercise_attempt';

  @ApiProperty({ type: 'integer', minimum: 1 })
  @Transform(asSent)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  attemptId!: number;
}

/** Opens a roleplay conversation. */
export class AiChatRoleplayContextDto {
  @ApiProperty({ enum: ['roleplay'] })
  @IsIn(['roleplay'])
  type!: 'roleplay';

  @ApiProperty({ minLength: 1, maxLength: 200 })
  @Transform((params) => trim({ value: asSent(params) }))
  @IsString()
  @Length(1, 200)
  scenario!: string;
}

/** The "Nhận xét" button: opens or continues a coach conversation. */
export class AiChatCoachReviewContextDto {
  @ApiProperty({ enum: ['coach_review'] })
  @IsIn(['coach_review'])
  type!: 'coach_review';
}

/** What a context without a known `type` is validated as: always a 400. */
class AiChatUnknownContextDto {
  @IsIn(AI_CHAT_CONTEXT_TYPES)
  type!: string;
}

export type AiChatContextDto =
  | AiChatExamQuestionContextDto
  | AiChatExerciseAttemptContextDto
  | AiChatRoleplayContextDto
  | AiChatCoachReviewContextDto;

const CONTEXT_MODELS = [
  AiChatExamQuestionContextDto,
  AiChatExerciseAttemptContextDto,
  AiChatRoleplayContextDto,
  AiChatCoachReviewContextDto,
];

/** Body of `POST /ai/chat` (chat-spec §6.1). */
@ApiExtraModels(...CONTEXT_MODELS)
export class AiChatRequestDto {
  /** Kept when the same message is sent again. */
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientEventId!: string;

  /** Absent: a new conversation. */
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  conversationId?: number;

  /** Length after trimming. */
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  message!: string;

  @ApiPropertyOptional({
    oneOf: CONTEXT_MODELS.map((model) => ({ $ref: getSchemaPath(model) })),
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiChatUnknownContextDto, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'type',
      subTypes: CONTEXT_MODELS.map((value, index) => ({
        value,
        name: AI_CHAT_CONTEXT_TYPES[index],
      })),
    },
  })
  context?: AiChatContextDto;
}

/** Why an answer broke off: the content of the SSE `error` event. */
export class AiChatAnswerErrorDto {
  @ApiProperty({ enum: ['AI_PROVIDER_BUSY', 'AI_DISABLED'] })
  code!: string;

  @ApiPropertyOptional({ type: 'integer' })
  retryAfterSeconds?: number;

  /** The provider's daily quota is used up until then. */
  retryAt?: Date;

  /** Always `false`: text went out, so the turn is charged. */
  refunded!: boolean;
}

export class AiChatNextActionTargetDto {
  /** Where the client links to; the list grows with chat-spec §7. */
  @ApiProperty({ enum: ['review'] })
  type!: 'review';
}

/** A next step the backend suggested and the model chose (chat-spec §6.2). */
export class AiChatNextActionDto {
  label!: string;
  target!: AiChatNextActionTargetDto;
}

/** `data` of the JSON answer of `POST /ai/chat`; SSE sends the same in events. */
@ApiExtraModels(...AI_CITATION_MODELS)
export class AiChatAnswerDto {
  conversationId!: number;

  /** The stored model answer, e.g. for `POST /ai/messages/:id/feedback`. */
  messageId!: number;

  /** Turns left on the learner's local day. */
  @ApiProperty({ type: 'integer' })
  remaining!: number;

  /** The next local midnight. */
  resetsAt!: Date;

  text!: string;

  /** Sources of the answer, in the order they were found (chat-spec §3.2). */
  @ApiProperty(AI_CITATIONS_SCHEMA)
  citations!: AiLabelledCitation[];

  outOfCurriculum!: boolean;
  refused!: boolean;

  /** Coach turns only; absent when the model chose none. */
  nextActions?: AiChatNextActionDto[];

  /** The answer broke off after it had started; the turn is charged. */
  incomplete!: boolean;

  /** Only with `incomplete: true`. */
  error?: AiChatAnswerErrorDto;
}
