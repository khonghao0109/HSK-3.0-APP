import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { getCourses } from '@/features/learner-course/course-service';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import { hskRung } from '@/features/learner-placement/placement-result-model';
import { PlacementResultScreen } from '@/features/learner-placement/placement-result-screen';
import { getLatestPlacementResult } from '@/features/learner-placement/placement-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { getPublicLevels } from '@/features/onboarding/onboarding-service';
import { BackendRequestError, isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import '@/app/(learner)/learner-placement-result.css';

export const metadata: Metadata = {
  title: 'Kết quả xếp trình độ',
};

async function load(token: string) {
  const [result, courses] = await Promise.all([
    getLatestPlacementResult(token),
    getCourses(token),
  ]);
  const goal = result?.currentGoal ?? null;
  let goalRung = goal?.targetBand ?? null;
  // Goals written without a band: the level code says the rung.
  if (goal && goalRung === null) {
    const level = (await getPublicLevels(token)).find(
      (item) => item.id === goal.targetLevelId,
    );
    goalRung = level ? hskRung(level.code, null) : null;
  }
  // Q374: same rule as the backend, the current course is a textbook.
  const textbook = courses.some(
    (course) => course.isCurrent && course.kind === 'textbook',
  );
  return { result, goalRung, textbook };
}

/** M2.3b Pha B: the newest completed attempt (spec §4.4). */
export default async function PlacementResultPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load(session.token);
  } catch (error) {
    redirectIfConsentRequired(error, '/onboarding/placement/result');
    if (isAuthFailure(error)) redirect('/sign-in');
    // Flag off: placement does not exist for this learner.
    if (error instanceof BackendRequestError && error.status === 404) {
      redirect('/learn');
    }
    throw error;
  }
  if (data.result === null) redirect('/learn');

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <PlacementResultScreen
        initialResult={data.result}
        initialGoalRung={data.goalRung}
        textbook={data.textbook}
      />
    </OnboardingShell>
  );
}
