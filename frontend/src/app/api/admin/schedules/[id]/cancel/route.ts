import { NextRequest } from 'next/server';

import { handleScheduleCancel } from '@/features/schedules/schedules-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return handleScheduleCancel(request, (await params).id);
}
