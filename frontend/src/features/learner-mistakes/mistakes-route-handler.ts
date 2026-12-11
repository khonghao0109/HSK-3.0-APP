import { NextResponse, type NextRequest } from 'next/server';

import {
  consentRequiredResponse,
  noStore,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';

import {
  backendMistakeSummarySchema,
  backendMistakesPageSchema,
} from './mistakes-contract';
import { LEVEL_CODE } from './mistakes-values';

export type MistakesHandlerDependencies = {
  learnerCookieName: string;
  production: boolean;
  requestBackend: (
    path: string,
    options: { token: string },
  ) => Promise<unknown>;
};

const ID = /^[1-9]\d{0,9}$/u;
const isId = (value: string) =>
  ID.test(value) && Number(value) <= 2_147_483_647;

/** A.7d query keys in the order the backend path is rebuilt. */
const LIST_KEYS = {
  page: isId,
  limit: (value: string) => isId(value) && Number(value) <= 50,
  source: (value: string) => value === 'lesson' || value === 'exam',
  status: (value: string) => ['open', 'fixed', 'all'].includes(value),
  lessonId: isId,
  levelCode: (value: string) => LEVEL_CODE.test(value),
} as const;
const SUMMARY_KEYS = ['source', 'status'] as const;

/**
 * Strict query check (the backend 400s unknown keys too); returns the
 * rebuilt query string, or null for a bad one.
 */
function rebuildQuery(
  request: NextRequest,
  allowed: readonly (keyof typeof LIST_KEYS)[],
): string | null {
  const params = request.nextUrl.searchParams;
  const out = new URLSearchParams();
  for (const key of new Set(params.keys())) {
    if (!allowed.includes(key as keyof typeof LIST_KEYS)) return null;
  }
  for (const key of allowed) {
    const values = params.getAll(key);
    if (values.length === 0) continue;
    const [value] = values;
    if (values.length > 1 || value === undefined || !LIST_KEYS[key](value)) {
      return null;
    }
    out.set(key, value);
  }
  return out.toString();
}

function failure(
  error: unknown,
  deps: MistakesHandlerDependencies,
): NextResponse {
  if (isConsentRequiredError(error)) return consentRequiredResponse();
  const status = statusFromError(error);
  if (shouldClearLearnerSession(error)) {
    const response = safeResponse(status);
    setClearedCookies(response, {
      cookieName: deps.learnerCookieName,
      production: deps.production,
    });
    return response;
  }
  return safeResponse(status === 400 || status === 429 ? status : 503);
}

async function read(
  request: NextRequest,
  deps: MistakesHandlerDependencies,
  path: string,
  keys: readonly (keyof typeof LIST_KEYS)[],
  project: (raw: unknown) => object | null,
): Promise<NextResponse> {
  const query = rebuildQuery(request, keys);
  if (query === null) return safeResponse(400);
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  let raw: unknown;
  try {
    raw = await deps.requestBackend(query ? `${path}?${query}` : path, {
      token,
    });
  } catch (error: unknown) {
    return failure(error, deps);
  }
  // The parsed projection is the allowlist: unknown keys are dropped.
  const body = project(raw);
  if (body === null) return safeResponse(503);
  return noStore(NextResponse.json(body, { status: 200 }));
}

/** `GET /api/learner/mistakes` (M3.6, A.7d): items plus pagination. */
export function handleMistakesList(
  request: NextRequest,
  deps: MistakesHandlerDependencies,
): Promise<NextResponse> {
  return read(
    request,
    deps,
    '/api/v1/learning/mistakes',
    Object.keys(LIST_KEYS) as (keyof typeof LIST_KEYS)[],
    (raw) => {
      const parsed = backendMistakesPageSchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    },
  );
}

/** `GET /api/learner/mistakes/summary`: chips and the counter. */
export function handleMistakesSummary(
  request: NextRequest,
  deps: MistakesHandlerDependencies,
): Promise<NextResponse> {
  return read(
    request,
    deps,
    '/api/v1/learning/mistakes/summary',
    SUMMARY_KEYS,
    (raw) => {
      const parsed = backendMistakeSummarySchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    },
  );
}
