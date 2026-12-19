'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';

import { ToastButton } from './learner-toast';
import { TOAST_COMING_SOON } from './learner-toast-messages';
import { Icon } from '@/components/ui/icon';

import { useNavIndicator } from './nav-indicator';
import { NavPending } from './nav-pending';
import type { ShellLearner } from './shell-learner';

function SoonButton({ icon, label }: { icon: string; label: string }) {
  return (
    <ToastButton message={TOAST_COMING_SOON}>
      <Icon name={icon} />
      {label} <span className="w-tag w-tag--soon">Sắp có</span>
    </ToastButton>
  );
}

/*
 * C3b-UI2: a page the URL alone does not place (a course lesson without a
 * Level lives at /learn/lessons/<id> like path lessons) names its sidebar
 * item by rendering <LearnerSidebarSection>; the layout's sidebar reads it.
 */
type SidebarSection = 'courses';
let sectionOverride: SidebarSection | null = null;
const sectionListeners = new Set<() => void>();

function setSectionOverride(value: SidebarSection | null) {
  sectionOverride = value;
  for (const listener of sectionListeners) listener();
}

function subscribeSection(listener: () => void) {
  sectionListeners.add(listener);
  return () => {
    sectionListeners.delete(listener);
  };
}

export function LearnerSidebarSection({
  section,
}: {
  section: SidebarSection;
}) {
  useEffect(() => {
    setSectionOverride(section);
    return () => setSectionOverride(null);
  }, [section]);
  return null;
}

type SidebarProps = { ai: boolean; learner: ShellLearner | null };

/**
 * Web sidebar of the `.w-app` frame from 1024px (Q81): a floating card since
 * Q545. Hidden below 1024px, where the tab bar stays. No sign-out here (Q82).
 * The learner block opens "Hồ sơ"; there is no avatar API, so it shows the
 * first letter of the name. `ai` and `learner` are the layout's server reads.
 *
 * M2.10d F5: it is rendered on every `/learn` page, the player screens
 * included (their `.w-focus` frame hides it with CSS). Deciding from the URL
 * could not tell a real player page from the not-found page of the same
 * `/learn/lessons/<id>/practice` URL — Next keeps the URL for a not-found
 * render — so the frame switch moved to `:has()` in learner-web.css.
 */
export function LearnerSidebar(props: SidebarProps) {
  return (
    <aside className="w-side w-only" aria-label="Thanh bên" data-stick="">
      <SidebarCard {...props} />
    </aside>
  );
}

function SidebarCard({ ai, learner }: SidebarProps) {
  const pathname = usePathname();
  const override = useSyncExternalStore(
    subscribeSection,
    () => sectionOverride,
    () => null,
  );

  const card = useNavIndicator<HTMLDivElement>(`${pathname} ${override}`);

  const onHome = pathname === '/learn';
  // Lesson screens belong to the path (mẫu web/lesson.html).
  const onPath =
    override === null &&
    (pathname === '/learn/path' || pathname.startsWith('/learn/lessons/'));
  const onDictionary =
    pathname === '/learn/dictionary' ||
    pathname.startsWith('/learn/dictionary/');
  // C3b-UI (PO 24/11): the course list and each course detail.
  const onCourses =
    override === 'courses' ||
    pathname === '/learn/courses' ||
    pathname.startsWith('/learn/courses/');
  const onProfile = pathname === '/learn/profile';
  // M3.3b (Q271): the review page and its session.
  const onReview =
    pathname === '/learn/review' || pathname.startsWith('/learn/review/');
  // M4.5 B1: the exam list and every screen below it keep "Thi thử HSK" active.
  const onExam =
    pathname === '/learn/exam' || pathname.startsWith('/learn/exam/');
  // M3.8b (Q473): the video list and each player keep "Video" active.
  const onVideos =
    pathname === '/learn/videos' || pathname.startsWith('/learn/videos/');
  const onAssistant =
    pathname === '/learn/assistant' || pathname.startsWith('/learn/assistant/');

  return (
    <div className="w-side__card" ref={card}>
      <Link className="w-brand" href="/learn">
        <span className="w-brand__mark" aria-hidden="true">
          汉
        </span>
        <span className="w-brand__name">Hán Lộ</span>
      </Link>
      <Link
        className="w-side__me"
        href="/learn/profile"
        aria-current={onProfile ? 'page' : undefined}
      >
        <span className="w-side__avatar" aria-hidden="true">
          {learner ? (
            Array.from(learner.name)[0]?.toLocaleUpperCase('vi')
          ) : (
            <Icon name="user" />
          )}
        </span>
        <span className="w-side__who">
          {learner ? (
            <>
              <span className="sr-only">Hồ sơ:</span> <b>{learner.name}</b>{' '}
              {learner.target && <small>Mục tiêu {learner.target}</small>}
            </>
          ) : (
            'Hồ sơ'
          )}
        </span>
        <NavPending />
      </Link>
      <nav className="w-nav" aria-label="Điều hướng chính">
        <Link href="/learn" aria-current={onHome ? 'page' : undefined}>
          <Icon name="home" />
          Trang chủ
          <NavPending />
        </Link>
        <Link href="/learn/path" aria-current={onPath ? 'page' : undefined}>
          <Icon name="book-open" />
          Lộ trình học
          <NavPending />
        </Link>
        <Link
          href="/learn/courses"
          aria-current={onCourses ? 'page' : undefined}
        >
          <Icon name="list" />
          Khoá học
          <NavPending />
        </Link>
        <Link
          href="/learn/dictionary"
          aria-current={onDictionary ? 'page' : undefined}
        >
          <Icon name="search" />
          Tra từ
          <NavPending />
        </Link>
        <Link href="/learn/review" aria-current={onReview ? 'page' : undefined}>
          <Icon name="layers" />
          Ôn tập
          <NavPending />
        </Link>
      </nav>
      <p className="w-side__group" id="w-side-more">
        Luyện thêm
      </p>
      <nav className="w-nav" aria-labelledby="w-side-more">
        <Link href="/learn/exam" aria-current={onExam ? 'page' : undefined}>
          <Icon name="trophy" />
          Thi thử HSK
          <NavPending />
        </Link>
        <Link href="/learn/videos" aria-current={onVideos ? 'page' : undefined}>
          <Icon name="video" />
          Video
          <NavPending />
        </Link>
        {/* Q530: opens Tra từ with a hint; that item is the current one there. */}
        <Link href="/learn/dictionary?from=phat-am">
          <Icon name="mic" />
          Phát âm
          <NavPending />
        </Link>
        <SoonButton icon="book-marked" label="Đọc hiểu" />
        {/* chat-spec §1.3: no entry at all unless the server says available. */}
        {ai && (
          <Link
            href="/learn/assistant"
            aria-current={onAssistant ? 'page' : undefined}
          >
            <Icon name="sparkles" />
            Trợ lý AI
            <NavPending />
          </Link>
        )}
      </nav>
      <div className="w-side__spacer" />
      <nav className="w-nav" aria-label="Khác">
        <Link href="/learn/profile#yeu-cau-ho-tro">
          <Icon name="help-circle" />
          Hỗ trợ
          <NavPending />
        </Link>
      </nav>
    </div>
  );
}
