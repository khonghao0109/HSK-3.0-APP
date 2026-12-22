import { NextRequest, NextResponse } from 'next/server';

import {
  consentRequiredResponse,
  isSameOrigin,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';
import { parseLessonId } from '@/features/learner-lesson/lesson-sections';

import {
  backendDictionarySavedSchema,
  backendDictionarySearchSchema,
  backendDictionaryStrokesSchema,
  backendDictionaryTranslationSchema,
} from './dictionary-contract';
import { normalizeSearchQuery } from './dictionary-display';

export type DictionaryHandlerDependencies = {
  appOrigin: string;
  learnerCookieName: string;
  production: boolean;
  requestBackend: <T = unknown>(
    path: string,
    options?: {
      token?: string;
      method?: 'GET' | 'POST' | 'DELETE';
      idempotencyKey?: string;
    },
  ) => Promise<T>;
};

function json(status: number, body: unknown): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/** Backend failure → safe BFF status; 401/403 also clear the learner cookies. */
function backendFailure(
  error: unknown,
  deps: DictionaryHandlerDependencies,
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
  if ([400, 404, 429].includes(status)) return safeResponse(status);
  return safeResponse(503);
}

/** `GET /api/learner/dictionary?q=`: search as the learner types (M2.6b). */
export async function handleDictionarySearch(
  request: NextRequest,
  deps: DictionaryHandlerDependencies,
): Promise<NextResponse> {
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  const q = normalizeSearchQuery(request.nextUrl.searchParams.get('q'));
  if (q === null) return safeResponse(400);

  let raw: unknown;
  try {
    raw = await deps.requestBackend(
      `/api/v1/dictionary?query=${encodeURIComponent(q)}`,
      { token },
    );
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendDictionarySearchSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(200, { success: true, data: parsed.data.data });
}

/**
 * `GET /api/learner/dictionary/translate?q=` (Q569): Google Dịch's machine
 * translation for a query with no dictionary entry; 503 when it is unavailable.
 */
export async function handleDictionaryTranslate(
  request: NextRequest,
  deps: DictionaryHandlerDependencies,
): Promise<NextResponse> {
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  const q = normalizeSearchQuery(request.nextUrl.searchParams.get('q'));
  if (q === null) return safeResponse(400);

  let raw: unknown;
  try {
    raw = await deps.requestBackend(
      `/api/v1/dictionary/translate?query=${encodeURIComponent(q)}`,
      { token },
    );
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendDictionaryTranslationSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(200, { success: true, data: parsed.data.data });
}

/**
 * `POST` (save) and `DELETE` (unsave) `/api/learner/dictionary/words/:id/save`.
 * Each save gets a fresh server-side Idempotency-Key: the backend save is
 * already idempotent per (user, word), the key only satisfies its contract.
 */
export async function handleDictionarySave(
  request: NextRequest,
  rawId: string,
  method: 'POST' | 'DELETE',
  deps: DictionaryHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const wordId = parseLessonId(rawId);
  if (wordId === null) return safeResponse(404);
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);

  let raw: unknown;
  try {
    raw = await deps.requestBackend(
      `/api/v1/dictionary/words/${wordId}/save`,
      method === 'POST'
        ? { token, method, idempotencyKey: crypto.randomUUID() }
        : { token, method },
    );
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendDictionarySavedSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(200, { success: true, data: { saved: parsed.data.data.saved } });
}

/** Same rules as the backend route: 1..16 code points, Han only (G2d). */
function strokeQuery(request: NextRequest): string | null {
  const values = request.nextUrl.searchParams.getAll('hanzi');
  if (values.length !== 1) return null;
  const chars = Array.from(values[0] ?? '');
  if (chars.length === 0 || chars.length > 16) return null;
  return chars.every((char) => /^\p{Script=Han}$/u.test(char))
    ? chars.join('')
    : null;
}

/**
 * `GET /api/learner/dictionary/strokes?hanzi=`: stroke data for the Viết board
 * (G2d). Public on the backend; the learner token is forwarded when present.
 */
export async function handleDictionaryStrokes(
  request: NextRequest,
  deps: DictionaryHandlerDependencies,
): Promise<NextResponse> {
  const hanzi = strokeQuery(request);
  if (hanzi === null) return safeResponse(400);
  const token = request.cookies.get(deps.learnerCookieName)?.value;

  let raw: unknown;
  try {
    raw = await deps.requestBackend(
      `/api/v1/dictionary/characters/strokes?hanzi=${encodeURIComponent(hanzi)}`,
      token ? { token } : undefined,
    );
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendDictionaryStrokesSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(200, { success: true, data: parsed.data.data });
}
