import { NextRequest } from 'next/server';

import { handleTestGenerate } from '@/features/tests/test-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleTestGenerate(request);
}
