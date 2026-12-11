import { NextRequest } from 'next/server';

import { handleVideoMutation } from '@/features/admin-videos/video-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ videoId: string }> },
) {
  const { videoId } = await params;
  return handleVideoMutation(request, { kind: 'update', videoId });
}
