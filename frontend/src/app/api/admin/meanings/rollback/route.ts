import { NextRequest } from 'next/server';

import { handleMeaningBatchRollback } from '@/features/meanings/meanings-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleMeaningBatchRollback(request);
}
