import { NextRequest, NextResponse } from 'next/server';

import {
  consentRequiredResponse,
  isSameOrigin,
  noStore,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';

import {
  appealInputSchema,
  backendCreatedReportSchema,
  backendMyReportSchema,
  backendMyReportsSchema,
  reportInputSchema,
} from './report-contract';
import {
  CATEGORIES_BY_TARGET,
  MY_REPORTS_LIMIT,
  REPORT_CODES,
} from './report-values';

export type ReportHandlerDependencies = {
  appOrigin: string;
  learnerCookieName: string;
  production: boolean;
  requestBackend: (
    path: string,
    options: { token: string; method?: 'POST'; body?: unknown },
  ) => Promise<unknown>;
};

const PAGE = /^[1-9]\d{0,5}$/u;
const REPORT_ID = /^[1-9]\d{0,9}$/u;

function json(status: number, body: unknown): NextResponse {
  return noStore(NextResponse.json(body, { status }));
}

function backendFailure(
  error: unknown,
  deps: ReportHandlerDependencies,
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
  // The backend code tells the daily limit from the throttle (both 429).
  const code = error instanceof BackendRequestError ? error.code : undefined;
  if (code !== undefined && REPORT_CODES.get(code) === status) {
    const { kind, message } = normalizeApiFailure({ status });
    return json(status, { success: false, error: { kind, message, code } });
  }
  if ([400, 404, 429].includes(status)) return safeResponse(status);
  return safeResponse(503);
}

/** Same origin, then session, then body; null means "answer with this". */
async function readInput<T>(
  request: NextRequest,
  deps: ReportHandlerDependencies,
  schema: { safeParse: (input: unknown) => { success: boolean; data?: T } },
): Promise<{ token: string; body: T } | NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  const raw: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success || parsed.data === undefined) return safeResponse(400);
  return { token, body: parsed.data };
}

/** `POST /api/learner/content-reports` (Q519). */
export async function handleReportCreate(
  request: NextRequest,
  deps: ReportHandlerDependencies,
): Promise<NextResponse> {
  const input = await readInput(request, deps, reportInputSchema);
  if (input instanceof NextResponse) return input;
  const { token, body } = input;
  if (!CATEGORIES_BY_TARGET[body.targetType].includes(body.category)) {
    return safeResponse(400);
  }
  let raw: unknown;
  try {
    raw = await deps.requestBackend('/api/v1/content-reports', {
      token,
      method: 'POST',
      body,
    });
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendCreatedReportSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(201, parsed.data);
}

/** `GET /api/learner/content-reports?page=`: "Xem thêm" in the profile. */
export async function handleReportList(
  request: NextRequest,
  deps: ReportHandlerDependencies,
): Promise<NextResponse> {
  const token = request.cookies.get(deps.learnerCookieName)?.value;
  if (!token) return safeResponse(401);
  const page = request.nextUrl.searchParams.get('page') ?? '1';
  if (!PAGE.test(page)) return safeResponse(400);
  let raw: unknown;
  try {
    raw = await deps.requestBackend(
      `/api/v1/content-reports?page=${page}&limit=${MY_REPORTS_LIMIT}`,
      { token },
    );
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendMyReportsSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(200, {
    success: true,
    data: { items: parsed.data.data, total: parsed.data.meta.total },
  });
}

/** `POST /api/learner/content-reports/:id/appeal` (Q519: once, 30 days). */
export async function handleReportAppeal(
  request: NextRequest,
  rawId: string,
  deps: ReportHandlerDependencies,
): Promise<NextResponse> {
  const input = await readInput(request, deps, appealInputSchema);
  if (input instanceof NextResponse) return input;
  if (!REPORT_ID.test(rawId)) return safeResponse(404);
  let raw: unknown;
  try {
    raw = await deps.requestBackend(`/api/v1/content-reports/${rawId}/appeal`, {
      token: input.token,
      method: 'POST',
      body: input.body,
    });
  } catch (error) {
    return backendFailure(error, deps);
  }
  const parsed = backendMyReportSchema.safeParse(raw);
  if (!parsed.success) return safeResponse(502);
  return json(201, parsed.data);
}
