import { NextRequest } from 'next/server';

import { handleContentRevisionAction } from '@/features/content/content-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storyId: string; revisionId: string }> },
) {
  const { storyId, revisionId } = await params;
  return handleContentRevisionAction(
    request,
    'stories',
    storyId,
    revisionId,
    'publish',
  );
}
