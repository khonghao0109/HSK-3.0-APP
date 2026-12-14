import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';

import {
  exactOrigin,
  failure,
  numericId,
  proxy,
  token,
} from '@/features/content/content-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import {
  backendCourseSchema,
  backendCourseUnitSchema,
} from './course-contract';

/**
 * BFF Course CMS (M5.4, ADR-009 C3b-2). Tạo/sửa khoá và đơn vị: backend trả
 * thẳng CourseAdmin/UnitAdmin (không `idempotent`) nên đi qua `forward`;
 * publish/archive và tạo bài trong đơn vị đi qua `proxy` chung của CMS.
 */
const BASE = '/api/v1/admin/cms';

async function forward(
  request: NextRequest,
  path: string,
  method: 'POST' | 'PATCH',
  schema: z.ZodType,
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
  try {
    const result = NextResponse.json(
      schema.parse(
        await backend.request(path, { token: session, method, body }),
      ),
    );
    result.headers.set('cache-control', 'no-store');
    return result;
  } catch (error) {
    return error instanceof BackendRequestError
      ? failure(error.status, error.code, error.details)
      : failure(503);
  }
}

export async function handleCourseCreate(request: NextRequest) {
  return forward(request, `${BASE}/courses`, 'POST', backendCourseSchema);
}

export async function handleCourseUpdate(request: NextRequest, id: string) {
  if (!numericId(id)) return failure(400);
  return forward(
    request,
    `${BASE}/courses/${id}`,
    'PATCH',
    backendCourseSchema,
  );
}

/** POST /api/admin/courses/:id/{publish|archive}. */
export async function handleCourseAction(
  request: NextRequest,
  id: string,
  action: string,
) {
  if (!numericId(id) || (action !== 'publish' && action !== 'archive'))
    return failure(400);
  return proxy(request, `${BASE}/courses/${id}/${action}`, false);
}

export async function handleUnitCreate(request: NextRequest) {
  return forward(
    request,
    `${BASE}/course-units`,
    'POST',
    backendCourseUnitSchema,
  );
}

export async function handleUnitUpdate(request: NextRequest, id: string) {
  if (!numericId(id)) return failure(400);
  return forward(
    request,
    `${BASE}/course-units/${id}`,
    'PATCH',
    backendCourseUnitSchema,
  );
}

/** POST /api/admin/course-units/:id/{publish|archive|lessons}. */
export async function handleUnitAction(
  request: NextRequest,
  id: string,
  action: string,
) {
  if (
    !numericId(id) ||
    (action !== 'publish' && action !== 'archive' && action !== 'lessons')
  )
    return failure(400);
  return proxy(
    request,
    `${BASE}/course-units/${id}/${action}`,
    action === 'lessons',
  );
}
