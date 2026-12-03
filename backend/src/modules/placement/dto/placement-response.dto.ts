import { ApiProperty } from '@nestjs/swagger';
import {
  MediaType,
  PlacementAttemptStatus,
  QuestionType,
  Skill,
} from '@prisma/client';

import { ExamQuestionAnswersDto } from '../../exam/dto/exam-response.dto';

// A.6b learner projection (spec §4.1, §4.3). Allow-listed: no correctAnswer,
// isCorrect, explanation, question id, rung or level while the attempt runs (R1).

export class PlacementImageDto {
  mediaId!: number;
  kind!: MediaType;
}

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
