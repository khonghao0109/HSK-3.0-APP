import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { loadReportQueue } from '@/features/admin-content-reports/admin-reports-service';
import {
  ADMIN_REPORTS_COPY,
  ADMIN_STATUS_LABEL,
  parseReportsQuery,
  REPORTS_PAGE_LIMIT,
  serializeReportsQuery,
} from '@/features/admin-content-reports/admin-reports-values';
import { ReportQueue } from '@/features/admin-content-reports/report-queue';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { ContentPagination } from '@/features/content/content-table';
import {
  REPORT_CATEGORIES,
  REPORT_CATEGORY_LABEL,
  REPORT_STATUSES,
} from '@/features/content-report/report-values';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-content-reports.css';

export const metadata: Metadata = { title: 'Báo lỗi nội dung' };

/** M5.6, M5.7 (Q519): queue of learner reports and appeals. */
export default async function ContentReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseReportsQuery(await searchParams);
  let list;
  try {
    list = await loadReportQueue(query);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // The backend's per-request 403 is authoritative over a stale layout check.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>{ADMIN_REPORTS_COPY.heading}</h1>
          <p>{ADMIN_REPORTS_COPY.intro}</p>
        </div>
      </header>
      <form
        className="adm-filters"
        method="get"
        action="/admin/content-reports"
        role="search"
        aria-label="Lọc báo lỗi nội dung"
      >
        <label className="sr-only" htmlFor="crp-status">
          Trạng thái
        </label>
        <select
          className="adm-input"
          id="crp-status"
          name="status"
          defaultValue={query.status ?? ''}
        >
          <option value="">Trạng thái: {ADMIN_REPORTS_COPY.openOnly}</option>
          {REPORT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {ADMIN_STATUS_LABEL[value]}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="crp-category">
          Loại lỗi
        </label>
        <select
          className="adm-input"
          id="crp-category"
          name="category"
          defaultValue={query.category ?? ''}
        >
          <option value="">Loại lỗi: Tất cả</option>
          {REPORT_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {REPORT_CATEGORY_LABEL[value]}
            </option>
          ))}
        </select>
        <label className="crp-check">
          <input
            type="checkbox"
            name="overdue"
            value="true"
            defaultChecked={query.overdue}
          />
          {ADMIN_REPORTS_COPY.overdue}
        </label>
        <button className="adm-btn adm-btn--primary" type="submit">
          Lọc
        </button>
        <Link className="adm-btn adm-btn--ghost" href="/admin/content-reports">
          Xoá lọc
        </Link>
      </form>
      <div className="adm-card adm-card--clip">
        <ReportQueue rows={list.data} />
        <ContentPagination
          query={{ page: query.page, limit: REPORTS_PAGE_LIMIT }}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
          label="Phân trang báo lỗi nội dung"
          pageHref={(page) =>
            `/admin/content-reports?${serializeReportsQuery({ ...query, page })}`
          }
        />
      </div>
    </div>
  );
}
