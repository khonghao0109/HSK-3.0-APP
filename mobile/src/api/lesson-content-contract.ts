import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const progressStatus = z.enum(['not_started', 'learning', 'done']);
/** One public question (A.7). `content` is read per type by learn/exercise-model.ts; unknown keys are dropped there. */
const exercise = z.object({
  id: z.number().int(),
  type: z.string(),
  prompt: z.string(),
  content: z.unknown(),
  orderIndex: z.number().int(),
  media: z.object({ id: z.number().int().positive(), type: z.string(), duration: z.number().nullable().default(null) }).nullable(),
  latestAttempt: z.unknown().nullable(),
});
export type ActivityExercise = z.infer<typeof exercise>;

/**
 * `GET /learning/lessons/:id/activity` (A.7): what the units list and the unit screens read.
 * `type` stays a string: the web hides unknown topic types instead of failing (lesson-sections.ts).
 */
const activityTopic = z.object({
  id: z.number().int(),
  title: z.string(),
  subtitle: z.string().nullable(),
  type: z.string(),
  orderIndex: z.number().int(),
  content: z.unknown(),
  progress: z.object({ status: progressStatus, completionPercent: z.number().min(0).max(100) }),
  exercises: z.array(exercise),
});
const activity = z.object({
  state: z.enum(['done', 'current', 'available', 'locked']),
  lesson: z.object({ id: z.number().int(), title: z.string(), description: z.string().nullable() }),
  level: z.object({ code: z.string() }).nullable(),
  position: z.number().int(),
  progress: z.object({ status: progressStatus, completionPercent: z.number().min(0).max(100), score: z.number().nullable().default(null) }),
  topics: z.array(activityTopic),
  standaloneExercises: z.array(exercise),
});
export type LessonActivity = z.infer<typeof activity>;
export type ActivityTopic = z.infer<typeof activityTopic>;

/** `GET /learning/lessons/:id` (A.4): the lesson's words for the Từ vựng units. */
const word = z.object({
  id: z.number().int(),
  topicId: z.number().int().nullable().default(null),
  hanzi: z.string(),
  pinyin: z.string(),
  pinyinTone: z.string().nullable().default(null),
  meanings: z.array(z.object({ vi: z.string().nullable().default(null) })),
  image: z.object({ id: z.number().int().positive(), altText: z.string().nullable() }).nullable(),
  audio: z.object({ mediaId: z.number().int().positive() }).nullable(),
});
const lessonWords = z.object({ words: z.array(word) });
export type LessonWord = z.infer<typeof word>;

/** `GET /media/:id/access` (A.11): a relative, signed `/content` URL valid until `expiresAt`. */
const mediaGrant = z.object({
  url: z.string().regex(/^\/api\/v1\/media\/\d+\/content\?/),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type MediaGrant = z.infer<typeof mediaGrant>;

const contractMatchesOpenApi: [
  Assignable<Schemas['LessonActivityResponseDto'], Omit<LessonActivity, 'topics' | 'standaloneExercises'>>,
  Assignable<Pick<Schemas['LessonActivityTopicDto'], 'id' | 'title' | 'subtitle' | 'orderIndex'>, Pick<ActivityTopic, 'id' | 'title' | 'subtitle' | 'orderIndex'>>,
  Assignable<Schemas['LessonDetailWordDto'], Omit<LessonWord, 'meanings' | 'audio'>>,
  Assignable<Pick<Schemas['LessonActivityExerciseDto'], 'id' | 'type' | 'prompt' | 'orderIndex'>, Pick<ActivityExercise, 'id' | 'type' | 'prompt' | 'orderIndex'>>,
] = [true, true, true, true];
void contractMatchesOpenApi;

export const parseLessonActivity = (body: unknown) => successEnvelope(activity).parse(body).data;
export const parseLessonWords = (body: unknown) => successEnvelope(lessonWords).parse(body).data.words;
export const parseMediaGrant = (body: unknown) => successEnvelope(mediaGrant).parse(body).data;
const lessonProgress = z.object({ status: progressStatus });
export const parseLessonProgress = (body: unknown) => successEnvelope(lessonProgress).parse(body).data;
/** A.7 writes: only success matters; the state is read back from the activity. */
export const parseWriteAck = (body: unknown) => {
  successEnvelope(z.unknown()).parse(body);
  return true as const;
};
