import { NextRequest } from 'next/server';

import { handleVideoDictionarySearch } from '@/features/admin-videos/video-route-handler';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return handleVideoDictionarySearch(request);
}
