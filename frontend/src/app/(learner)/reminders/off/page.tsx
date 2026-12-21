import type { Metadata } from 'next';

import { ReminderOptOutFlow } from '@/features/learner-account-recovery/reminder-opt-out-flow';
import {
  LearnerAuthArtTall,
  LearnerAuthNav,
} from '@/features/learner-auth/learner-web-auth-chrome';
import { PublicCursor } from '@/features/learner-shell/public-cursor';

// M5.8 (Q480): public page of the email link; no Referer, not indexed.
export const metadata: Metadata = {
  title: 'Tắt nhắc nhở học',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function ReminderOptOutPage() {
  return (
    // Public web frame (M2.10c, Q81), as verify-email; no sign-in needed.
    <div className="w-public">
      <PublicCursor />
      <LearnerAuthNav />
      <main className="app auth">
        <div className="w-public w-auth__form">
          <ReminderOptOutFlow />
        </div>
        <LearnerAuthArtTall />
      </main>
    </div>
  );
}
