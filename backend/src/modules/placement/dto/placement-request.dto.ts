import { IsDefined, IsString, IsUUID, Length } from 'class-validator';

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
