import type { Metadata } from 'next';

import { VerifyEmailFlow } from '@/features/learner-account-recovery/verify-email-flow';
import {
  LearnerAuthFrame,
  serverAuthTheme,
} from '@/features/learner-auth/learner-auth-frame';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export const metadata: Metadata = {
  title: 'Xác thực email',
};

export default async function VerifyEmailPage() {
  const session = await getServerLearnerSession();
  return (
    <LearnerAuthFrame theme={await serverAuthTheme()} art="path">
      <VerifyEmailFlow signedIn={session.state === 'learner'} />
    </LearnerAuthFrame>
  );
}
