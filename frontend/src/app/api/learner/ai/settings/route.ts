import type { NextRequest } from 'next/server';

import { aiDependencies } from '@/features/learner-ai/ai-dependencies';
import { handleAiSettings } from '@/features/learner-ai/ai-route-handler';

export const dynamic = 'force-dynamic';

export async function PUT(request: NextRequest) {
  return handleAiSettings(request, aiDependencies());
}
