import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { ExerciseType, ProgressStatus, TopicType } from '@prisma/client';

import { JSON_OBJECT_OR_ARRAY_SCHEMA } from '../../../../common/openapi/json-schemas';
import { PinSwaggerEnumOrder } from '../../../../common/openapi/pin-swagger-enum-order';
import {
  LessonCourseRefDto,
  LessonDetailExerciseMediaDto,
  LessonImageDto,
  LessonUnitRefDto,
} from '../../dto/lesson-response.dto';
import { PUBLIC_LESSON_EXERCISE_TYPES } from '../../public-exercise.policy';
import {
  LEARNING_PATH_LESSON_STATES,
  type LearningPathLessonState,
} from '../../path/learning-path.policy';

// Response model of GET /learning/lessons/:lessonId/activity (Q43).

export const LESSON_ACTIVITY_NEXT_ACTIONS = [
  'start_lesson',
  'submit_exercise',
  'complete_topic',
  'complete_lesson',
  'completed',
] as const;

export type LessonActivityNextAction =
  (typeof LESSON_ACTIVITY_NEXT_ACTIONS)[number];

export class LessonActivityLessonDto {
  id!: number;
  title!: string;
  description!: string | null;
  /** Ảnh bìa (Q350); URL qua `GET /media/:id/access`. */
  coverImage!: LessonImageDto | null;
  slug!: string;
  orderIndex!: number;
  /** `null` for a lesson without a Level (ADR-009 C3b-3). */
  levelId!: number | null;
}

export class LessonActivityLevelDto {
  id!: number;
  code!: string;
  name!: string;
}

export class LessonActivityVocabularySectionDto {
  /** Same words as `GET /lessons/:id`. */
  wordCount!: number;
  /** Public topics of type `vocabulary`. */
  topicCount!: number;
  topicsDone!: number;
}

export class LessonActivityGrammarSectionDto {
  /** Public topics of type `grammar`. */
  topicCount!: number;
  topicsDone!: number;
}

export class LessonActivityPracticeSectionDto {
  /** Public exercises of the lesson, as listed in this response. */
  exerciseCount!: number;
  /** Exercises with at least one submitted attempt by the learner. */
  attempted!: number;
}

export class LessonActivitySectionsDto {
  vocabulary!: LessonActivityVocabularySectionDto;
  grammar!: LessonActivityGrammarSectionDto;
  practice!: LessonActivityPracticeSectionDto;
}

@PinSwaggerEnumOrder('status', Object.values(ProgressStatus))
export class LessonActivityTopicProgressDto {
  status!: ProgressStatus;
  completionPercent!: number;
  timeSpentSeconds!: number;
  startedAt!: Date | null;
  completedAt!: Date | null;
  lastActivityAt!: Date | null;
}

@PinSwaggerEnumOrder('status', Object.values(ProgressStatus))
export class LessonActivityProgressDto extends LessonActivityTopicProgressDto {
  score!: number | null;
}

// Q-G9: the authored answer, revealed only after a wrong attempt. One shape per
// exercise type; `matching` has no answer key and never carries this field.
export class LessonCorrectChoiceAnswerDto {
  optionId!: string;
}

export class LessonCorrectFillBlankAnswerDto {
  acceptedTexts!: string[];
  caseSensitive!: boolean;
}

/** M3.7: `caseSensitive` is always false; `pinyin` is the authored pinyin or null. */
export class LessonCorrectDictationAnswerDto {
  acceptedTexts!: string[];
  caseSensitive!: boolean;
  pinyin!: string | null;
}

export class LessonCorrectArrangeAnswerDto {
  tokenIds!: string[];
}

@ApiExtraModels(
  LessonCorrectChoiceAnswerDto,
  LessonCorrectFillBlankAnswerDto,
  LessonCorrectDictationAnswerDto,
  LessonCorrectArrangeAnswerDto,
)
export class LessonActivityAttemptDto {
  attemptId!: number;
  exerciseId!: number;
  attemptNumber!: number;
  /** `null`, like `score`, for `speaking_repeat`: done but not graded (Q531). */
  isCorrect!: boolean | null;
  score!: number | null;
  durationSeconds!: number | null;
  exerciseVersion!: number;
  feedbackVersion!: string | null;
  explanation!: string | null;
  media!: LessonDetailExerciseMediaDto | null;
  submittedAt!: Date | null;

  /** Q-G9: present only when `isCorrect === false`; the key is omitted otherwise. */
  @ApiPropertyOptional({
    oneOf: [
      { $ref: getSchemaPath(LessonCorrectChoiceAnswerDto) },
      { $ref: getSchemaPath(LessonCorrectFillBlankAnswerDto) },
      { $ref: getSchemaPath(LessonCorrectDictationAnswerDto) },
      { $ref: getSchemaPath(LessonCorrectArrangeAnswerDto) },
    ],
  })
  correctAnswer?:
    | LessonCorrectChoiceAnswerDto
    | LessonCorrectFillBlankAnswerDto
    | LessonCorrectDictationAnswerDto
    | LessonCorrectArrangeAnswerDto;

  /** Q455: dictation pinyin answer with right syllables but a wrong tone. */
  @ApiPropertyOptional({ type: Boolean, enum: [true] })
  toneMismatch?: true;
}

@PinSwaggerEnumOrder('type', PUBLIC_LESSON_EXERCISE_TYPES)
export class LessonActivityExerciseDto {
  id!: number;
  topicId!: number | null;

  /** Only publishable types reach learners. */
  @ApiProperty({ enum: PUBLIC_LESSON_EXERCISE_TYPES })
  type!: ExerciseType;

  prompt!: string;

  @ApiProperty(JSON_OBJECT_OR_ARRAY_SCHEMA)
  content!: unknown;

  version!: number;
  orderIndex!: number;
  media!: LessonDetailExerciseMediaDto | null;
  latestAttempt!: LessonActivityAttemptDto | null;
}

@PinSwaggerEnumOrder('type', Object.values(TopicType))
export class LessonActivityTopicDto {
  id!: number;
  title!: string;
  subtitle!: string | null;
  type!: TopicType;

  @ApiProperty(JSON_OBJECT_OR_ARRAY_SCHEMA)
  content!: unknown;

  orderIndex!: number;
  isPremium!: boolean;
  isLocked!: boolean;
  progress!: LessonActivityTopicProgressDto;
  exercises!: LessonActivityExerciseDto[];
}

export class LessonActivityCurrentTopicDto {
  id!: number;
  title!: string;
  orderIndex!: number;
}

export class LessonActivityResponseDto {
  lesson!: LessonActivityLessonDto;
  /** `null` for a lesson without a Level (ADR-009 C3b-3). */
  level!: LessonActivityLevelDto | null;
  /** Only for a lesson without a Level. */
  course?: LessonCourseRefDto;
  /** Only for a lesson without a Level. */
  unit?: LessonUnitRefDto;

  /**
   * 1..N among the ready lessons of the level, as in `GET /learning/path`;
   * for a lesson without a Level, of its unit, as in `GET /learning/courses/:code`.
   */
  position!: number;

  /** Q18 state, as in `GET /learning/path`; a locked lesson still reads. */
  @ApiProperty({ enum: LEARNING_PATH_LESSON_STATES })
  state!: LearningPathLessonState;

  sections!: LessonActivitySectionsDto;
  progress!: LessonActivityProgressDto;
  topics!: LessonActivityTopicDto[];
  standaloneExercises!: LessonActivityExerciseDto[];
  currentTopic!: LessonActivityCurrentTopicDto | null;
  currentExercise!: LessonActivityExerciseDto | null;

  @ApiProperty({ enum: LESSON_ACTIVITY_NEXT_ACTIONS })
  nextAction!: LessonActivityNextAction;
}
