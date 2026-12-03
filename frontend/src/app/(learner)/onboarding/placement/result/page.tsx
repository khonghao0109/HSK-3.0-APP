import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export const metadata: Metadata = {
  title: 'Đã làm xong bài xếp trình độ',
};

// shortcut: Pha A placeholder with no result data; M2.3b Pha B replaces it
// with the real result screen (confidence label, radar, apply, "Làm lại").
export default async function OnboardingPlacementResultPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }
  return (
    <main className="app ob obc">
      <h1 className="ob__title">Bạn đã làm xong bài xếp trình độ</h1>
      <p className="ob__sub">
        Màn kết quả chi tiết đang được hoàn thiện. Mục tiêu và lộ trình của bạn
        chưa thay đổi.
      </p>
      <div className="ob__footer">
        <Link className="btn btn--primary btn--block" href="/learn">
          Tiếp tục
        </Link>
      </div>
    </main>
  );
}
