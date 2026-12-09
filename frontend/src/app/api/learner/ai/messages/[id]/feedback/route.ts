import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import { handleAiFeedback } from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleAiFeedback(request, id, aiDependencies());
}
