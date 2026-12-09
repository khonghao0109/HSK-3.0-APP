import { NextRequest } from 'next/server';

import {
  handleAiRuntimeGet,
  handleAiRuntimePut,
} from '@/features/admin-ai/admin-ai-route-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleAiRuntimeGet(request);
}

export async function PUT(request: NextRequest) {
  return handleAiRuntimePut(request);
}
