import { NextRequest } from 'next/server';

import { handleContentArchive } from '@/features/content/content-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ wordId: string }> },
) {
  return handleContentArchive(request, 'words', (await params).wordId);
}
