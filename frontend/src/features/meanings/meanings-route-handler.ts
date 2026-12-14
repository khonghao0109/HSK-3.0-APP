import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';

import {
  exactOrigin,
  failure,
  numericId,
  token,
} from '@/features/content/content-route-handler';
import {
  INVALID_IDEMPOTENCY_KEY,
  readBody,
} from '@/features/exercise-import/exercise-import-route-handler';
import { IDEMPOTENCY_KEY_PATTERN } from '@/features/learner-lesson/lesson-player-model';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import {
  meaningBatchApproveSchema,
  meaningBatchRejectSchema,
  meaningBatchRollbackSchema,
  meaningBatchUploadSchema,
} from './meanings-contract';

/**
 * BFF duyệt lô nghĩa (M1.2a, api.md A.8g). Thứ tự kiểm: Origin 403 → cookie
 * 401 → body 413/400 → (tải lên: Idempotency-Key 400) → backend. Chỉ
 * `code`/`details` đã lọc của BackendRequestError đi tiếp ra browser.
 */
const BASE = '/api/v1/admin/cms/meaning-batches';

async function forward(
  request: NextRequest,
  path: string,
  schema: z.ZodType,
  withKey = false,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const session = token(request);
  if (!session) return failure(401);
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const idempotencyKey = request.headers.get('idempotency-key')?.trim() ?? '';
  if (withKey && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    return failure(400, INVALID_IDEMPOTENCY_KEY);
  }
  try {
    const result = NextResponse.json(
      schema.parse(
        await backend.request(path, {
          token: session,
          method: 'POST',
          body: parsed.body,
          ...(withKey ? { idempotencyKey } : {}),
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

/** POST /api/admin/meanings — tải lô JSON lên (Idempotency-Key bắt buộc). */
export function handleMeaningBatchUpload(request: NextRequest) {
  return forward(request, BASE, meaningBatchUploadSchema, true);
}

/** POST /api/admin/meanings/:id/{approve|reject}. */
export async function handleMeaningBatchAction(
  request: NextRequest,
  id: string,
  action: 'approve' | 'reject',
): Promise<NextResponse> {
  if (!numericId(id)) return failure(400);
  return forward(
    request,
    `${BASE}/${id}/${action}`,
    action === 'approve' ? meaningBatchApproveSchema : meaningBatchRejectSchema,
  );
}

/** POST /api/admin/meanings/rollback — gỡ lô theo `dataSourceCode` (cả lô CLI). */
export function handleMeaningBatchRollback(request: NextRequest) {
  return forward(request, `${BASE}/rollback`, meaningBatchRollbackSchema);
}
