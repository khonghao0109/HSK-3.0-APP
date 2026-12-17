import {
  ExerciseType,
  MediaProcessingStatus,
  MediaType,
  Prisma,
} from '@prisma/client';

import {
  PUBLIC_CONTENT_WHERE,
  PUBLIC_TOPIC_WHERE,
} from '../../common/policies/lesson-readiness.policy';
import { isLessonExerciseTypePublishable } from '../../common/validation/lesson-exercise-authoring.validator';

export const PUBLIC_LESSON_EXERCISE_TYPES = Object.values(ExerciseType).filter(
  isLessonExerciseTypePublishable,
);

export const PUBLIC_EXERCISE_MEDIA_SELECT = {
  id: true,
  url: true,
  type: true,
  mimeType: true,
  duration: true,
} satisfies Prisma.MediaSelect;

/** Types that play one audio Media; they are public only while it is ready. */
const AUDIO_EXERCISE_TYPES: ExerciseType[] = [
  ExerciseType.listening_choice,
  ExerciseType.dictation,
  ExerciseType.speaking_repeat,
];

export const PUBLIC_LESSON_EXERCISE_WHERE = {
  AND: [
    PUBLIC_CONTENT_WHERE,
    { type: { in: PUBLIC_LESSON_EXERCISE_TYPES } },
    {
      OR: [
        { type: { notIn: AUDIO_EXERCISE_TYPES } },
        {
          type: { in: AUDIO_EXERCISE_TYPES },
          media: {
            is: {
              type: MediaType.audio,
              processingStatus: MediaProcessingStatus.ready,
              deletedAt: null,
              url: { not: '' },
            },
          },
        },
      ],
    },
    {
      OR: [{ topicId: null }, { topic: { is: PUBLIC_TOPIC_WHERE } }],
    },
  ],
} satisfies Prisma.LessonExerciseWhereInput;

export type PublicExerciseMedia = {
  id: number;
  url: string;
  type: 'audio';
  mimeType: string | null;
  duration: number | null;
};

export function projectPublicExerciseMedia(
  exerciseType: string,
  media: unknown,
): PublicExerciseMedia | null {
  if (
    !(AUDIO_EXERCISE_TYPES as string[]).includes(exerciseType) ||
    media === null ||
    typeof media !== 'object' ||
    Array.isArray(media)
  ) {
    return null;
  }

  const value = media as Record<string, unknown>;
  if (
    !Number.isSafeInteger(value.id) ||
    (value.id as number) <= 0 ||
    typeof value.url !== 'string' ||
    value.url.length === 0 ||
    /\s/u.test(value.url) ||
    value.type !== MediaType.audio ||
    (value.mimeType !== null && typeof value.mimeType !== 'string') ||
    (value.duration !== null &&
      (!Number.isSafeInteger(value.duration) || (value.duration as number) < 0))
  ) {
    return null;
  }

  return {
    id: value.id as number,
    url: value.url,
    type: 'audio',
    mimeType: value.mimeType,
    duration: value.duration as number | null,
  };
}
