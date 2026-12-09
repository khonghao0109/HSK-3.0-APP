import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import {
  handleAiConversations,
  handleAiDeleteConversations,
} from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleAiConversations(request, aiDependencies());
}

export async function DELETE(request: NextRequest) {
  return handleAiDeleteConversations(request, aiDependencies());
}
