import { NextRequest } from 'next/server';

import { handleLevelAction } from '@/features/levels/level-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ levelId: string }> },
) {
  return handleLevelAction(request, (await params).levelId, 'archive');
}
