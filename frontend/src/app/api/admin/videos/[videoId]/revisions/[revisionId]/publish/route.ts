import { NextRequest } from 'next/server';

import { handleVideoMutation } from '@/features/admin-videos/video-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ videoId: string; revisionId: string }> },
) {
  const { videoId, revisionId } = await params;
  return handleVideoMutation(request, { kind: 'publish', videoId, revisionId });
}
