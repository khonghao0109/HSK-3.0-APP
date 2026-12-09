import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import { handleAiChat } from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleAiChat(request, aiDependencies());
}
