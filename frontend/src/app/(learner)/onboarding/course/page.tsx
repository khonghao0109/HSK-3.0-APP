import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { CourseSummary } from '@/features/learner-course/course-model';
import { getCourses } from '@/features/learner-course/course-service';
import { serverLandingTheme } from '@/features/learner-landing/server-landing-theme';
import { OnboardingCourseForm } from '@/features/onboarding/onboarding-course-form';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

export const metadata: Metadata = {
  title: 'Chọn khoá học',
};

/** Onboarding step 1/5 (Q362; mẫu web/mobile onboarding-course.html). */
export default async function OnboardingCoursePage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  let courses: CourseSummary[];
  try {
    courses = await getCourses(session.token);
  } catch (error) {
    redirectIfConsentRequired(error, '/onboarding/course');
    if (isAuthFailure(error)) redirect('/sign-in');
    throw error;
  }

  return (
    <OnboardingShell theme={await serverLandingTheme()}>
      <OnboardingCourseForm courses={courses} />
    </OnboardingShell>
  );
}
