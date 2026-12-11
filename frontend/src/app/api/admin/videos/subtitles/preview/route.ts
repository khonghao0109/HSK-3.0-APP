import { NextRequest } from 'next/server';

import { handleVideoMutation } from '@/features/admin-videos/video-route-handler';

export const dynamic = 'force-dynamic';

export function POST(request: NextRequest) {
  return handleVideoMutation(request, { kind: 'preview' });
}
