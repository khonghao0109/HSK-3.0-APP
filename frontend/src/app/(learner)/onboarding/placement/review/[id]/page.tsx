import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { parseAttemptId } from '@/features/learner-exam/exam-ids';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import { PlacementReviewList } from '@/features/learner-placement/placement-review-list';
import type { PlacementReview } from '@/features/learner-placement/placement-result-model';
import { getPlacementReview } from '@/features/learner-placement/placement-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError, isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import '@/app/(learner)/learner-placement-result.css';

export const metadata: Metadata = {
  title: 'Xem lại bài xếp trình độ',
};

/** M2.3b Pha B (Q378): review of one completed attempt of this learner. */
export default async function PlacementReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }
  const id = parseAttemptId((await params).id);
  if (id === null) notFound();

  let review: PlacementReview;
  try {
    review = await getPlacementReview(session.token, id);
  } catch (error) {
    redirectIfConsentRequired(
      error,
      `/onboarding/placement/review/${String(id)}`,
    );
    if (isAuthFailure(error)) redirect('/sign-in');
    if (error instanceof BackendRequestError) {
      if (error.status === 404) notFound();
      // `PLACEMENT_NOT_COMPLETED`: no key is ever shown before the end.
      if (error.status === 409) redirect('/learn');
    }
    throw error;
  }

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <PlacementReviewList review={review} />
    </OnboardingShell>
  );
}
