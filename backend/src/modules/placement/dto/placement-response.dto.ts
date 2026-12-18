import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import {
  MediaType,
  PlacementAttemptStatus,
  QuestionType,
  Skill,
} from '@prisma/client';

import { JSON_OBJECT_SCHEMA } from '../../../common/openapi/json-schemas';
import { PinSwaggerEnumOrder } from '../../../common/openapi/pin-swagger-enum-order';
import { ExamQuestionAnswersDto } from '../../exam/dto/exam-response.dto';
import type {
  LearningPlanView,
  UserGoalView,
} from '../../onboarding/onboarding.types';

// A.6b learner projection (spec §4.1, §4.3). Allow-listed: no correctAnswer,
// isCorrect, explanation, question id, rung or level while the attempt runs (R1).

export class PlacementImageDto {
  mediaId!: number;
  kind!: MediaType;
}

@PinSwaggerEnumOrder('type', Object.values(QuestionType))
export class PlacementQuestionDto {
  /** Opaque key to answer with; not the bank question id. */
  key!: string;
  /** 1-based position in this attempt. */
  index!: number;
  type!: QuestionType;
  skill!: Skill;
  content!: string;
  answers!: ExamQuestionAnswersDto;
  image!: PlacementImageDto | null;
}

// Schema order, whatever literal types other files create first (M7.4c3b hit
// the flip described in pin-swagger-enum-order.ts).
@PinSwaggerEnumOrder('status', Object.values(PlacementAttemptStatus))
export class PlacementViewDto {
  id!: number;
  status!: PlacementAttemptStatus;
  startedAt!: string;
  /** `startedAt` + 24 h; after it the attempt is abandoned (§1.2). */
  expiresAt!: string;
  serverNow!: string;
  answeredCount!: number;
  /** Upper bound; the attempt may finish earlier (Q372: "tối đa 20 câu"). */
  maxQuestions!: number;
  /** Question waiting for an answer; null once the attempt is not in progress. */
  question!: PlacementQuestionDto | null;
}

export class PlacementAnswerViewDto {
  id!: number;
  @ApiProperty({ enum: [true] })
  accepted!: true;
  /** True when this request replays an answer already stored with the same key. */
  replayed!: boolean;
  answeredCount!: number;
  @ApiProperty({ enum: ['in_progress', 'completed'] })
  status!: 'in_progress' | 'completed';
  nextQuestion!: PlacementQuestionDto | null;
}

export class PlacementAbandonViewDto {
  id!: number;
  @ApiProperty({ enum: ['abandoned'] })
  status!: 'abandoned';
}

// Pha B (§4.4, §4.5, Q378): only for a `completed` attempt of the owner.

export class PlacementLevelDto {
  id!: number;
  code!: string;
  name!: string;
}

export class PlacementSkillStatDto {
  skill!: Skill;
  answered!: number;
  correct!: number;
}

export class PlacementAppliedDto {
  appliedAt!: string | null;
  learningPlanId!: number | null;
}

export class PlacementCurrentGoalDto {
  id!: number;
  targetLevelId!: number;
  targetBand!: number | null;
}

export class PlacementResultViewDto {
  id!: number;
  @ApiProperty({ enum: ['completed'] })
  status!: 'completed';
  completedAt!: string;
  durationSeconds!: number;
  recommendedLevel!: PlacementLevelDto;
  /** Set only for HSK 7–9 rungs (none yet, Q377). */
  recommendedBand!: number | null;
  /** Ceiling reached: "at least" the recommended level. */
  atLeast!: boolean;
  @ApiProperty({ enum: ['sufficient', 'provisional'] })
  confidence!: 'sufficient' | 'provisional';
  @ApiProperty({
    enum: [
      'too_few_questions',
      'ceiling_reached',
      'not_converged',
      'bank_exhausted',
    ],
    isArray: true,
  })
  confidenceReasons!: string[];
  @ApiProperty({
    enum: ['converged', 'floor', 'ceiling', 'max_questions', 'bank_exhausted'],
  })
  finishReason!: string;
  answeredCount!: number;
  correctCount!: number;
  /** Q372: only the skills that were asked. */
  @ApiProperty({ type: [PlacementSkillStatDto] })
  skills!: PlacementSkillStatDto[];
  applied!: PlacementAppliedDto;
  currentGoal!: PlacementCurrentGoalDto | null;
}

@PinSwaggerEnumOrder('type', Object.values(QuestionType))
export class PlacementReviewItemDto {
  index!: number;
  type!: QuestionType;
  skill!: Skill;
  /** Text as frozen when the question was served, not the live bank row. */
  content!: string;
  answers!: ExamQuestionAnswersDto;
  image!: PlacementImageDto | null;
  @ApiProperty(JSON_OBJECT_SCHEMA)
  learnerAnswer!: Prisma.JsonValue;
  @ApiProperty(JSON_OBJECT_SCHEMA)
  correctAnswer!: Prisma.JsonValue;
  isCorrect!: boolean;
  /** Vietnamese explanation when the bank has one. */
  explanation!: string | null;
}

export class PlacementReviewViewDto {
  id!: number;
  @ApiProperty({ type: [PlacementReviewItemDto] })
  items!: PlacementReviewItemDto[];
}

export class PlacementApplyViewDto {
  placementId!: number;
  /** Same shape as `GET /onboarding/goals/current`. */
  @ApiProperty(JSON_OBJECT_SCHEMA)
  goal!: UserGoalView;
  /** Same shape as `GET /learning-plans/current`. */
  @ApiProperty(JSON_OBJECT_SCHEMA)
  learningPlan!: LearningPlanView;
}
