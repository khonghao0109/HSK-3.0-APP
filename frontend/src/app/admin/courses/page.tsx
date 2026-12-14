import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { ContentPagination } from '@/features/content/content-table';
import {
  coursePageHref,
  parseCourseQuery,
  serializeCourseQuery,
} from '@/features/courses/course-query';
import { loadCourses } from '@/features/courses/course-service';
import { CourseFilters, CourseTable } from '@/features/courses/course-table';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-content-list.css';
import '../admin-users.css';

export const metadata: Metadata = { title: 'Khoá học' };

/** Màn Khoá học (M5.4, ADR-009 C3b-2). Q461: không mockup, theo khuôn admin. */
export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseCourseQuery(await searchParams);
  let list;
  try {
    list = await loadCourses(serializeCourseQuery(query));
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Khoá học</h1>
          <p>
            Quản lý khoá theo chủ đề, giáo trình và chuyên ngành: đơn vị, bài
            trong đơn vị và công tắc bài khoá.
          </p>
        </div>
        <div className="adm-page-head__actions">
          <Link className="adm-btn adm-btn--primary" href="/admin/courses/new">
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Tạo khoá học
          </Link>
        </div>
      </header>
      <CourseFilters query={query} />
      <div className="adm-card adm-card--clip">
        <CourseTable courses={list.data} />
        <ContentPagination
          query={query}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
          label="Phân trang khoá học"
          pageHref={(page) => coursePageHref(query, page)}
        />
      </div>
    </div>
  );
}
