import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';

import {
  exactOrigin,
  failure,
  token,
} from '@/features/content/content-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import {
  backendAiFeedbackPageSchema,
  backendAiRuntimeSchema,
} from './admin-ai-contract';
import { AI_FEEDBACK_RATINGS, AI_REASON_MAX_LENGTH } from './admin-ai-values';

const CURSOR = /^[1-9]\d{0,9}$/u;
const LIMIT = /^(?:[1-9]\d?|100)$/u;

async function forward(
  schema: z.ZodType,
  path: string,
  options: { token: string; method?: 'PUT'; body?: unknown },
): Promise<NextResponse> {
  try {
    const response = NextResponse.json(
      schema.parse(await backend.request(path, options)),
    );
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof BackendRequestError) {
      return failure(error.status, error.code);
    }
    return failure(503);
  }
}

/** GET /api/admin/ai/runtime: the kill switch state (re-read from the client). */
export async function handleAiRuntimeGet(
  request: NextRequest,
): Promise<NextResponse> {
  const session = token(request);
  if (!session) return failure(401);
  return forward(backendAiRuntimeSchema, '/api/v1/admin/ai/runtime', {
    token: session,
  });
}

/**
 * PUT /api/admin/ai/runtime, body `{ enabled, reason? }`. Order as TL-70:
 * Origin 403, cookie 401, body 400, backend; the body is rebuilt from the two
 * accepted keys.
 */
export async function handleAiRuntimePut(
  request: NextRequest,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const session = token(request);
  if (!session) return failure(401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure(400);
  }
  if (typeof body !== 'object' || body === null) return failure(400);
  const { enabled, reason } = body as { enabled?: unknown; reason?: unknown };
  if (typeof enabled !== 'boolean') return failure(400);
  // Q409: switching off needs a reason; the runbook curl goes to the backend, not here.
  if (
    (reason !== undefined || !enabled) &&
    (typeof reason !== 'string' ||
      reason.trim().length === 0 ||
      reason.length > AI_REASON_MAX_LENGTH)
  ) {
    return failure(400);
  }
  return forward(backendAiRuntimeSchema, '/api/v1/admin/ai/runtime', {
    token: session,
    method: 'PUT',
    body: { enabled, ...(reason === undefined ? {} : { reason }) },
  });
}

/** GET /api/admin/ai/feedback: only rating, cursor and limit go to the backend. */
export async function handleAiFeedbackGet(
  request: NextRequest,
): Promise<NextResponse> {
  const session = token(request);
  if (!session) return failure(401);
  const input = request.nextUrl.searchParams;
  const query = new URLSearchParams();
  const accepted: [string, (value: string) => boolean][] = [
    ['rating', (value) => AI_FEEDBACK_RATINGS.some((r) => r === value)],
    ['cursor', (value) => CURSOR.test(value)],
    ['limit', (value) => LIMIT.test(value)],
  ];
  for (const [key, valid] of accepted) {
    const value = input.get(key);
    if (value === null) continue;
    if (!valid(value)) return failure(400);
    query.set(key, value);
  }
  const search = query.toString();
  return forward(
    backendAiFeedbackPageSchema,
    `/api/v1/admin/ai/feedback${search ? `?${search}` : ''}`,
    { token: session },
  );
}
