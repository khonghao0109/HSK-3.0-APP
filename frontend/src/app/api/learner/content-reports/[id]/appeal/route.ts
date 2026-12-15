import type { NextRequest } from 'next/server';

import { handleReportAppeal } from '@/features/content-report/report-route-handler';
import { reportDependencies } from '@/features/content-report/report-service';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  ctx: RouteContext<'/api/learner/content-reports/[id]/appeal'>,
) {
  return handleReportAppeal(
    request,
    (await ctx.params).id,
    reportDependencies(),
  );
}
