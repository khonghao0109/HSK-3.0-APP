import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsIn,
  IsOptional,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';

import { IsStrictBoolean } from '../../../common/decorators/is-strict-boolean.decorator';
import {
  AI_FEEDBACK_RATINGS,
  AiCursorQueryDto,
  type AiFeedbackRatingValue,
} from './ai.dto';

export const AI_ACCESS_KINDS = ['internal_test', 'committee_demo'] as const;
export type AiAccessKindValue = (typeof AI_ACCESS_KINDS)[number];

/**
 * Body of `PUT /admin/users/:id/ai-access` (chat-spec §1.1). Granting needs
 * the account kind and the admin's confirmation that this is an adult's test
 * account without real data; revoking needs neither.
 */
export class SetAiAccessDto {
  @ApiProperty()
  @IsStrictBoolean()
  granted!: boolean;

  @ApiPropertyOptional({
    enum: AI_ACCESS_KINDS,
    description: 'Required when `granted` is true.',
  })
  @ValidateIf(
    (dto: SetAiAccessDto) => dto.granted === true || dto.kind !== undefined,
  )
  @IsIn(AI_ACCESS_KINDS)
  kind?: AiAccessKindValue;

  @ApiPropertyOptional({
    enum: [true],
    description: 'Must be `true` when `granted` is true.',
  })
  @ValidateIf((dto: SetAiAccessDto) => dto.granted === true)
  @IsStrictBoolean()
  @Equals(true)
  confirmAdultTestAccount?: boolean;
}

export class AiAccessDto {
  userId!: number;

  /** A grant exists and is not revoked. */
  granted!: boolean;

  @ApiProperty({ enum: AI_ACCESS_KINDS, nullable: true })
  kind!: string | null;

  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  grantedAt!: Date | null;

  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  revokedAt!: Date | null;
}

/** Body of `PUT /admin/ai/runtime`, the database kill switch (chat-spec §5). */
export class SetAiRuntimeDto {
  @ApiProperty()
  @IsStrictBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ minLength: 1, maxLength: 500 })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  reason?: string;
}

export class AiRuntimeDto {
  enabled!: boolean;

  @ApiProperty({ type: 'string', nullable: true })
  reason!: string | null;

  /** Provider quota pause; it ends by itself at that time, enabling does not clear it. */
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  blockedUntil!: Date | null;

  /** `null` while the kill switch was never written. */
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  updatedAt!: Date | null;
}

export class AiFeedbackQueryDto extends AiCursorQueryDto {
  @ApiPropertyOptional({ enum: AI_FEEDBACK_RATINGS })
  @IsOptional()
  @IsIn(AI_FEEDBACK_RATINGS)
  rating?: AiFeedbackRatingValue;
}

/** Q392: the exchange a learner rated; never who the learner is. */
export class AdminAiFeedbackDto {
  id!: number;

  @ApiProperty({ enum: AI_FEEDBACK_RATINGS })
  rating!: string;

  @ApiProperty({ type: 'string', nullable: true })
  reason!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  note!: string | null;

  questionText!: string;
  answerText!: string;
  createdAt!: Date;
}

export class AdminAiFeedbackPageDto {
  items!: AdminAiFeedbackDto[];

  @ApiProperty({ type: 'integer', nullable: true })
  nextCursor!: number | null;
}
