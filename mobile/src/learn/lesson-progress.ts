import { parseAttempt } from '../api/attempt-contract';
import { requestJson } from '../api/client';
import { parseLessonActivity, parseLessonProgress, parseLessonWords, parseWriteAck, type LessonActivity } from '../api/lesson-content-contract';
import { ApiError, type AuthSession } from '../auth/session';
import { markStudied } from '../reminders/studied';
import type { PlayerAnswer } from './exercise-model';

type Requester = Pick<AuthSession, 'request'>;

/** The lesson is still locked (Q18): the learner must finish the one before. */
export class LessonLockedError extends Error {
  constructor() {
    super('Lesson is locked');
    this.name = 'LessonLockedError';
  }
}
/** A write conflicted and the state read back does not show it applied. */
export class ProgressNotSavedError extends Error {
  constructor() {
    super('Progress was not saved');
    this.name = 'ProgressNotSavedError';
  }
}

// Matched, never shown: the backend sends only the generic CONFLICT code with this message.
const EXERCISES_REQUIRED = 'All required public topic exercises must be attempted first.';
export const isExercisesRequired = (error: unknown) =>
  error instanceof ApiError && error.status === 409 && error.serverMessage === EXERCISES_REQUIRED;

export const readActivity = (session: Requester, lessonId: number) =>
  requestJson(session, `/learning/lessons/${lessonId}/activity`, parseLessonActivity);

// shortcut: Math.random keys (no crypto dependency); a key only has to be unique per user write.
export const freshKey = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** POST with `Idempotency-Key` (A.7); a 409 is returned for the caller to resolve from state, except missing exercises. */
async function write(session: Requester, path: string, key: string): Promise<'ok' | 'conflict'> {
  try {
    await requestJson(session, path, parseWriteAck, { method: 'POST', body: {}, headers: { 'Idempotency-Key': key } });
    return 'ok';
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && !isExercisesRequired(error)) return 'conflict';
    throw error;
  }
}

/**
 * Web BFF handleLessonStart: the key is derived from the lesson id, so a second start replays.
 * A 409 is a locked lesson or one started before; the activity tells them apart.
 */
export async function startLesson(session: Requester, lessonId: number, known?: LessonActivity): Promise<void> {
  if ((await write(session, `/learning/lessons/${lessonId}/start`, `lesson-start-${lessonId}`)) === 'ok') return;
  const activity = known ?? (await readActivity(session, lessonId));
  if (activity.state === 'locked') throw new LessonLockedError();
  if (activity.progress.status === 'not_started') throw new ProgressNotSavedError();
}

/**
 * Web BFF handleTopicComplete: start the lesson and the topic when needed, then complete it.
 * A 409 counts as success only when the topic reads done afterwards.
 */
export async function completeTopic(session: Requester, lessonId: number, topicId: number, known?: LessonActivity): Promise<void> {
  await closeTopic(session, lessonId, topicId, known);
  // M7.3: a learning day on this phone; its reminder is skipped.
  void markStudied();
}

async function closeTopic(session: Requester, lessonId: number, topicId: number, known?: LessonActivity): Promise<void> {
  const activity = known ?? (await readActivity(session, lessonId));
  const topic = activity.topics.find((item) => item.id === topicId);
  if (!topic) throw new ApiError(404, null, null);
  if (topic.progress.status === 'done') return;
  if (activity.progress.status === 'not_started') {
    const fresh = await write(session, `/learning/lessons/${lessonId}/start`, `lesson-start-${lessonId}`);
    if (fresh === 'conflict' && activity.state === 'locked') throw new LessonLockedError();
  }
  // 409 here: another device started it; completing still applies.
  if (topic.progress.status === 'not_started') await write(session, `/learning/topics/${topicId}/start`, freshKey());
  if ((await write(session, `/learning/topics/${topicId}/complete`, freshKey())) === 'ok') return;
  const after = await readActivity(session, lessonId);
  if (after.topics.find((item) => item.id === topicId)?.progress.status !== 'done') throw new ProgressNotSavedError();
}

/** A retry passes the same key, answer and duration: the backend replays it (A.7). */
export const submitAttempt = (session: Requester, exerciseId: number, sent: { answer: PlayerAnswer; durationSeconds: number; key: string }) =>
  requestJson(session, `/learning/exercises/${exerciseId}/attempts`, parseAttempt, {
    method: 'POST',
    body: { answer: sent.answer, durationSeconds: sent.durationSeconds },
    headers: { 'Idempotency-Key': sent.key },
  });

/**
 * Web BFF handleLessonComplete (Q58): close every open topic with no unanswered exercise (also those
 * without exercises), then complete the lesson. A 409 counts as success only when progress reads done.
 */
export async function finishLesson(session: Requester, lessonId: number): Promise<void> {
  await closeLesson(session, lessonId);
  void markStudied();
}

async function closeLesson(session: Requester, lessonId: number): Promise<void> {
  const activity = await readActivity(session, lessonId);
  // Closing a topic starts the lesson; one that has only a story has none (the web starts it on opening).
  if (activity.progress.status === 'not_started' && activity.topics.length === 0) await startLesson(session, lessonId, activity);
  for (const topic of activity.topics) {
    if (topic.progress.status === 'done' || topic.exercises.some((exercise) => exercise.latestAttempt === null)) continue;
    // The activity read once serves every topic (the read is limited to 20/min).
    await closeTopic(session, lessonId, topic.id, activity);
  }
  // A done lesson may still gain topics to close, but is not completed again.
  if (activity.progress.status === 'done') return;
  if ((await write(session, `/learning/lessons/${lessonId}/complete`, freshKey())) === 'ok') return;
  const after = await requestJson(session, `/progress/lessons/${lessonId}`, parseLessonProgress);
  if (after.status !== 'done') throw new ProgressNotSavedError();
}

/** The units list and unit screens: activity plus the lesson's words; null when the lesson is missing (404). */
export async function loadLesson(session: Requester, lessonId: number) {
  try {
    const [activity, words] = await Promise.all([
      readActivity(session, lessonId),
      requestJson(session, `/learning/lessons/${lessonId}`, parseLessonWords),
    ]);
    return { activity, words };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
