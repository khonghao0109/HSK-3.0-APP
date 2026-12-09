import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import { handleAiConversations } from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleAiConversations(request, aiDependencies());
}
