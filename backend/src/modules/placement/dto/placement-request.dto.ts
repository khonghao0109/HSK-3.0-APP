import {
  IsDefined,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';

/** A.6b `POST /onboarding/placements`. */
export class StartPlacementDto {
  @IsUUID()
  idempotencyKey!: string;
}

/**
 * A.6b `POST /onboarding/placements/:id/answers`. `answer` keeps the exam
 * shapes (`{choice}`, `{value}`, `{text}`, `{order}`); its fields are checked by
 * the exam answer validator against the pending question, not here.
 */
export class AnswerPlacementDto {
  @IsString()
  @Length(1, 64)
  questionKey!: string;

  @IsDefined()
  answer!: unknown;

  @IsUUID()
  idempotencyKey!: string;
}

/**
 * A.6b `POST /onboarding/placements/:id/apply` (§4.5). `expectedGoalId` is the
 * goal the result screen showed (`null` when it showed none); it is required.
 */
export class ApplyPlacementDto {
  @IsUUID()
  idempotencyKey!: string;

  @ValidateIf((dto: ApplyPlacementDto) => dto.expectedGoalId !== null)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  expectedGoalId!: number | null;
}
