import type { NextRequest } from 'next/server';

import { handlePlacementStart } from '@/features/learner-placement/placement-route-handler';
import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handlePlacementStart(request, onboardingDependencies());
}
