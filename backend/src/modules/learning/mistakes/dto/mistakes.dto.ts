import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../../common/constants/database.constants';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import {
  EXAM_LEVEL_CODES,
  type ExamLevelCode,
} from '../../../exam/exam-list.model';
import {
  MISTAKE_SOURCES,
  MISTAKE_STATUSES,
  type MistakeSource,
  type MistakeStatus,
} from '../mistakes.model';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Query of `GET /learning/mistakes/summary`: the chips count this set. */
export class MistakeSummaryQueryDto {
  @ApiPropertyOptional({
    enum: MISTAKE_SOURCES,
    description: 'Omit for every source.',
  })
  @IsOptional()
  @Transform(trim)
  @IsIn(MISTAKE_SOURCES)
  source?: MistakeSource;

  @ApiPropertyOptional({
    enum: MISTAKE_STATUSES,
    default: 'open',
    description: 'Q454: `open` (default) hides fixed mistakes.',
  })
  @IsOptional()
  @Transform(trim)
  @IsIn(MISTAKE_STATUSES)
  status: MistakeStatus = 'open';
}

/** Query of `GET /learning/mistakes`. */
export class ListMistakesQueryDto extends PaginationQueryDto {
  // Redeclared whole: a subclass's validators replace the inherited ones.
  @ApiPropertyOptional({ type: 'integer', maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;

  @ApiPropertyOptional({ enum: MISTAKE_SOURCES })
  @IsOptional()
  @Transform(trim)
  @IsIn(MISTAKE_SOURCES)
  source?: MistakeSource;

  @ApiPropertyOptional({ enum: MISTAKE_STATUSES, default: 'open' })
  @IsOptional()
  @Transform(trim)
  @IsIn(MISTAKE_STATUSES)
  status: MistakeStatus = 'open';

  @ApiPropertyOptional({
    type: 'integer',
    description: 'Lesson mistakes of this lesson only; unknown ids give [].',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  lessonId?: number;

  @ApiPropertyOptional({
    enum: EXAM_LEVEL_CODES,
    description:
      'Lesson level, else its course unit level. Lessons with neither never match.',
  })
  @IsOptional()
  @Transform(trim)
  @IsIn(EXAM_LEVEL_CODES)
  levelCode?: ExamLevelCode;
}

export class MistakeLessonDto {
  id!: number;
  title!: string;
  /** "Bài {orderIndex}" in the mockup chips. */
  orderIndex!: number;
}

export class MistakeTestDto {
  id!: number;
  title!: string;
}

export class MistakeAiContextDto {
  /** Lesson: the latest wrong `LessonExerciseAttempt`; exam: the `ExamAttempt`. */
  attemptId!: number;
  /** Exam only (snapshot key of the latest wrong answer); null for lessons. */
  questionKey!: string | null;
}

export class MistakeItemDto {
  @ApiProperty({ enum: MISTAKE_SOURCES })
  source!: MistakeSource;
  /** `LessonExercise.id` for lessons, `Question.id` for exams. */
  id!: number;
  /** `ExerciseType` for lessons, `QuestionType` for exams. */
  type!: string;
  /** Exam questions only; lesson exercises carry no skill. */
  skill!: string | null;
  /** The public prompt the learner saw; never any part of the answer key. */
  preview!: string;
  wrongCount!: number;
  lastWrongAt!: Date;
  /** R8: a correct answer came after the latest wrong one. */
  fixed!: boolean;
  levelCode!: string | null;
  lesson!: MistakeLessonDto | null;
  /** Exam only; null for lessons. */
  test!: MistakeTestDto | null;
  ai!: MistakeAiContextDto;
}

export class MistakeSummaryLessonDto extends MistakeLessonDto {
  count!: number;
}

export class MistakeSummaryLevelDto {
  levelCode!: string;
  count!: number;
}

export class MistakeSummaryDto {
  total!: number;
  /** Lessons with at least one mistake, by `orderIndex` then id. */
  lessons!: MistakeSummaryLessonDto[];
  /** Levels with at least one mistake, by curriculum order. */
  levels!: MistakeSummaryLevelDto[];
}
