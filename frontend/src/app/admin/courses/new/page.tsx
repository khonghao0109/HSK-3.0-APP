import type { Metadata } from 'next';
import Link from 'next/link';

import { CourseForm } from '@/features/courses/course-form';

import '../../admin-content-editor.css';
import '../../admin-courses.css';

export const metadata: Metadata = { title: 'Tạo khoá học' };

export default function CourseCreatePage() {
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/courses">Khoá học</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Tạo khoá học</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Tạo khoá học</h1>
          <p>Khoá mới tạo ở trạng thái bản nháp; thêm đơn vị sau khi tạo.</p>
        </div>
      </header>
      <section
        className="adm-card adm-panel"
        aria-labelledby="course-info-title"
      >
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="course-info-title">
            Thông tin chung
          </h2>
        </div>
        <CourseForm mode="create" />
      </section>
    </div>
  );
}
