import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { failure, token } from '@/features/content/content-route-handler';
import { BackendRequestError } from '@/lib/api/api-error';

import { dashboardCsv } from './dashboard-csv';
import { dashboardSearch, fetchDashboard } from './dashboard-service';

/**
 * M5.5 "Xuất báo cáo": GET chỉ đọc nên không kiểm Origin (link tải không gửi
 * header này); cookie → 401, quyền admin do backend quyết (403).
 */
export async function handleDashboardExport(
  request: NextRequest,
): Promise<NextResponse> {
  const session = token(request);
  if (!session) return failure(401);
  const params = request.nextUrl.searchParams;
  try {
    const data = await fetchDashboard(
      session,
      dashboardSearch({ from: params.get('from'), to: params.get('to') }),
    );
    return new NextResponse(dashboardCsv(data), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="tong-quan-${data.range.from}-${data.range.to}.csv"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    return error instanceof BackendRequestError
      ? failure(error.status, error.code)
      : failure(503);
  }
}
