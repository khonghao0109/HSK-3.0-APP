import { NextRequest } from 'next/server';

import { handleMeaningBatchUpload } from '@/features/meanings/meanings-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleMeaningBatchUpload(request);
}
