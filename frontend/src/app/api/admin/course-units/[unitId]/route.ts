import { NextRequest } from 'next/server';

import { handleUnitUpdate } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ unitId: string }> },
) {
  return handleUnitUpdate(request, (await params).unitId);
}
