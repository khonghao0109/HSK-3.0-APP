import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { PlacementTest } from '@/features/learner-placement/placement-test';

export const metadata: Metadata = {
  title: 'Bài kiểm tra xếp trình độ',
};

/**
 * M2.3b: the test itself. No placement check here: the first `POST` answers
 * (flag off → 404), and Pha B opens this page from Hồ sơ too (Q374).
 */
export default async function OnboardingPlacementTestPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }
  return <PlacementTest />;
}
