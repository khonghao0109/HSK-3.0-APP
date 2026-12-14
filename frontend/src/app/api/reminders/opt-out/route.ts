import type { NextRequest } from 'next/server';

import { handleReminderOptOut } from '@/features/learner-account-recovery/recovery-route-handler';
import { recoveryDependencies } from '@/features/learner-account-recovery/recovery-service';

export const dynamic = 'force-dynamic';

/** M5.8 (Q480): one-click "Tắt nhắc nhở" link of the study reminder email. */
export async function POST(request: NextRequest) {
  return handleReminderOptOut(request, recoveryDependencies());
}
