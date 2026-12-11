import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { MistakesView } from '@/features/learner-mistakes/mistakes-view';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

import '@/features/learner-mistakes/learner-mistakes.css';

export const metadata: Metadata = {
  title: 'Sổ lỗi',
};

/** Sổ lỗi (M3.6 Pha 2a): the island reads `/api/learner/mistakes…`. */
export default async function MistakesPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  return (
    <>
      <LearnerWebTopbar />
      <MistakesView />
    </>
  );
}
