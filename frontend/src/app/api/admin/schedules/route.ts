import { NextRequest } from 'next/server';

import { handleScheduleCreate } from '@/features/schedules/schedules-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleScheduleCreate(request);
}
