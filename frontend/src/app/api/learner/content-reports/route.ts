import type { NextRequest } from 'next/server';

import {
  handleReportCreate,
  handleReportList,
} from '@/features/content-report/report-route-handler';
import { reportDependencies } from '@/features/content-report/report-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleReportList(request, reportDependencies());
}

export async function POST(request: NextRequest) {
  return handleReportCreate(request, reportDependencies());
}
