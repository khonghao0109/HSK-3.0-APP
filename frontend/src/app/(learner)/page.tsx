import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { LandingShell } from '@/features/learner-landing/landing-shell';
import {
  LANDING_THEME_COOKIE,
  parseLandingTheme,
} from '@/features/learner-landing/landing-theme';
import { LearnerLanding } from '@/features/learner-landing/learner-landing';
import { LearnerLandingNav } from '@/features/learner-landing/learner-landing-nav';
import { LearnerPublicFooter } from '@/features/learner-shell/learner-public-footer';

import './learner-landing.css';

export const metadata: Metadata = {
  title: {
    absolute: 'Hán Lộ — Con đường chinh phục tiếng Trung',
  },
};

/** Trang chủ công khai, một cây DOM từ 360px (Q540). */
export default async function LearnerWelcomePage() {
  const session = await getServerLearnerSession();
  if (session.state === 'learner') {
    redirect('/learn');
  }
  const theme = parseLandingTheme(
    (await cookies()).get(LANDING_THEME_COOKIE)?.value,
  );

  return (
    <LandingShell initialTheme={theme}>
      <LearnerLandingNav />
      <main>
        <LearnerLanding />
      </main>
      <LearnerPublicFooter />
    </LandingShell>
  );
}
