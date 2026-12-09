import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import { handleAiDeleteConversation } from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleAiDeleteConversation(request, id, aiDependencies());
}
