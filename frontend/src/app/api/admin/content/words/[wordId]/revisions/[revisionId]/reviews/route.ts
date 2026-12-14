import { NextRequest } from 'next/server';

import { handleContentRevisionAction } from '@/features/content/content-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ wordId: string; revisionId: string }> },
) {
  const { wordId, revisionId } = await params;
  return handleContentRevisionAction(
    request,
    'words',
    wordId,
    revisionId,
    'reviews',
  );
}
