/** Reads and writes of the review screens (api.md A.7b), M7.7c Pha D. */
import { requestJson } from '../api/client';
import {
  parseReviewComplete,
  parseReviewCreate,
  parseReviewCurrent,
  parseReviewGrade,
  parseReviewOverview,
  parseReviewPreferences,
  parseReviewQueue,
  type ReviewPreferences,
} from '../api/review-contract';
import { ApiError, type AuthSession } from '../auth/session';
import type { ReviewGrade } from './review-model';

type Requester = Pick<AuthSession, 'request'>;

export async function loadOverview(session: Requester) {
  const [overview, queue] = await Promise.all([
    requestJson(session, '/review/overview', parseReviewOverview),
    requestJson(session, '/review/queue?limit=1', parseReviewQueue),
  ]);
  return { overview, limitReached: queue.dailyLimitReached };
}

/** null: no session is running (404). */
export async function readCurrentSession(session: Requester) {
  try {
    return await requestJson(session, '/review/sessions/current', parseReviewCurrent);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The server answers a running session instead of creating a second one. */
export const createSession = (session: Requester, key: string, retrySessionId?: number) =>
  requestJson(session, '/review/sessions', parseReviewCreate, {
    method: 'POST',
    body: retrySessionId === undefined ? {} : { retrySessionId },
    headers: { 'Idempotency-Key': key },
  });

export const gradeCard = (session: Requester, sessionId: number, body: { cardId: number; grade: ReviewGrade; durationMs: number }, key: string) =>
  requestJson(session, `/review/sessions/${sessionId}/reviews`, parseReviewGrade, { method: 'POST', body, headers: { 'Idempotency-Key': key } });

export const completeSession = (session: Requester, sessionId: number) =>
  requestJson(session, `/review/sessions/${sessionId}/complete`, parseReviewComplete, { method: 'POST' });

export const readPreferences = (session: Requester) => requestJson(session, '/review/preferences', parseReviewPreferences);

export const savePreferences = (session: Requester, choice: Pick<ReviewPreferences, 'dailyCardLimit' | 'levelCodes'>) =>
  requestJson(session, '/review/preferences', parseReviewPreferences, { method: 'PUT', body: choice });
