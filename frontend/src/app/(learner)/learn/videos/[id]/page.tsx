import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { Icon } from '@/components/ui/icon';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { getLearnerVideo } from '@/features/learner-videos/video-service';
import { VideoLoadError } from '@/features/learner-videos/video-states';
import { VideoPlayer } from '@/features/learner-videos/video-player';
import { BackendRequestError, isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import '../videos.css';

export const metadata: Metadata = { title: 'Video bài học' };

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="vidp">
      <header className="vidp-bar w-mbar">
        <Link
          className="icon-btn"
          href="/learn/videos"
          aria-label="Quay lại danh sách video"
        >
          <Icon name="chevron-left" />
        </Link>
        <p className="vidp-bar__title">Video bài học</p>
      </header>
      {children}
    </div>
  );
}

/**
 * M3.8b: the learner video player (web/video-player.html,
 * mobile/video-player.html). The page only shows a facade; the YouTube
 * script loads when the learner presses play (CSP frame-src for this route).
 */
export default async function LearnerVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const raw = (await params).id;
  if (!/^[1-9]\d{0,9}$/u.test(raw) || Number(raw) > 2_147_483_647) notFound();
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  let video;
  try {
    video = await getLearnerVideo(session.token, Number(raw));
  } catch (error: unknown) {
    redirectIfConsentRequired(error, `/learn/videos/${raw}`);
    if (isAuthFailure(error)) redirect('/sign-in');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    return (
      <Frame>
        <VideoLoadError />
      </Frame>
    );
  }
  return (
    <Frame>
      <VideoPlayer video={video} />
    </Frame>
  );
}
