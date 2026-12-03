import { isConsentRequiredResponse } from '@/lib/api/learner-session-failure';

import type {
  PlacementAbandonView,
  PlacementAnswer,
  PlacementAnswerView,
  PlacementView,
} from './placement-model';
import type {
  PlacementApplied,
  PlacementResult,
} from './placement-result-model';

// Zod-free BFF calls of the placement screens (M2.3b). The caller owns the
// idempotency key, so a retry can resend exactly the same request.

export type PlacementFailure = {
  ok: false;
  /** `retry`: network, timeout, 5xx or unreadable 2xx; safe to resend. */
  reason:
    | 'retry'
    | 'rate_limited'
    | 'auth'
    | 'consent'
    | 'unavailable'
    | 'conflict'
    | 'rejected';
  code: string | null;
};

type PlacementCall<T> = { ok: true; data: T } | PlacementFailure;

const REQUEST_TIMEOUT_MS = 15_000;
const BASE = '/api/learner/onboarding/placements';

function failed(
  reason: PlacementFailure['reason'],
  code: string | null = null,
): PlacementFailure {
  return { ok: false, reason, code };
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

async function failureOf(response: Response): Promise<PlacementFailure> {
  if (isConsentRequiredResponse(response)) return failed('consent');
  if (response.status === 401) return failed('auth');
  if (response.status === 404) return failed('unavailable');
  if (response.status === 429) return failed('rate_limited');
  if (response.status >= 500) return failed('retry');
  if (response.status === 409) {
    const body: unknown = await response.json().catch(() => null);
    const code = field(field(body, 'error'), 'code');
    return failed('conflict', typeof code === 'string' ? code : null);
  }
  return failed('rejected');
}

async function call<T>(url: string, body?: unknown): Promise<PlacementCall<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failed('retry');
  }
  if (!response.ok) return failureOf(response);
  // The BFF already validated the shape against the A.6b allow-list.
  const data = field(await response.json().catch(() => null), 'data');
  return data === undefined ? failed('retry') : { ok: true, data: data as T };
}

export const placementTransport = {
  start: (idempotencyKey: string) =>
    call<PlacementView>(BASE, { idempotencyKey }),
  current: () => call<PlacementView | null>(`${BASE}/current`),
  answer: (
    id: number,
    body: {
      questionKey: string;
      answer: PlacementAnswer;
      idempotencyKey: string;
    },
  ) => call<PlacementAnswerView>(`${BASE}/${String(id)}/answers`, body),
  abandon: (id: number) =>
    call<PlacementAbandonView>(`${BASE}/${String(id)}/abandon`, {}),
  result: (id: number) => call<PlacementResult>(`${BASE}/${String(id)}/result`),
  apply: (
    id: number,
    body: { idempotencyKey: string; expectedGoalId: number | null },
  ) => call<PlacementApplied>(`${BASE}/${String(id)}/apply`, body),
  /** A same-origin `src` for a question picture, through the media BFF. */
  imageSrc: async (mediaId: number): Promise<string | null> => {
    const result = await call<{ src?: unknown }>(
      `/api/learner/media/${String(mediaId)}/access`,
    );
    return result.ok && typeof result.data.src === 'string'
      ? result.data.src
      : null;
  },
};
