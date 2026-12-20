import type { ReactNode } from 'react';

import {
  LandingShell,
  LandingThemeButton,
} from '@/features/learner-landing/landing-shell';
import type { LandingTheme } from '@/features/learner-landing/landing-theme';

import '@/app/(learner)/learner-landing.css';
import '@/app/(learner)/learner-onboarding.css';

/**
 * Root of the onboarding steps and the placement test (Q548): theme, pause button and
 * cursor of `/` around the frame each form keeps (`.w-public`). One theme
 * button for both navs: CSS puts it at the top right, and like the pause button
 * it comes after the page, so Tab starts with the step itself.
 */
export function OnboardingShell({
  theme,
  calm,
  children,
}: {
  theme: LandingTheme | null;
  /** The placement test: no cursor, no effects, no pause button. */
  calm?: boolean;
  children: ReactNode;
}) {
  return (
    <LandingShell
      className={calm ? 'obn obn-calm' : 'obn'}
      calm={calm}
      initialTheme={theme}
    >
      {children}
      <div className="obn-theme">
        <LandingThemeButton />
      </div>
    </LandingShell>
  );
}
