import { NextRequest } from 'next/server';

import { handleDashboardExport } from '@/features/admin-dashboard/dashboard-export-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleDashboardExport(request);
}
