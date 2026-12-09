import { NextRequest, NextResponse } from 'next/server';

import {
  consentRequiredResponse,
  isSameOrigin,
  noStore,
  safeResponse,
  setClearedCookies,
  statusFromError,
} from '@/features/auth/session-route-handlers';
import {
  isConsentRequiredError,
  shouldClearLearnerSession,
} from '@/lib/api/learner-session-failure';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import {
  AI_CURSOR_PATTERN,
  AI_LIMIT_PATTERN,
  AI_ORDER_PATTERN,
  aiChatInputSchema,
  aiConversationsEnvelopeSchema,
  aiDeletedEnvelopeSchema,
  aiFeedbackEnvelopeSchema,
  aiFeedbackInputSchema,
  aiSettingsEnvelopeSchema,
  aiSettingsInputSchema,
  aiErrorDetailsSchema,
  aiMessagesEnvelopeSchema,
  aiStatusEnvelopeSchema,
} from './ai-contract';

export type AiHandlerDependencies = {
  appOrigin: string;
  learnerCookieName: string;
  production: boolean;
  requestBackend: (
    path: string,
    options: {
      token: string;
      method?: 'POST' | 'PUT' | 'DELETE';
      body?: unknown;
    },
  ) => Promise<unknown>;
  streamBackend: (
    path: string,
    options: { token: string; body: unknown; signal: AbortSignal },
  ) => Promise<Response>;
};

type Schema = {
  safeParse: (
    raw: unknown,
  ) => { success: true; data: { data: unknown } } | { success: false };
};

/** chat-spec §6.1: statuses whose backend code the island acts on. */
const PASSED_STATUSES = new Set([400, 404, 409, 422, 429, 503]);

const STREAM_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  'x-accel-buffering': 'no',
};

/** The backend code survives; of `details` only the chat-spec §6.1 fields. */
function failure(
  status: number,
  code: string | undefined,
  details: Record<string, unknown> | undefined,
  deps: AiHandlerDependencies,
): NextResponse {
  if (isConsentRequiredError({ status, code }))
    return consentRequiredResponse();
  if (shouldClearLearnerSession({ status, code })) {
    const response = safeResponse(status);
    setClearedCookies(response, {
      cookieName: deps.learnerCookieName,
      production: deps.production,
    });
    return response;
  }
  if (!PASSED_STATUSES.has(status)) return safeResponse(503);
  const normalized = normalizeApiFailure({ status });
  return noStore(
    NextResponse.json(
      {
        success: false,
        error: {
          kind: normalized.kind,
          message: normalized.message,
          ...(code ? { code } : {}),
          ...(details ? { details } : {}),
        },
      },
      { status },
    ),
  );
}

function allowedDetails(body: unknown): Record<string, unknown> | undefined {
  const raw =
    typeof body === 'object' && body !== null && 'error' in body
      ? (body.error as { details?: unknown } | null)?.details
      : undefined;
  const parsed = aiErrorDetailsSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const kept = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

async function forward(
  deps: AiHandlerDependencies,
  path: string,
  token: string,
  schema: Schema,
  write?: { method: 'POST' | 'PUT' | 'DELETE'; body?: unknown },
): Promise<NextResponse> {
  let raw: unknown;
  try {
    raw = await deps.requestBackend(path, { token, ...write });
  } catch (error: unknown) {
    return error instanceof BackendRequestError
      ? failure(error.status, error.code, undefined, deps)
      : failure(statusFromError(error), undefined, undefined, deps);
  }
  // The parsed projection is the allowlist: unknown keys are dropped.
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return safeResponse(503);
  return noStore(NextResponse.json({ success: true, data: parsed.data.data }));
}

function tokenOf(
  request: NextRequest,
  deps: AiHandlerDependencies,
): string | null {
  return request.cookies.get(deps.learnerCookieName)?.value || null;
}

/** Rebuilds the query from the named params; null when one is invalid. */
function pageQuery(
  request: NextRequest,
  names: readonly (readonly [string, RegExp])[],
): string | null {
  const query = new URLSearchParams();
  for (const [name, pattern] of names) {
    const value = request.nextUrl.searchParams.get(name);
    if (value === null) continue;
    if (!pattern.test(value)) return null;
    query.set(name, value);
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

const PAGE = [
  ['cursor', AI_CURSOR_PATTERN],
  ['limit', AI_LIMIT_PATTERN],
] as const;

/** `GET /api/learner/ai/status`. GET skips the Origin check. */
export async function handleAiStatus(
  request: NextRequest,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const token = tokenOf(request, deps);
  if (!token) return safeResponse(401);
  return forward(deps, '/api/v1/ai/status', token, aiStatusEnvelopeSchema);
}

/** `GET /api/learner/ai/conversations?cursor&limit`. */
export async function handleAiConversations(
  request: NextRequest,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const query = pageQuery(request, PAGE);
  if (query === null) return safeResponse(400);
  const token = tokenOf(request, deps);
  if (!token) return safeResponse(401);
  return forward(
    deps,
    `/api/v1/ai/conversations${query}`,
    token,
    aiConversationsEnvelopeSchema,
  );
}

/** `GET /api/learner/ai/conversations/:id/messages?order&cursor&limit`. */
export async function handleAiMessages(
  request: NextRequest,
  rawId: string,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  if (!AI_CURSOR_PATTERN.test(rawId)) return safeResponse(404);
  const query = pageQuery(request, [['order', AI_ORDER_PATTERN], ...PAGE]);
  if (query === null) return safeResponse(400);
  const token = tokenOf(request, deps);
  if (!token) return safeResponse(401);
  return forward(
    deps,
    `/api/v1/ai/conversations/${rawId}/messages${query}`,
    token,
    aiMessagesEnvelopeSchema,
  );
}

async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return undefined;
  }
}

/** `POST /api/learner/ai/chat`: the SSE answer is piped, never buffered. */
export async function handleAiChat(
  request: NextRequest,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  const token = tokenOf(request, deps);
  if (!token) return safeResponse(401);
  const input = aiChatInputSchema.safeParse(await readJson(request));
  if (!input.success) return safeResponse(400);
  const { clientEventId, conversationId, message, context } = input.data;

  let upstream: Response;
  try {
    upstream = await deps.streamBackend('/api/v1/ai/chat', {
      token,
      body: {
        clientEventId,
        ...(conversationId === undefined ? {} : { conversationId }),
        message,
        ...(context === undefined ? {} : { context }),
      },
      signal: request.signal,
    });
  } catch {
    return safeResponse(503);
  }

  if (!upstream.ok) {
    const body: unknown = await upstream.json().catch(() => null);
    const { code } = normalizeApiFailure({ status: upstream.status, body });
    return failure(upstream.status, code, allowedDetails(body), deps);
  }
  const type = upstream.headers.get('content-type') ?? '';
  if (!type.startsWith('text/event-stream') || !upstream.body) {
    await upstream.body?.cancel();
    return safeResponse(503);
  }
  return new NextResponse(upstream.body, {
    status: 200,
    headers: STREAM_HEADERS,
  });
}

/** Write routes: Origin → 403, id → 404, cookie → 401; else the token. */
function writeToken(
  request: NextRequest,
  deps: AiHandlerDependencies,
  rawId?: string,
): string | NextResponse {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  if (rawId !== undefined && !AI_CURSOR_PATTERN.test(rawId))
    return safeResponse(404);
  return tokenOf(request, deps) ?? safeResponse(401);
}

/** `POST /api/learner/ai/messages/:id/feedback`. */
export async function handleAiFeedback(
  request: NextRequest,
  rawId: string,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const token = writeToken(request, deps, rawId);
  if (typeof token !== 'string') return token;
  const input = aiFeedbackInputSchema.safeParse(await readJson(request));
  if (!input.success) return safeResponse(400);
  // Zod's output holds only the schema keys; absent options stay absent.
  return forward(
    deps,
    `/api/v1/ai/messages/${rawId}/feedback`,
    token,
    aiFeedbackEnvelopeSchema,
    { method: 'POST', body: input.data },
  );
}

/** `PUT /api/learner/ai/settings`. */
export async function handleAiSettings(
  request: NextRequest,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const token = writeToken(request, deps);
  if (typeof token !== 'string') return token;
  const input = aiSettingsInputSchema.safeParse(await readJson(request));
  if (!input.success) return safeResponse(400);
  return forward(deps, '/api/v1/ai/settings', token, aiSettingsEnvelopeSchema, {
    method: 'PUT',
    body: { tutorEnabled: input.data.tutorEnabled },
  });
}

/** `DELETE /api/learner/ai/conversations/:id`; no consent needed (§1.2). */
export async function handleAiDeleteConversation(
  request: NextRequest,
  rawId: string,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const token = writeToken(request, deps, rawId);
  if (typeof token !== 'string') return token;
  return forward(
    deps,
    `/api/v1/ai/conversations/${rawId}`,
    token,
    aiDeletedEnvelopeSchema,
    { method: 'DELETE' },
  );
}

/** `DELETE /api/learner/ai/conversations`; no consent needed (§1.2). */
export async function handleAiDeleteConversations(
  request: NextRequest,
  deps: AiHandlerDependencies,
): Promise<NextResponse> {
  const token = writeToken(request, deps);
  if (typeof token !== 'string') return token;
  return forward(
    deps,
    '/api/v1/ai/conversations',
    token,
    aiDeletedEnvelopeSchema,
    { method: 'DELETE' },
  );
}
