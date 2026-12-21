import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/state';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { levelLabel } from '@/features/learner-home/level-label';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';
import { getLearnerVideos } from '@/features/learner-videos/video-service';
import { VideoLoadError } from '@/features/learner-videos/video-states';
import {
  thumbChars,
  thumbTone,
  videoDuration,
  videosHref,
  type LearnerVideo,
} from '@/features/learner-videos/video-values';
import { getPublicLevels } from '@/features/onboarding/onboarding-service';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import './videos.css';

export const metadata: Metadata = { title: 'Video học tiếng Trung' };

type Search = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

function VideoCard({ video }: { video: LearnerVideo }) {
  const duration = videoDuration(video.subtitleDurationMs);
  const level = levelLabel(video.level.code);
  const label = [
    video.title,
    level,
    duration ? `thời lượng ${duration}` : null,
    video.channel,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <li>
      {/* A full page load, not a client navigation: the player page needs its
          own CSP (frame-src youtube-nocookie), which a soft navigation from
          this list would not bring. */}
      <a
        className="vid-card"
        href={`/learn/videos/${video.id}`}
        aria-label={label}
      >
        <span className={`vid-thumb vid-thumb--v${thumbTone(video.id)}`}>
          <span className="vid-thumb__char" aria-hidden="true" lang="zh-Hans">
            {thumbChars(video)}
          </span>
          <span className="vid-thumb__play" aria-hidden="true">
            <Icon name="play" size={24} />
          </span>
          {duration ? (
            <span className="vid-thumb__time tabular">{duration}</span>
          ) : null}
        </span>
        <span className="vid-card__title">{video.title}</span>
        <span className="vid-card__meta">
          <span className="badge badge--success">{level}</span>
          {video.channel ? <span>{video.channel}</span> : null}
        </span>
      </a>
    </li>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LearnerWebTopbar />
      <header className="vid-mbar w-mbar m-only">
        <Link
          className="icon-btn"
          href="/learn"
          aria-label="Quay lại Trang chủ"
        >
          <Icon name="chevron-left" />
        </Link>
        <h1 className="vid-mbar__title">Video học tiếng Trung</h1>
      </header>
      <main className="vid-page">
        <header className="w-pagehead w-only">
          <div>
            <h1 className="w-h1">Video học tiếng Trung</h1>
            <p className="w-lead">
              Chọn video theo cấp HSK, xem kèm phụ đề Hán · Pinyin · Việt.
            </p>
          </div>
        </header>
        {children}
      </main>
    </>
  );
}

/**
 * M3.8b: the learner video list (web/videos.html, mobile/videos.html). Level
 * chips cover every public level (Q473); "Tìm video" and view counts are
 * left out (Q473, Q424); the thumbnail is a hanzi tile, never i.ytimg.com.
 */
export default async function LearnerVideosPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  const search = await searchParams;
  // Whole numbers from 1 only: anything else (2.5, 1e3, abc) is page 1.
  const rawPage = first(search.page) ?? '';
  const pageNumber = /^[1-9]\d{0,5}$/u.test(rawPage) ? Number(rawPage) : 1;
  const retryHref = videosHref(first(search.level), pageNumber);

  let levels;
  let list;
  try {
    levels = await getPublicLevels(session.token);
    const level = levels.find((entry) => entry.code === first(search.level));
    list = await getLearnerVideos(session.token, {
      levelId: level?.id ?? null,
      page: pageNumber,
    });
  } catch (error: unknown) {
    redirectIfConsentRequired(error, retryHref);
    if (isAuthFailure(error)) redirect('/sign-in');
    return (
      <Shell>
        <VideoLoadError />
      </Shell>
    );
  }
  const current =
    levels.find((entry) => entry.code === first(search.level))?.code ?? null;
  const { total, totalPages } = list.meta;
  if (totalPages > 0 && pageNumber > totalPages)
    redirect(videosHref(current, totalPages));

  return (
    <Shell>
      <section className="vid-list w-card" aria-labelledby="video-list-title">
        <h2 className="w-h3 w-only" id="video-list-title">
          Danh sách video
        </h2>
        <div className="vid-toolbar">
          <div
            className="vid-chips"
            role="group"
            aria-label="Lọc video theo cấp HSK"
          >
            <Link
              className="vid-chip"
              href={videosHref(null)}
              aria-current={current === null ? 'true' : undefined}
            >
              Tất cả
            </Link>
            {levels.map((level) => (
              <Link
                key={level.code}
                className="vid-chip"
                href={videosHref(level.code)}
                aria-current={current === level.code ? 'true' : undefined}
              >
                {levelLabel(level.code)}
              </Link>
            ))}
          </div>
          <p className="vid-count">
            <b>{total}</b> video
            <span className="vid-count__note">
              {' '}
              · có phụ đề Hán · Pinyin · Việt
            </span>
          </p>
        </div>
        {list.data.length === 0 ? (
          <EmptyState
            icon="video"
            title="Chưa có video ở cấp này"
            text="Chọn cấp HSK khác hoặc quay lại sau khi Hán Lộ bổ sung video mới."
          >
            {current !== null ? (
              <Link className="btn btn--primary" href={videosHref(null)}>
                Xem tất cả video
              </Link>
            ) : null}
          </EmptyState>
        ) : (
          <ul className="vid-grid">
            {list.data.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </ul>
        )}
        {totalPages > 1 ? (
          <nav className="pager vid-pager" aria-label="Phân trang video">
            {pageNumber > 1 ? (
              <Link
                className="btn btn--outline"
                href={videosHref(current, pageNumber - 1)}
              >
                <Icon name="chevron-left" />
                Trang trước
              </Link>
            ) : null}
            <span className="tabular">
              {pageNumber}/{totalPages}
            </span>
            {pageNumber < totalPages ? (
              <Link
                className="btn btn--outline"
                href={videosHref(current, pageNumber + 1)}
              >
                Trang sau
                <Icon name="chevron-right" />
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </Shell>
  );
}
