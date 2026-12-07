/** `/review/*` (api.md A.7b): only what the screens read; checked against openapi.json below. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const id = z.number().int().positive();
const count = z.number().int().min(0);
const percent = z.number().int().min(0).max(100).nullable();
const grade = z.enum(['again', 'hard', 'good', 'easy']);

/** `GET /review/overview`: home only shows how many cards are due today. */
const due = z.object({ dueToday: count });
export type ReviewDue = z.infer<typeof due>;

/** The same route for the "Ôn tập" tab (Q268, Q276). */
const overview = due.extend({
  timezone: z.string().min(1),
  upcoming: z.object({ days3: count, days7: count, days14: count }),
  retention7d: percent,
  calendar: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reviewed: count })),
  recentSessions: z.array(z.object({ sessionId: id, completedAt: z.string(), reviewedCount: count, retentionPercent: percent })),
});
export type ReviewOverview = z.infer<typeof overview>;

/** `GET /review/queue`: the one route that says today's limit is used up (Q282). */
const queue = z.object({ dailyLimitReached: z.boolean() });

/** `GET` / `PUT /review/preferences` (Q279, Q280). */
const preferences = z.object({
  dailyCardLimit: z.union([z.literal(10), z.literal(20), z.literal(30)]),
  levelCodes: z.array(z.string().min(1)),
  levels: z.array(z.object({ code: z.string().min(1), name: z.string() })),
});
export type ReviewPreferences = z.infer<typeof preferences>;

const session = z.object({
  sessionId: id,
  status: z.enum(['in_progress', 'completed', 'abandoned']),
  plannedCount: count,
  reviewedCount: count,
  startedAt: z.string(),
  expiresAt: z.string().nullable(),
});
export type ReviewSessionState = z.infer<typeof session>;

const schedule = z.object({ state: z.string(), dueAt: z.string(), intervalDays: z.number() });
const item = z.object({
  cardId: id,
  word: z.object({
    id,
    hanzi: z.string().min(1),
    pinyin: z.string(),
    pinyinTone: z.string().nullable(),
    example: z.string().nullable(),
    meanings: z.array(z.object({ order: z.number(), en: z.string().nullable(), vi: z.string().nullable() })),
    // Q364: never a URL; the bytes come through a media grant.
    audio: z.object({ mediaId: id, mimeType: z.string().nullable(), duration: z.number().nullable() }).nullable(),
  }),
  preview: z.object({ again: schedule, hard: schedule, good: schedule, easy: schedule }),
});
export type ReviewItem = z.infer<typeof item>;

const created = z.object({ created: z.boolean(), session });
const current = z.object({ session, items: z.array(item) });
const graded = z.object({ replayed: z.boolean(), cardId: id, grade, session: z.object({ reviewedCount: count, plannedCount: count }) });
const completed = z.object({
  session,
  summary: z.object({
    again: count,
    hard: count,
    good: count,
    easy: count,
    remembered: count,
    forgot: count,
    retentionPercent: percent,
    totalDurationMs: count,
  }),
});
export type ReviewSummary = z.infer<typeof completed>['summary'];

const contractMatchesOpenApi: [
  Assignable<ReviewDue, Pick<Schemas['ReviewOverviewResponseDto'], keyof ReviewDue>>,
  Assignable<Schemas['ReviewOverviewResponseDto'], ReviewDue>,
  Assignable<Schemas['ReviewOverviewResponseDto'], ReviewOverview>,
  Assignable<Schemas['ReviewPreferencesResponseDto'], ReviewPreferences>,
  Assignable<Schemas['ReviewQueueResponseDto'], z.infer<typeof queue>>,
  Assignable<Pick<ReviewPreferences, 'dailyCardLimit' | 'levelCodes'>, Schemas['UpdateReviewPreferencesDto']>,
  Assignable<Schemas['CreateReviewSessionResponseDto'], z.infer<typeof created>>,
  Assignable<Schemas['CurrentReviewSessionResponseDto'], z.infer<typeof current>>,
  Assignable<Schemas['GradeReviewCardResponseDto'], z.infer<typeof graded>>,
  Assignable<Schemas['CompleteReviewSessionResponseDto'], z.infer<typeof completed>>,
] = [true, true, true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

export const parseReviewDue = (body: unknown) => successEnvelope(due).parse(body).data;
export const parseReviewOverview = (body: unknown) => successEnvelope(overview).parse(body).data;
export const parseReviewQueue = (body: unknown) => successEnvelope(queue).parse(body).data;
export const parseReviewPreferences = (body: unknown) => successEnvelope(preferences).parse(body).data;
export const parseReviewCreate = (body: unknown) => successEnvelope(created).parse(body).data;
export const parseReviewCurrent = (body: unknown) => successEnvelope(current).parse(body).data;
export const parseReviewGrade = (body: unknown) => successEnvelope(graded).parse(body).data;
export const parseReviewComplete = (body: unknown) => successEnvelope(completed).parse(body).data;
