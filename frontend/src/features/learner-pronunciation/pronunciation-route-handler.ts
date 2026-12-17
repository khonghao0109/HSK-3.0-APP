import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import {
  consentRequiredResponse,
  isSameOrigin,
  noStore,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import { backendEnvelope } from '@/lib/api/backend-envelope';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';

import { PRONUNCIATION_CONSENT_CODE } from './pronunciation-values';

/** The backend's 512 KB recording plus 16 KB for the multipart envelope. */
export const PRONUNCIATION_BFF_MAX_BYTES = (512 + 16) * 1024;
const TIMEOUT_MS = 15_000;
const MULTIPART = /^multipart\/form-data;.*\bboundary=[^\s;]+/iu;
/** Statuses whose backend code the learner's page explains (api.md A.17). */
const PASSED_STATUSES = new Set([400, 404, 413, 415, 422, 429, 503]);

const tone = z.number().int().min(1).max(5);
const assessmentSchema = backendEnvelope(
  z.object({
    wordId: z.number().int().positive(),
    experimental: z.literal(true),
    syllables: z
      .array(
        z.object({
          hanzi: z.string().min(1),
          pinyin: z.string().min(1),
          expectedTone: tone,
          acceptedTones: z.array(tone).min(1),
          heardTone: tone.nullable(),
          verdict: z.enum(['correct', 'close', 'wrong', 'uncertain']),
          initialFinal: z.literal('not_scored'),
        }),
      )
      .min(1),
  }),
);

export type PronunciationHandlerDependencies = {
  appOrigin: string;
  learnerCookieName: string;
  production: boolean;
  uploadBackend: (
    path: string,
    options: {
      token: string;
      contentType: string;
      body: ArrayBuffer;
      timeoutMs: number;
    },
  ) => Promise<unknown>;
};

function failure(status: number, code?: string): NextResponse {
  const { kind, message } = normalizeApiFailure({ status });
  return noStore(
    NextResponse.json(
      { success: false, error: { kind, message, ...(code ? { code } : {}) } },
      { status },
    ),
  );
}

function backendFailure(
  error: unknown,
  deps: PronunciationHandlerDependencies,
): NextResponse {
  const status = statusFromError(error);
  const code = error instanceof BackendRequestError ? error.code : undefined;
  if (isConsentRequiredError(error)) return consentRequiredResponse();
  // Before shouldClearLearnerSession: it signs the learner out on other 403s.
  if (status === 403 && code === PRONUNCIATION_CONSENT_CODE)
    return failure(status, code);
  if (shouldClearLearnerSession(error)) {
    const response = safeResponse(status);
    setClearedCookies(response, {
      cookieName: deps.learnerCookieName,
      production: deps.production,
    });
    return response;
  }
  return PASSED_STATUSES.has(status)
    ? failure(status, code)
    : safeResponse(503);
}

/**
 * `POST /api/learner/pronunciation/assessments` (M7.2 1b). Checks in order:
 * Origin 403, learner cookie 401, type 415, declared size 411/413 before the
 * body is read, then its real size 413/400. Nothing is stored or logged (Q528).
 */
export async function handlePronunciationAssessment(
  request: NextRequest,
  deps: PronunciationHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  const contentType = request.headers.get('content-type') ?? '';
  if (!MULTIPART.test(contentType)) return failure(415, 'MULTIPART_INVALID');
  const declared = request.headers.get('content-length');
  if (declared === null || !/^\d+$/u.test(declared)) return failure(411);
  if (Number(declared) > PRONUNCIATION_BFF_MAX_BYTES)
    return failure(413, 'UPLOAD_TOO_LARGE');
  let body: ArrayBuffer;
  try {
    body = await request.arrayBuffer();
  } catch {
    return failure(400, 'MULTIPART_INVALID');
  }
  if (body.byteLength > PRONUNCIATION_BFF_MAX_BYTES)
    return failure(413, 'UPLOAD_TOO_LARGE');
  if (body.byteLength !== Number(declared))
    return failure(400, 'UPLOAD_BODY_INCOMPLETE');

  let raw: unknown;
  try {
    raw = await deps.uploadBackend('/api/v1/pronunciation/assessments', {
      token,
      contentType,
      body,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error: unknown) {
    return backendFailure(error, deps);
  }
  const parsed = assessmentSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(503);
  return noStore(NextResponse.json({ success: true, data: parsed.data.data }));
}
