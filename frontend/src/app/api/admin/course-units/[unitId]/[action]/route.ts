import { NextRequest } from 'next/server';

import { handleUnitAction } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

/** publish | archive | lessons; action khác → 400 trong handler. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ unitId: string; action: string }> },
) {
  const { unitId, action } = await params;
  return handleUnitAction(request, unitId, action);
}
