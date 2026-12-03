import type { NextRequest } from 'next/server';

import { handlePlacementReview } from '@/features/learner-placement/placement-route-handler';
import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  ctx: RouteContext<'/api/learner/onboarding/placements/[id]/review'>,
) {
  const { id } = await ctx.params;
  return handlePlacementReview(request, id, onboardingDependencies());
}
