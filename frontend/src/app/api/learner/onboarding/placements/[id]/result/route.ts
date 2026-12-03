import type { NextRequest } from 'next/server';

import { handlePlacementResult } from '@/features/learner-placement/placement-route-handler';
import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  ctx: RouteContext<'/api/learner/onboarding/placements/[id]/result'>,
) {
  const { id } = await ctx.params;
  return handlePlacementResult(request, id, onboardingDependencies());
}
