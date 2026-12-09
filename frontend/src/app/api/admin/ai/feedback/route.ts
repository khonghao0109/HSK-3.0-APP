import { NextRequest } from 'next/server';

import { handleAiFeedbackGet } from '@/features/admin-ai/admin-ai-route-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleAiFeedbackGet(request);
}
