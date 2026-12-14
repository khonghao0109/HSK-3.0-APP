import { NextRequest } from 'next/server';

import { handleScheduleReschedule } from '@/features/schedules/schedules-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return handleScheduleReschedule(request, (await params).id);
}
