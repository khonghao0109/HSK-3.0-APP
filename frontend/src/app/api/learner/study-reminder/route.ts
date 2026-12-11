import type { NextRequest } from 'next/server';

import { onboardingDependencies } from '@/features/onboarding/onboarding-dependencies';
import { handleStudyReminderUpdate } from '@/features/onboarding/onboarding-route-handler';

export const dynamic = 'force-dynamic';

/** F3 (Q468): the "Nhắc học" switch of Hồ sơ. */
export async function PUT(request: NextRequest) {
  return handleStudyReminderUpdate(request, onboardingDependencies());
}
