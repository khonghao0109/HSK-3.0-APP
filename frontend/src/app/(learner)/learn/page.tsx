import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { loadHomeCourse } from '@/features/learner-course/course-page-data';
import {
  HomeCourseCard,
  HomeFollowingCard,
  HomeNextCard,
  HomeProgressStat,
  homeAsideHasContent,
} from '@/features/learner-course/home-course-card';
import {
  dailyGoalPercent,
  levelLabel,
  percentClass,
  wholePercent,
  type LearningHome,
} from '@/features/learner-home/learning-home-contract';
import { homeDateLabel } from '@/features/learner-home/home-date';
import { getLearningHome } from '@/features/learner-home/learning-home-service';
import { ToastButton } from '@/features/learner-shell/learner-toast';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';
import {
  TOAST_APP_ONLY,
  TOAST_COMING_SOON,
  TOAST_NOTIFICATIONS,
} from '@/features/learner-shell/learner-toast-messages';
import { getCurrentGoal } from '@/features/onboarding/onboarding-service';
import { routeForOnboarding } from '@/features/onboarding/route-for-onboarding';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';
import { Icon } from '@/components/ui/icon';

import './courses/courses.css';

export const metadata: Metadata = {
  title: 'Trang chủ',
};

/**
 * "Khám phá" shortcuts (Q1). A tile whose page has shipped is a link (Q530 adds
 * "Phát âm", "Hỗ trợ" and "Hội thoại"); "Đọc hiểu" and "Tài liệu" still toast (Q16).
 */
const EXPLORE: ReadonlyArray<{
  label: string;
  icon: string;
  href?: string;
  /** Q530, Q560: the assistant, open or locked. */
  aiHref?: string;
  /** Q457: only in the app, so its toast says so. */
  appOnly?: true;
}> = [
  { label: 'Thi thử', icon: 'trophy', href: '/learn/exam' },
  { label: 'Video', icon: 'video', href: '/learn/videos' },
  { label: 'Phát âm', icon: 'mic', href: '/learn/dictionary?from=phat-am' },
  { label: 'Đọc hiểu', icon: 'book-open' },
  { label: 'Tài liệu', icon: 'file-text' },
  { label: 'Trợ lý AI', icon: 'sparkles', href: '/learn/assistant' },
  {
    label: 'Hội thoại',
    icon: 'message-circle',
    aiHref: '/learn/assistant',
  },
  { label: 'Nhận diện chữ', icon: 'file-stack', appOnly: true },
  {
    label: 'Hỗ trợ',
    icon: 'help-circle',
    href: '/learn/profile#yeu-cau-ho-tro',
  },
];

export default async function LearnerHomePage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }

  let home: LearningHome | null = null;
  let redirectTarget: string | null = null;
  let authFailed = false;

  try {
    home = await getLearningHome(session.token);
    if (home.nextStep !== 'ready') {
      const goal =
        home.nextStep === 'generate_plan'
          ? await getCurrentGoal(session.token)
          : null;
      redirectTarget = routeForOnboarding(home, goal);
    }
  } catch (error) {
    redirectIfConsentRequired(error, '/learn');
    if (!isAuthFailure(error)) throw error;
    authFailed = true;
  }

  if (authFailed || !home) {
    redirect('/sign-in');
  }

  if (redirectTarget) {
    redirect(redirectTarget);
  }

  // C3b-UI: /learning/home is unchanged; the course block reads A.7c itself.
  const courses = await loadHomeCourse(session.token);
  if (courses === 'auth') redirect('/sign-in');
  // Q560: the AI tiles always open the assistant; it is locked without access.
  const explore = EXPLORE.map((item) => ({
    ...item,
    href: item.href ?? item.aiHref,
  }));

  const { dailyGoal, continueLesson } = home;
  const nextId =
    courses && home.currentCourse?.code === courses.course.code
      ? (home.currentCourse.nextLesson?.lessonId ?? null)
      : null;
  const goalPercent = dailyGoalPercent(dailyGoal);
  const lessonPercent = wholePercent(continueLesson?.completionPercent ?? 0);

  return (
    <>
      <LearnerWebTopbar streakDays={home.streakDays} />
      {/* A named section, not a header: from 1024px the web top bar is the
          banner, and two would repeat the landmark (axe). */}
      <section className="home-hero" aria-labelledby="home-hero-title">
        <div className="home-hero__top">
          <Link className="home-hero__logo" href="/learn">
            Hán Lộ
          </Link>
          <ToastButton
            className="icon-btn home-hero__bell"
            aria-label="Thông báo"
            message={TOAST_NOTIFICATIONS}
          >
            <Icon name="bell" />
          </ToastButton>
        </div>
        <div className="home-hero__greet">
          <Link
            className="home-hero__avatar"
            href="/learn/profile"
            aria-label="Hồ sơ"
          >
            <Icon name="user" />
          </Link>
          <div>
            <h1 id="home-hero-title">Hôm nay</h1>
            <p>{homeDateLabel(new Date())}</p>
          </div>
        </div>
      </section>

      <main className="home-body mo-stagger">
        <div className="home-stats">
          <section className="home-stat" aria-labelledby="home-goal-title">
            <h2 id="home-goal-title">Mục tiêu hôm nay</h2>
            <p className="sr-only">
              {dailyGoal
                ? `${dailyGoal.minutesToday} trên ${dailyGoal.targetMinutes} phút`
                : 'Chưa có mục tiêu'}
            </p>
            {/* From 1024px the value row of the three stat cards (PO 21/12);
                the ring keeps these numbers inside below 1024px. */}
            <p className="home-stat__value w-only" aria-hidden="true">
              {dailyGoal ? (
                <>
                  {dailyGoal.minutesToday}
                  <small>/{dailyGoal.targetMinutes} phút</small>
                </>
              ) : (
                '—'
              )}
            </p>
            <div
              className={`home-gauge ${percentClass(goalPercent)}`}
              aria-hidden="true"
            >
              <span>
                {dailyGoal ? (
                  <b>
                    {dailyGoal.minutesToday}
                    <small>/{dailyGoal.targetMinutes}</small>
                  </b>
                ) : (
                  <b>—</b>
                )}
                <em>phút</em>
              </span>
            </div>
          </section>
          <section className="home-stat" aria-labelledby="home-streak-title">
            <h2 id="home-streak-title">Chuỗi ngày học</h2>
            <p className="sr-only">{`${home.streakDays} ngày`}</p>
            <div className="home-streak" aria-hidden="true">
              <Icon name="flame" className="streak-icon home-streak__icon" />
              <div>
                <b>{home.streakDays}</b>
                <span>ngày</span>
              </div>
            </div>
          </section>
          {courses && <HomeProgressStat course={courses.course} />}
        </div>

        {/* Q554: from 1024px the course card and, beside it, its next lesson
            and the other followed course. */}
        {courses && (
          <div className="home-pair">
            <HomeCourseCard course={courses.course} nextLessonId={nextId} />
            {/* Nothing beside it (the only course is done): the card takes the row. */}
            {homeAsideHasContent(courses.course, nextId, courses.following) && (
              <div className="home-aside w-only">
                <HomeNextCard course={courses.course} nextLessonId={nextId} />
                <HomeFollowingCard courses={courses.following} />
              </div>
            )}
          </div>
        )}

        {/* C3b-UI2: one "Học tiếp" entry. The course block replaces this card;
            it stays only when the course could not be read. */}
        {!courses && continueLesson && (
          <>
            <h2 className="home-section">Tiếp tục học</h2>
            <Link
              className="home-lesson"
              href={`/learn/lessons/${continueLesson.lessonId}`}
            >
              <span className="home-lesson__art" aria-hidden="true">
                <Icon name="book-open" />
              </span>
              <span className="grow">
                <span className="home-lesson__title">
                  {continueLesson.title}
                </span>
                <span className="home-lesson__meta">
                  {`${levelLabel(continueLesson.levelCode)} • Bài ${continueLesson.position}`}
                </span>
                <span className="home-lesson__bar">
                  <span className="progress" aria-hidden="true">
                    <span className={percentClass(lessonPercent)} />
                  </span>
                  {lessonPercent}%
                </span>
              </span>
              {/* Web card button (Q83): label by state, hidden below 1024px. */}{' '}
              <span className="home-lesson__cta w-only">
                {lessonPercent === 0 ? 'Bắt đầu' : 'Tiếp tục học'}
                <Icon name="arrow-right" />
              </span>
              <Icon name="chevron-right" />
            </Link>
          </>
        )}

        <h2 className="home-section" id="explore-title">
          Khám phá
        </h2>
        <ul className="home-explore" aria-labelledby="explore-title">
          {explore.map((item) => (
            <li key={item.label}>
              {item.href === undefined ? (
                <ToastButton
                  message={item.appOnly ? TOAST_APP_ONLY : TOAST_COMING_SOON}
                >
                  <span className="home-explore__icon" aria-hidden="true">
                    <Icon name={item.icon} />
                  </span>
                  {item.label}
                </ToastButton>
              ) : (
                <Link href={item.href}>
                  <span
                    className="home-explore__icon home-explore__icon--live"
                    aria-hidden="true"
                  >
                    <Icon name={item.icon} />
                  </span>
                  {item.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
