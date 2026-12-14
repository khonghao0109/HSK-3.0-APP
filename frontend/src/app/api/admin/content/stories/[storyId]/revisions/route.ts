import { NextRequest } from 'next/server';

import { handleContentRevisionCreate } from '@/features/content/content-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storyId: string }> },
) {
  return handleContentRevisionCreate(
    request,
    'stories',
    (await params).storyId,
  );
}
