/**
 * M7.4d1: plain types and approved labels for the admin AI pages. No Zod here:
 * client components import this module (frontend/AGENTS.md).
 */
export type AiRuntime = {
  enabled: boolean;
  reason: string | null;
  blockedUntil: string | null;
  updatedAt: string | null;
};

export const AI_REASON_MAX_LENGTH = 500;

export const AI_FEEDBACK_RATINGS = ['helpful', 'unclear', 'report'] as const;
export type AiFeedbackRating = (typeof AI_FEEDBACK_RATINGS)[number];
export type AiFeedbackFilter = AiFeedbackRating | 'all';

export type AiFeedbackItem = {
  id: number;
  rating: AiFeedbackRating;
  reason: string | null;
  note: string | null;
  questionText: string;
  answerText: string;
  createdAt: string;
};

export type AiFeedbackPage = {
  items: AiFeedbackItem[];
  nextCursor: number | null;
};

export const AI_FEEDBACK_LABEL: Record<AiFeedbackFilter, string> = {
  all: 'Tất cả',
  helpful: 'Hữu ích',
  unclear: 'Chưa rõ',
  report: 'Báo cáo',
};

export const AI_FEEDBACK_FILTERS: readonly AiFeedbackFilter[] = [
  'all',
  ...AI_FEEDBACK_RATINGS,
];

/** The provider pause still running at `now`, or null. */
export function aiPausedUntil(
  runtime: AiRuntime,
  now: number = Date.now(),
): string | null {
  const until = runtime.blockedUntil;
  return until && new Date(until).getTime() > now ? until : null;
}

/**
 * `data` of a BFF success body. The BFF already validated the shape with Zod;
 * this only refuses a body that is not an envelope at all.
 */
export function bffData<T>(body: unknown): T | null {
  if (typeof body !== 'object' || body === null) return null;
  const data = (body as { data?: unknown }).data;
  return typeof data === 'object' && data !== null ? (data as T) : null;
}
