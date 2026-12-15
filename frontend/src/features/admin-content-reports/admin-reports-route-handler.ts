import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  exactOrigin,
  failure,
  token,
} from '@/features/content/content-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import { backendAdminReportSchema } from './admin-reports-contract';
import { parseTransition } from './admin-reports-values';

const REPORT_ID = /^[1-9]\d{0,9}$/u;

/**
 * PATCH /api/admin/content-reports/:id/status and …/appeal/status. Order as
 * TL-70: Origin 403, id 400, cookie 401, body 400, backend; the body is
 * rebuilt from the accepted keys.
 */
export async function handleReportTransition(
  request: NextRequest,
  rawId: string,
  kind: 'report' | 'appeal',
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  if (!REPORT_ID.test(rawId)) return failure(400);
  const session = token(request);
  if (!session) return failure(401);
  const body = parseTransition(await request.json().catch(() => null));
  if (!body) return failure(400);
  try {
    const response = NextResponse.json(
      backendAdminReportSchema.parse(
        await backend.request(
          `/api/v1/admin/content-reports/${rawId}/${kind === 'appeal' ? 'appeal/' : ''}status`,
          { token: session, method: 'PATCH', body },
        ),
      ),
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
