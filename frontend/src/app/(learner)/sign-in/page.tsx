import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import {
  LearnerAuthFrame,
  serverAuthTheme,
} from '@/features/learner-auth/learner-auth-frame';
import { LearnerLoginForm } from '@/features/learner-auth/learner-login-form';
import { LearnerAuthSwitch } from '@/features/learner-auth/learner-web-auth-chrome';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { signInTarget } from '@/features/learner-auth/sign-in-next';

export const metadata: Metadata = {
  title: 'Đăng nhập',
};

export default async function LearnerSignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    anchor?: string | string[];
    oauth?: string | string[];
  }>;
}) {
  // Exact-match allowlist: `verify-email` (Q73) and `/learn/profile` (F3, the
  // reminder email's "Tắt nhắc nhở"), with `anchor=nhac-hoc` for its section
  // (R7); any other value is ignored, so sign-in never redirects elsewhere.
  const { next, anchor, oauth } = await searchParams;
  const nextPath = signInTarget(next, anchor);
  const session = await getServerLearnerSession();
  if (session.state === 'learner') {
    redirect(nextPath ?? '/learn');
  }

  return (
    <LearnerAuthFrame theme={await serverAuthTheme()} art="path">
      <h1 className="auth__title">
        Chào mừng đến với <span>Hán Lộ</span>
      </h1>
      <p className="auth__subtitle">Đăng nhập để tiếp tục học</p>

      <LearnerLoginForm
        nextPath={nextPath}
        oauthError={typeof oauth === 'string' ? oauth : undefined}
        switchLink={<LearnerAuthSwitch target="sign-up" />}
      />
    </LearnerAuthFrame>
  );
}
