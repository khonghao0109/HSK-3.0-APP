/**
 * The A.6b calls of the test, straight to the backend through the session. The caller owns the
 * idempotency key, so a retry resends exactly the same request.
 */
import { isConsentRequired, requestJson } from '../api/client';
import {
  parsePlacementAbandon,
  parsePlacementAnswer,
  parsePlacementCurrent,
  parsePlacementView,
  type PlacementAnswer,
} from '../api/placement-contract';
import {
  parsePlacementApplied,
  parsePlacementLatestResult,
  parsePlacementResult,
  parsePlacementReview,
} from '../api/placement-result-contract';
import type { components } from '../api/backend-generated-types';
import { ApiError, SessionExpiredError, type AuthSession } from '../auth/session';

type Requester = Pick<AuthSession, 'request'>;
type Schemas = components['schemas'];
const BASE = '/onboarding/placements';

/** Creates the attempt, or returns the one in progress (resume). */
export const startPlacement = (session: Requester, idempotencyKey: string) =>
  requestJson(session, BASE, parsePlacementView, { method: 'POST', body: { idempotencyKey } satisfies Schemas['StartPlacementDto'] });

export const currentPlacement = (session: Requester) => requestJson(session, `${BASE}/current`, parsePlacementCurrent);

export const answerPlacement = (
  session: Requester,
  id: number,
  // `answer` is `unknown` in openapi.json; the other fields follow the DTO.
  body: Omit<Schemas['AnswerPlacementDto'], 'answer'> & { answer: PlacementAnswer },
) => requestJson(session, `${BASE}/${id}/answers`, parsePlacementAnswer, { method: 'POST', body });

export const abandonPlacement = (session: Requester, id: number) =>
  requestJson(session, `${BASE}/${id}/abandon`, parsePlacementAbandon, { method: 'POST', body: {} });

export const latestPlacementResult = (session: Requester) => requestJson(session, `${BASE}/latest-result`, parsePlacementLatestResult);

export const placementResult = (session: Requester, id: number) => requestJson(session, `${BASE}/${id}/result`, parsePlacementResult);

export const placementReview = (session: Requester, id: number) => requestJson(session, `${BASE}/${id}/review`, parsePlacementReview);

export const applyPlacement = (session: Requester, id: number, body: Schemas['ApplyPlacementDto']) =>
  requestJson(session, `${BASE}/${id}/apply`, parsePlacementApplied, { method: 'POST', body });

export type PlacementFailure = {
  /** `retry`: no network, a 5xx or an unreadable answer; safe to resend. */
  reason: 'retry' | 'rate_limited' | 'auth' | 'consent' | 'unavailable' | 'conflict' | 'rejected';
  code: string | null;
};

export function placementFailure(error: unknown): PlacementFailure {
  if (error instanceof SessionExpiredError) return { reason: 'auth', code: null };
  if (!(error instanceof ApiError)) return { reason: 'retry', code: null };
  const { status, code } = error;
  if (isConsentRequired(error)) return { reason: 'consent', code };
  if (status === 401) return { reason: 'auth', code };
  if (status === 404) return { reason: 'unavailable', code };
  if (status === 409) return { reason: 'conflict', code };
  if (status === 429) return { reason: 'rate_limited', code };
  return { reason: status >= 500 ? 'retry' : 'rejected', code };
}
