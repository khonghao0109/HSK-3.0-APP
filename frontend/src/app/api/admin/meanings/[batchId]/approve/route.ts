import { NextRequest } from 'next/server';

import { handleMeaningBatchAction } from '@/features/meanings/meanings-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> },
) {
  return handleMeaningBatchAction(request, (await params).batchId, 'approve');
}
