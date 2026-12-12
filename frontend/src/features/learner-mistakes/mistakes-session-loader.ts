import 'server-only';

import { getLessonPlayerActivity } from '@/features/learner-lesson/lesson-activity-service';
import type { LessonPlayerActivity } from '@/features/learner-lesson/lesson-player-contract';
import { orderPlayerExercises } from '@/features/learner-lesson/lesson-player-model';
import { isAuthFailure } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';
import { isConsentRequiredError } from '@/lib/api/learner-session-failure';

import { backendMistakesPageSchema } from './mistakes-contract';
import type { SessionItem } from './mistakes-session-model';
import {
  buildSessionQueue,
  exerciseTypeLabel,
  type MistakeItem,
  type SessionParams,
} from './mistakes-values';

type Deps = {
  readMistakes: (path: string, token: string) => Promise<unknown>;
  readLesson: (
    token: string,
    lessonId: number,
  ) => Promise<LessonPlayerActivity>;
};

/** 10 × 50 open lesson mistakes; a start item past that is ignored. */
const MAX_START_PAGES = 10;

const defaultDeps: Deps = {
  readMistakes: (path, token) => backend.request(path, { token }),
  readLesson: getLessonPlayerActivity,
};

/**
 * Builds the review queue (M3.6 Pha 2b): open lesson mistakes in list order,
 * the `start` one first, at most ten, each with its public exercise from the
 * lesson activity. A lesson that cannot be read, is locked, or no longer has
 * the exercise leaves the item without one (skipped with a message). Auth
 * and consent failures propagate to the page.
 */
export async function loadMistakeSession(
  token: string,
  params: SessionParams,
  deps: Deps = defaultDeps,
): Promise<SessionItem[]> {
  const query = new URLSearchParams({
    page: '1',
    limit: '50',
    source: 'lesson',
    status: 'open',
  });
  if (params.lessonId !== null) query.set('lessonId', String(params.lessonId));
  if (params.levelCode !== null) query.set('levelCode', params.levelCode);
  // A row opened from a later page of the list must still come first, so keep
  // reading pages until the start item shows up (at most MAX_START_PAGES).
  const open: MistakeItem[] = [];
  for (let page = 1; page <= MAX_START_PAGES; page += 1) {
    query.set('page', String(page));
    const parsed = backendMistakesPageSchema.parse(
      await deps.readMistakes(
        `/api/v1/learning/mistakes?${query.toString()}`,
        token,
      ),
    );
    // A row can move between pages while they are read: keep its first copy.
    for (const entry of parsed.data) {
      if (!open.some((seen) => seen.id === entry.id)) open.push(entry);
    }
    const found =
      params.start === null ||
      parsed.data.some((entry) => entry.id === params.start);
    if (found || page >= parsed.meta.totalPages) break;
  }
  const queue = buildSessionQueue(open, params.start);

  const lessonIds = [...new Set(queue.map((item) => item.lesson?.id ?? 0))];
  const lessons = new Map(
    await Promise.all(
      lessonIds.map(async (lessonId) => {
        try {
          const activity = await deps.readLesson(token, lessonId);
          return [
            lessonId,
            activity.state === 'locked'
              ? null
              : orderPlayerExercises(
                  activity.topics,
                  activity.standaloneExercises,
                ),
          ] as const;
        } catch (error: unknown) {
          if (isAuthFailure(error) || isConsentRequiredError(error)) {
            throw error;
          }
          return [lessonId, null] as const;
        }
      }),
    ),
  );

  return queue.map((item) => {
    const lesson = item.lesson ?? { id: 0, title: '', orderIndex: 0 };
    const type = exerciseTypeLabel(item.type);
    const ordered = lessons.get(lesson.id) ?? [];
    const place = ordered.findIndex((exercise) => exercise.id === item.id);
    return {
      id: item.id,
      lessonId: lesson.id,
      kicker: [`Bài ${String(lesson.orderIndex)}`, lesson.title, type]
        .filter(Boolean)
        .join(' · '),
      exercise: ordered[place] ?? null,
      number: place === -1 ? null : place + 1,
    };
  });
}
