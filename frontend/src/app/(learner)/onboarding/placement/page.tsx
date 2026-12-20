import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import { PlacementChoice } from '@/features/learner-placement/placement-choice';
import type {
  OnboardingStatus,
  UserGoal,
} from '@/features/onboarding/onboarding-contract';
import {
  getCurrentGoal,
  getOnboardingStatus,
} from '@/features/onboarding/onboarding-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

export const metadata: Metadata = {
  title: 'Bạn muốn bắt đầu thế nào?',
};

/** M2.3b: the optional placement step after the plan step (spec §1.1, Q374). */
export default async function OnboardingPlacementPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  let status: OnboardingStatus;
  let goal: UserGoal | null;
  try {
    [status, goal] = await Promise.all([
      getOnboardingStatus(session.token),
      getCurrentGoal(session.token),
    ]);
  } catch (error) {
    redirectIfConsentRequired(error, '/onboarding/placement');
    if (isAuthFailure(error)) redirect('/sign-in');
    throw error;
  }

  // `/learn` sends a learner without a goal back into onboarding.
  if (status.placementAvailable !== true || goal === null) redirect('/learn');

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <PlacementChoice goal={goal} />
    </OnboardingShell>
  );
}
