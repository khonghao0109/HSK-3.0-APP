/** Reads of Sổ lỗi (api.md A.7d) and the exercises of its review session (A.7), M3.6 mobile Pha 5a. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from '../api/auth-contract';
import { isConsentRequired, requestJson } from '../api/client';
import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { orderExercises, type PlayerExercise } from '../learn/exercise-model';
import { readActivity } from '../learn/lesson-progress';
import {
  buildSessionQueue,
  listPath,
  summaryPath,
  type MistakeFilter,
  type MistakeItem,
  type MistakeStatus,
  type MistakeSummary,
  type SessionParams,
} from './mistakes-model';

type Requester = Pick<AuthSession, 'request'>;

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const item = z.object({
  source: z.enum(['lesson', 'exam']),
  id,
  type: z.string(),
  skill: z.string().nullable(),
  preview: z.string(),
  wrongCount: z.number().int().positive(),
  lastWrongAt: z.string(),
  fixed: z.boolean(),
  levelCode: z.string().nullable(),
  lesson: z.object({ id, title: z.string(), orderIndex: z.number().int() }).nullable(),
  test: z.object({ id, title: z.string() }).nullable(),
  ai: z.object({ attemptId: id, questionKey: z.string().nullable() }),
});
const summary = z.object({
  total: count,
  lessons: z.array(z.object({ id, title: z.string(), orderIndex: z.number().int(), count })),
  levels: z.array(z.object({ levelCode: z.string(), count })),
});
const page = z.object({
  success: z.literal(true),
  data: z.array(item),
  meta: z.object({ pagination: z.object({ page: id, totalPages: count }) }),
});

const contractMatchesOpenApi: [Assignable<z.infer<typeof item>, MistakeItem>, Assignable<z.infer<typeof summary>, MistakeSummary>] = [true, true];
void contractMatchesOpenApi;

export type MistakePage = { items: MistakeItem[]; page: number; totalPages: number };

const parsePage = (body: unknown): MistakePage => {
  const { data, meta } = page.parse(body);
  return { items: data, page: meta.pagination.page, totalPages: meta.pagination.totalPages };
};

export const readMistakes = (session: Requester, filter: MistakeFilter, status: MistakeStatus, pageNumber: number) =>
  requestJson(session, listPath(filter, status, pageNumber), parsePage);

const readSummary = (session: Requester, status: MistakeStatus, source?: 'lesson') =>
  requestJson(session, summaryPath(status, source), (body) => successEnvelope(summary).parse(body).data);

/** The counter and chips, the first page of the chosen filter and, for the open book, the lesson-only counts. */
export async function loadMistakes(session: Requester, filter: MistakeFilter, status: MistakeStatus) {
  const [counts, first, lessonOnly] = await Promise.all([
    readSummary(session, status),
    readMistakes(session, filter, status, 1),
    status === 'open' ? readSummary(session, status, 'lesson') : null,
  ]);
  return { summary: counts, list: first, lessonOnly };
}

/** 10 × 50 open lesson mistakes, as the web loader; a start item past that is ignored. */
const MAX_START_PAGES = 10;

/** One queued item; `exercise` null when it is gone, locked or cannot be read now (skipped with a message). */
export type SessionItem = { id: number; exercise: PlayerExercise | null; /** Its place in the lesson ("Câu N" for Hỏi AI); null with no exercise. */ number: number | null };

/**
 * The review queue (web mistakes-session-loader): open lesson mistakes in list order, the `start` one
 * first, at most ten, each with its public exercise from its lesson's activity. A lost connection and
 * a consent request fail the whole read; any other failure of one lesson only skips its items.
 */
export async function loadSession(session: Requester, params: SessionParams): Promise<SessionItem[]> {
  const query = new URLSearchParams({ page: '1', limit: '50', source: 'lesson', status: 'open' });
  if (params.lessonId !== null) query.set('lessonId', String(params.lessonId));
  if (params.levelCode !== null) query.set('levelCode', params.levelCode);
  // A row from a later page of the list must still come first: read pages until the start item shows up.
  const open: MistakeItem[] = [];
  for (let pageNumber = 1; pageNumber <= MAX_START_PAGES; pageNumber += 1) {
    query.set('page', String(pageNumber));
    const read = await requestJson(session, `/learning/mistakes?${query.toString()}`, parsePage);
    // A row can move between pages while they are read: keep its first copy.
    for (const entry of read.items) if (!open.some((seen) => seen.id === entry.id)) open.push(entry);
    if (params.start === null || read.items.some((entry) => entry.id === params.start) || pageNumber >= read.totalPages) break;
  }
  const queue = buildSessionQueue(open, params.start);

  const lessonIds = [...new Set(queue.map((entry) => entry.lesson?.id ?? 0))];
  const lessons = new Map(
    await Promise.all(
      lessonIds.map(async (lessonId) => {
        try {
          const activity = await readActivity(session, lessonId);
          return [lessonId, activity.state === 'locked' ? null : orderExercises(activity.topics, activity.standaloneExercises)] as const;
        } catch (error) {
          if (error instanceof NetworkError || isConsentRequired(error) || (error instanceof ApiError && error.status === 401)) throw error;
          return [lessonId, null] as const;
        }
      }),
    ),
  );
  return queue.map((entry) => {
    const ordered = lessons.get(entry.lesson?.id ?? 0) ?? [];
    const place = ordered.findIndex((exercise) => exercise.id === entry.id);
    return { id: entry.id, exercise: ordered[place] ?? null, number: place === -1 ? null : place + 1 };
  });
}
