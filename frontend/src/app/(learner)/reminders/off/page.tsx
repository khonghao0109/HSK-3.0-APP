import type { Metadata } from 'next';

import { ReminderOptOutFlow } from '@/features/learner-account-recovery/reminder-opt-out-flow';
import {
  LearnerAuthFrame,
  serverAuthTheme,
} from '@/features/learner-auth/learner-auth-frame';

// M5.8 (Q480): public page of the email link; no Referer, not indexed.
export const metadata: Metadata = {
  title: 'Tắt nhắc nhở học',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

// L-P16: the same mint frame as /verify-email (Q546), with its own cursor
// (LandingShell); no sign-in needed.
export default async function ReminderOptOutPage() {
  return (
    <LearnerAuthFrame theme={await serverAuthTheme()} art="path">
      <ReminderOptOutFlow />
    </LearnerAuthFrame>
  );
}
