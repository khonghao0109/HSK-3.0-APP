import { NextRequest } from 'next/server';

import { handleLevelUpdate } from '@/features/levels/level-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ levelId: string }> },
) {
  return handleLevelUpdate(request, (await params).levelId);
}
