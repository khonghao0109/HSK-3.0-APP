import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';

import {
  consentRequiredResponse,
  isSameOrigin,
  noStore,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import { firstForbiddenKey } from '@/features/learner-exam/exam-forbidden-keys';
import { parseAttemptId } from '@/features/learner-exam/exam-ids';
import type { OnboardingHandlerDependencies } from '@/features/onboarding/onboarding-route-handler';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';

import {
  placementAbandonEnvelopeSchema,
  placementAnswerEnvelopeSchema,
  placementAnswerInputSchema,
  placementCurrentEnvelopeSchema,
  placementStartInputSchema,
  placementViewEnvelopeSchema,
} from './placement-contract';
import { PLACEMENT_FORBIDDEN_KEYS } from './placement-forbidden-keys';

/**
 * M2.3b: BFF of A.6b (ADR-003). The learner token stays server-side; only the
 * machine code of a 409 the screen can act on reaches the browser, `details`
 * never does (the client re-reads `current` instead).
 */
const START_CONFLICTS = ['PLACEMENT_BANK_UNAVAILABLE'];
const ANSWER_CONFLICTS = [
  'PLACEMENT_QUESTION_MISMATCH',
  'PLACEMENT_NOT_IN_PROGRESS',
  'PLACEMENT_EXPIRED',
  'IDEMPOTENCY_KEY_REUSED',
];
const ABANDON_CONFLICTS = ['PLACEMENT_NOT_IN_PROGRESS'];

type Forward = {
  path: string;
  method: 'GET' | 'POST';
  body?: unknown;
  schema: z.ZodType<{ success: true; data: unknown }>;
  conflicts?: readonly string[];
};

function errorResponse(
  error: unknown,
  deps: OnboardingHandlerDependencies,
  conflicts: readonly string[],
): NextResponse {
  const status = statusFromError(error);
  if (isConsentRequiredError(error)) return consentRequiredResponse();
  if (shouldClearLearnerSession(error)) {
    const response = safeResponse(status);
    setClearedCookies(response, {
      cookieName: deps.learnerCookieName,
      production: deps.production,
    });
    return response;
  }
  if (status === 409) {
    const code = error instanceof BackendRequestError ? error.code : undefined;
    if (code === undefined || !conflicts.includes(code)) {
      return safeResponse(503);
    }
    const { kind, message } = normalizeApiFailure({ status: 409 });
    return noStore(
      NextResponse.json(
        { success: false, error: { kind, message, code } },
        { status: 409 },
      ),
    );
  }
  if (status === 400 || status === 404 || status === 429) {
    return safeResponse(status);
  }
  return safeResponse(503);
}

async function forward(
  request: NextRequest,
  deps: OnboardingHandlerDependencies,
  { path, method, body, schema, conflicts = [] }: Forward,
): Promise<NextResponse> {
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);

  let raw: unknown;
  try {
    raw = await deps.requestBackend(path, {
      token,
      method,
      ...(body === undefined ? {} : { body }),
    });
  } catch (error: unknown) {
    return errorResponse(error, deps, conflicts);
  }

  // R11: a backend regression fails closed instead of leaking an answer key.
  if (firstForbiddenKey(raw, PLACEMENT_FORBIDDEN_KEYS) !== null) {
    return safeResponse(503);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return safeResponse(503);
  return noStore(NextResponse.json(parsed.data));
}

async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** `POST /api/learner/onboarding/placements`: start or resume. */
export async function handlePlacementStart(
  request: NextRequest,
  deps: OnboardingHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const input = placementStartInputSchema.safeParse(await readJson(request));
  if (!input.success) return safeResponse(400);
  return forward(request, deps, {
    path: '/api/v1/onboarding/placements',
    method: 'POST',
    body: input.data,
    schema: placementViewEnvelopeSchema,
    conflicts: START_CONFLICTS,
  });
}

/** `GET /api/learner/onboarding/placements/current`. GET skips Origin. */
export async function handlePlacementCurrent(
  request: NextRequest,
  deps: OnboardingHandlerDependencies,
): Promise<NextResponse> {
  return forward(request, deps, {
    path: '/api/v1/onboarding/placements/current',
    method: 'GET',
    schema: placementCurrentEnvelopeSchema,
  });
}

/** `POST /api/learner/onboarding/placements/:id/answers`. */
export async function handlePlacementAnswer(
  request: NextRequest,
  rawId: string,
  deps: OnboardingHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const id = parseAttemptId(rawId);
  if (id === null) return safeResponse(404);
  const input = placementAnswerInputSchema.safeParse(await readJson(request));
  if (!input.success) return safeResponse(400);
  return forward(request, deps, {
    path: `/api/v1/onboarding/placements/${String(id)}/answers`,
    method: 'POST',
    body: input.data,
    schema: placementAnswerEnvelopeSchema,
    conflicts: ANSWER_CONFLICTS,
  });
}

/** `POST /api/learner/onboarding/placements/:id/abandon`. */
export async function handlePlacementAbandon(
  request: NextRequest,
  rawId: string,
  deps: OnboardingHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const id = parseAttemptId(rawId);
  if (id === null) return safeResponse(404);
  return forward(request, deps, {
    path: `/api/v1/onboarding/placements/${String(id)}/abandon`,
    method: 'POST',
    body: {},
    schema: placementAbandonEnvelopeSchema,
    conflicts: ABANDON_CONFLICTS,
  });
}
