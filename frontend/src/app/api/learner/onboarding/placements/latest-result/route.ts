import type { NextRequest } from 'next/server';

import { handlePlacementLatestResult } from '@/features/learner-placement/placement-route-handler';
import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handlePlacementLatestResult(request, onboardingDependencies());
}
