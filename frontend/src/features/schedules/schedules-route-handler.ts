import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  exactOrigin,
  failure,
  numericId,
  token,
} from '@/features/content/content-route-handler';
import { readBody } from '@/features/exercise-import/exercise-import-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import { scheduleMutationSchema } from './schedules-contract';

/**
 * BFF hẹn giờ xuất bản (M5.4, api.md A.8h). Thứ tự kiểm: Origin 403 → cookie
 * 401 → body 413/400 → backend. Chỉ `code`/`details` đã lọc đi ra browser.
 */
const BASE = '/api/v1/admin/cms/scheduled-publishes';

async function forward(
  request: NextRequest,
  path: string,
  method: 'POST' | 'PATCH',
  withBody: boolean,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const session = token(request);
  if (!session) return failure(401);
  let body: unknown;
  if (withBody) {
    const parsed = await readBody(request);
    if (!parsed.ok) return parsed.response;
    body = parsed.body;
  }
  try {
    const result = NextResponse.json(
      scheduleMutationSchema.parse(
        await backend.request(path, {
          token: session,
          method,
          ...(withBody ? { body } : {}),
        }),
      ),
    );
    result.headers.set('cache-control', 'no-store');
    return result;
  } catch (error) {
    if (error instanceof BackendRequestError) {
      return failure(error.status, error.code, error.details);
    }
    return failure(503);
  }
}

/** POST /api/admin/schedules — tạo lịch. */
export function handleScheduleCreate(request: NextRequest) {
  return forward(request, BASE, 'POST', true);
}

/** PATCH /api/admin/schedules/:id — đổi giờ. */
export function handleScheduleReschedule(request: NextRequest, id: string) {
  if (!numericId(id)) return Promise.resolve(failure(400));
  return forward(request, `${BASE}/${id}`, 'PATCH', true);
}

/** POST /api/admin/schedules/:id/cancel — huỷ. */
export function handleScheduleCancel(request: NextRequest, id: string) {
  if (!numericId(id)) return Promise.resolve(failure(400));
  return forward(request, `${BASE}/${id}/cancel`, 'POST', false);
}
