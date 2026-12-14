import { NextRequest, NextResponse } from 'next/server';

import {
  exactOrigin,
  failure,
  numericId,
  proxy,
  token,
} from '@/features/content/content-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import { backendAdminLevelSchema } from './level-contract';

/**
 * BFF Level CMS (M5.4): PATCH sửa tên/thứ tự (backend trả LevelAdmin, không
 * `idempotent` nên không dùng `proxy`), publish/archive qua `proxy` chung.
 */
export async function handleLevelUpdate(
  request: NextRequest,
  levelId: string,
): Promise<NextResponse> {
  if (!numericId(levelId)) return failure(400);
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
    const response = backendAdminLevelSchema.parse(
      await backend.request(`/api/v1/admin/cms/levels/${levelId}`, {
        token: session,
        method: 'PATCH',
        body,
      }),
    );
    const result = NextResponse.json(response);
    result.headers.set('cache-control', 'no-store');
    return result;
  } catch (error) {
    return failure(
      error instanceof BackendRequestError ? error.status : 503,
      error instanceof BackendRequestError ? error.code : undefined,
      error instanceof BackendRequestError ? error.details : undefined,
    );
  }
}

/** POST /api/admin/levels/:id/{publish|archive}. */
export async function handleLevelAction(
  request: NextRequest,
  levelId: string,
  action: 'publish' | 'archive',
): Promise<NextResponse> {
  if (!numericId(levelId)) return failure(400);
  return proxy(request, `/api/v1/admin/cms/levels/${levelId}/${action}`, false);
}
