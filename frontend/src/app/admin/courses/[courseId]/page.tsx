import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadAdminLevels } from '@/features/content/content-service';
import { parseRouteId } from '@/features/content/content-values';
import { CourseControls, CourseForm } from '@/features/courses/course-form';
import { loadCourse } from '@/features/courses/course-service';
import { CourseUnits } from '@/features/courses/course-units';
import { courseKindLabel } from '@/features/courses/course-values';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-ai.css';
import '../../admin-content-editor.css';
import '../../admin-content-list.css';
import '../../admin-courses.css';
import '../../admin-levels.css';

export const metadata: Metadata = { title: 'Sửa khoá học' };

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const courseId = parseRouteId((await params).courseId);
  if (courseId === null) notFound();

  let course;
  let levels;
  try {
    [course, levels] = await Promise.all([
      loadCourse(courseId),
      loadAdminLevels(),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    throw error;
  }
  const { units, ...info } = course;
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/courses">Khoá học</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{info.title}</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>{info.title}</h1>
          <p>
            <span className="adm-mono">{info.code}</span> ·{' '}
            {courseKindLabel(info.kind)}
          </p>
        </div>
      </header>
      <section
        className="adm-card adm-panel"
        aria-labelledby="course-status-title"
      >
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="course-status-title">
            Trạng thái và hiển thị
          </h2>
        </div>
        <CourseControls course={info} />
      </section>
      <section
        className="adm-card adm-panel"
        aria-labelledby="course-info-title"
      >
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="course-info-title">
            Thông tin chung
          </h2>
        </div>
        <CourseForm mode="edit" course={info} />
      </section>
      <CourseUnits
        course={info}
        units={units}
        levels={levels.map(({ id, code }) => ({ id, code }))}
      />
    </div>
  );
}
