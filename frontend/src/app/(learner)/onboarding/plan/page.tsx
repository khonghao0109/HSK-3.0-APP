import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import {
  getCurrentGoal,
  getOnboardingStatus,
} from '@/features/onboarding/onboarding-service';
import {
  planPageSearchParamsSchema,
  type UserGoal,
} from '@/features/onboarding/onboarding-contract';
import { OnboardingPlanForm } from '@/features/onboarding/onboarding-plan-form';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

export const metadata: Metadata = {
  title: 'Kế hoạch học mỗi ngày',
};

export default async function OnboardingPlanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  const rawParams = await searchParams;
  const parsed = planPageSearchParamsSchema.safeParse(rawParams);
  if (!parsed.success) {
    redirect('/onboarding/goal');
  }

  const { purpose, band, course } = parsed.data;

  let authFailed = false;
  let currentGoal: UserGoal | null = null;
  let placementAvailable = false;

  try {
    // M2.3b: textbook plans never lead to placement (Q374). A failed status
    // read only drops the optional step; the goal read still reports auth and
    // consent failures.
    const [goal, status] = await Promise.all([
      getCurrentGoal(session.token),
      course ? null : getOnboardingStatus(session.token).catch(() => null),
    ]);
    currentGoal = goal;
    placementAvailable = status?.placementAvailable === true;
  } catch (error) {
    redirectIfConsentRequired(error, '/onboarding/plan');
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

  const hasValidGoal =
    currentGoal !== null &&
    (currentGoal.dailyMinutes === 10 ||
      currentGoal.dailyMinutes === 15 ||
      currentGoal.dailyMinutes === 30);

  const initialDailyMinutes: 10 | 15 | 30 =
    currentGoal !== null && hasValidGoal
      ? (currentGoal.dailyMinutes as 10 | 15 | 30)
      : 15;

  const initialReminderEnabled =
    currentGoal !== null && hasValidGoal ? currentGoal.reminderEnabled : true;

  const initialReminderTime =
    currentGoal !== null && hasValidGoal && currentGoal.reminderTime
      ? currentGoal.reminderTime
      : '19:00';

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <OnboardingPlanForm
        purpose={purpose}
        band={band}
        initialDailyMinutes={initialDailyMinutes}
        initialReminderEnabled={initialReminderEnabled}
        initialReminderTime={initialReminderTime}
        course={course}
        nextHref={placementAvailable ? '/onboarding/placement' : '/learn'}
      />
    </OnboardingShell>
  );
}
