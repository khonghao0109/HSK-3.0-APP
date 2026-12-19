import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import {
  getCurrentGoal,
  getGoalLevels,
} from '@/features/onboarding/onboarding-service';
import type {
  LevelItem,
  UserGoal,
} from '@/features/onboarding/onboarding-contract';
import {
  parseGoalPageSearchParams,
  type LearningPurpose,
} from '@/features/onboarding/onboarding-values';
import { OnboardingGoalForm } from '@/features/onboarding/onboarding-goal-form';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

export const metadata: Metadata = {
  title: 'Mục tiêu học tập',
};

export default async function OnboardingGoalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  const rawParams = await searchParams;
  const parsedParams = parseGoalPageSearchParams(rawParams);

  let authFailed = false;
  let levels: LevelItem[] = [];
  let currentGoal: UserGoal | null = null;

  try {
    const [fetchedLevels, fetchedGoal] = await Promise.all([
      getGoalLevels(session.token),
      getCurrentGoal(session.token),
    ]);
    levels = fetchedLevels;
    currentGoal = fetchedGoal;
  } catch (error) {
    redirectIfConsentRequired(error, '/onboarding/goal');
    if (
      error instanceof BackendRequestError &&
      (error.status === 401 || error.status === 403)
    ) {
      authFailed = true;
    } else {
      throw error;
    }
  }

  if (authFailed) {
    redirect('/sign-in');
  }

  const purpose: LearningPurpose =
    parsedParams.purpose ?? currentGoal?.learningPurpose ?? 'communication';

  const band: number = parsedParams.band ?? currentGoal?.targetBand ?? 3;

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <OnboardingGoalForm
        initialPurpose={purpose}
        initialBand={band}
        levels={levels}
        notice={parsedParams.notice}
      />
    </OnboardingShell>
  );
}
