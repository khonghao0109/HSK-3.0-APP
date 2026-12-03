import type { NextRequest } from 'next/server';

import { handlePlacementAnswer } from '@/features/learner-placement/placement-route-handler';
import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  ctx: RouteContext<'/api/learner/onboarding/placements/[id]/answers'>,
) {
  const { id } = await ctx.params;
  return handlePlacementAnswer(request, id, onboardingDependencies());
}
