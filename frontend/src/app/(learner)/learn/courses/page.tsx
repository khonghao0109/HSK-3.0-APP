import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { Icon } from '@/components/ui/icon';
import { ErrorState } from '@/components/ui/state';
import { LearnerBackButton } from '@/features/learner-auth/learner-back-button';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { CourseList } from '@/features/learner-course/course-list';
import { loadCourses } from '@/features/learner-course/course-page-data';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';
import { BackendRequestError } from '@/lib/api/api-error';

import './courses.css';

export const metadata: Metadata = {
  title: 'Khoá học',
};

/** "Khoá học" (ADR-009 C3b-UI; mẫu web/courses.html, mobile/courses.html). */
export default async function LearnerCoursesPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) {
    redirect('/sign-in');
  }
  const load = await loadCourses(session.token);
  if (load.kind === 'auth') redirect('/sign-in');

  return (
    <>
      <LearnerWebTopbar />
      <header className="m02-head m02-bar m-only">
        <LearnerBackButton
          fallbackHref="/learn"
          ariaLabel="Quay lại Trang chủ"
        />
        <p className="m02-bar__title">Khoá học</p>
      </header>

      <main className="m02-sheet crs-page">
        <div className="w-pagehead crs-pagehead">
          <div>
            <h1 className="w-h1 crs-h1">
              <span className="w-only">Khoá học</span>
              <span className="m-only">Chọn khoá để học</span>
            </h1>
            <p className="w-lead crs-lead">
              <span className="w-only">
                Theo nhiều khoá cùng lúc, chọn một khoá để học tiếp.
              </span>
              <span className="m-only">
                Theo nhiều khoá, học tiếp một khoá.
              </span>
            </p>
          </div>
        </div>

        {load.kind === 'error' ? (
          // The link re-runs this server read (UI-UP 2b2, as exam/page.tsx).
          <ErrorState
            kind={
              load.error instanceof BackendRequestError &&
              load.error.status >= 500
                ? 'server'
                : 'load'
            }
            retryHref="/learn/courses"
          />
        ) : (
          <>
            {load.courses.length > 0 && (
              <p className="crs-note">
                <Icon name="info" />
                <span className="w-only">
                  <b>Đang học</b> là khoá mà Trang chủ và nút “Học tiếp” dùng.{' '}
                  <b>Đang theo</b> là khoá bạn đã thêm. Đổi khoá hoặc bỏ theo
                  dõi đều giữ nguyên tiến độ.
                </span>
                <span className="m-only">
                  <b>Đang học</b>: khoá Trang chủ dùng cho “Học tiếp”.{' '}
                  <b>Đang theo</b>: khoá bạn đã thêm. Đổi khoá hay bỏ theo dõi
                  đều giữ tiến độ.
                </span>
              </p>
            )}
            <CourseList
              courses={load.courses}
              continueHref={load.continueHref}
            />
          </>
        )}
      </main>
    </>
  );
}
