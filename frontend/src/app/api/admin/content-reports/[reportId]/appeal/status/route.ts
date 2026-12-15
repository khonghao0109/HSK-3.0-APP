import type { NextRequest } from 'next/server';

import { handleReportTransition } from '@/features/admin-content-reports/admin-reports-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ reportId: string }> },
) {
  return handleReportTransition(request, (await params).reportId, 'appeal');
}
