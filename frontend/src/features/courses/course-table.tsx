import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  adminDateTime,
  contentStatusLabel,
} from '@/features/admin-shell/admin-labels';

import type { CourseQuery } from './course-query';
import {
  COURSE_KINDS,
  COURSE_STATUSES,
  CURRICULUM_VERSIONS,
  courseKindLabel,
  curriculumLabel,
  type AdminCourse,
} from './course-values';

/**
 * Bộ lọc + bảng `/admin/courses` (M5.4, Q461: theo khuôn Truyện/Từ vựng —
 * GET form trên URL, bảng ≥900px và thẻ ở màn hẹp). Server component.
 */
export function CourseFilters({ query }: { query: CourseQuery }) {
  return (
    <form
      className="adm-filters"
      method="get"
      action="/admin/courses"
      role="search"
      aria-label="Lọc khoá học"
    >
      <input type="hidden" name="page" value="1" />
      <input type="hidden" name="limit" value={query.limit} />
      <label className="sr-only" htmlFor="course-kind">
        Loại khoá
      </label>
      <select
        className="adm-input"
        id="course-kind"
        name="kind"
        defaultValue={query.kind ?? ''}
      >
        <option value="">Tất cả loại khoá</option>
        {COURSE_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {courseKindLabel(kind)}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="course-status">
        Trạng thái
      </label>
      <select
        className="adm-input"
        id="course-status"
        name="status"
        defaultValue={query.status ?? ''}
      >
        <option value="">Tất cả trạng thái</option>
        {COURSE_STATUSES.map((status) => (
          <option key={status} value={status}>
            {contentStatusLabel(status)}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="course-curriculum">
        Chương trình
      </label>
      <select
        className="adm-input"
        id="course-curriculum"
        name="curriculumVersion"
        defaultValue={query.curriculumVersion ?? ''}
      >
        <option value="">Tất cả chương trình</option>
        {CURRICULUM_VERSIONS.map((version) => (
          <option key={version} value={version}>
            {curriculumLabel(version)}
          </option>
        ))}
      </select>
      <button className="adm-btn adm-btn--primary" type="submit">
        Lọc
      </button>
      <Link className="adm-btn adm-btn--ghost" href="/admin/courses">
        Xoá lọc
      </Link>
    </form>
  );
}

const keyText = (course: AdminCourse) =>
  course.keyTextVisible ? 'Hiện' : 'Ẩn';

export function CourseTable({ courses }: { courses: AdminCourse[] }) {
  if (courses.length === 0) {
    return (
      <div className="adm-empty" role="status">
        <AdminIcon name="search" />
        <p>Không có khoá học nào khớp bộ lọc.</p>
        <Link
          className="adm-btn adm-btn--outline adm-btn--sm"
          href="/admin/courses"
        >
          Xoá lọc
        </Link>
      </div>
    );
  }
  const edit = (course: AdminCourse) => (
    <Link
      className="adm-link"
      href={`/admin/courses/${course.id}`}
      aria-label={`Sửa khoá ${course.code}`}
    >
      Sửa
    </Link>
  );
  const status = (course: AdminCourse) => (
    <AdminBadge
      status={course.status}
      label={contentStatusLabel(course.status)}
    />
  );
  return (
    <>
      <div className="adm-table-wrap adm-table-wrap--swap">
        <table className="adm-table">
          <caption className="sr-only">
            Danh sách khoá học, trang hiện tại
          </caption>
          <thead>
            <tr>
              <th scope="col">Mã</th>
              <th scope="col">Tên khoá</th>
              <th scope="col">Loại</th>
              <th scope="col">Chương trình</th>
              <th scope="col">Bài khoá</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thứ tự</th>
              <th scope="col">Cập nhật gần nhất</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((course) => (
              <tr key={course.id}>
                <td className="adm-mono">{course.code}</td>
                <td>
                  <span className="adm-table__strong">{course.title}</span>
                </td>
                <td>{courseKindLabel(course.kind)}</td>
                <td>{curriculumLabel(course.curriculumVersion)}</td>
                <td>{keyText(course)}</td>
                <td>{status(course)}</td>
                <td>{course.orderIndex}</td>
                <td className="adm-content-date">
                  {adminDateTime(course.updatedAt)}
                </td>
                <td>{edit(course)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol
        className="adm-record-list adm-record-list--swap"
        aria-label="Danh sách khoá học cho màn hẹp"
      >
        {courses.map((course) => (
          <li key={course.id}>
            <div className="adm-record-list__head">
              <div>
                <strong>{course.title}</strong>
                <span className="adm-table__sub adm-mono">{course.code}</span>
              </div>
              {status(course)}
            </div>
            <dl className="adm-record-list__facts">
              <div>
                <dt>Loại</dt>
                <dd>{courseKindLabel(course.kind)}</dd>
              </div>
              <div>
                <dt>Chương trình</dt>
                <dd>{curriculumLabel(course.curriculumVersion)}</dd>
              </div>
              <div>
                <dt>Bài khoá</dt>
                <dd>{keyText(course)}</dd>
              </div>
              <div>
                <dt>Cập nhật gần nhất</dt>
                <dd>{adminDateTime(course.updatedAt)}</dd>
              </div>
            </dl>
            {edit(course)}
          </li>
        ))}
      </ol>
    </>
  );
}
