import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import {
  type AdminBadgeTone,
  adminDateTime,
} from '@/features/admin-shell/admin-labels';
import {
  REPORT_CATEGORY_LABEL,
  type ReportStatus,
} from '@/features/content-report/report-values';

import {
  ADMIN_REPORTS_COPY as COPY,
  ADMIN_STATUS_LABEL,
  type AdminReportRow,
  deadlineLabel,
  TARGET_LABEL,
} from './admin-reports-values';

const TONE: Record<ReportStatus, AdminBadgeTone> = {
  new: 'draft',
  in_progress: 'draft',
  resolved: 'ok',
  rejected: 'muted',
};

export function ReportStatusBadge({
  status,
  overdue,
}: {
  status: ReportStatus;
  overdue: boolean;
}) {
  return (
    <span className="crp-badges">
      <AdminBadge tone={TONE[status]} label={ADMIN_STATUS_LABEL[status]} />
      {overdue ? <AdminBadge tone="danger" label={COPY.overdue} /> : null}
    </span>
  );
}

function Title({ row }: { row: AdminReportRow }) {
  return (
    <>
      <Link
        className="adm-link crp-title"
        href={`/admin/content-reports/${row.reportId}`}
      >
        {row.targetLabel}
      </Link>
      <span className="adm-muted crp-kind">
        {TARGET_LABEL[row.targetType]}
        {row.kind === 'appeal' ? ' · Khiếu nại' : ''}
      </span>
    </>
  );
}

const key = (row: AdminReportRow) => `${row.kind}-${row.reportId}`;

/** A table from 901px, cards below it (admin.css --swap). */
export function ReportQueue({ rows }: { rows: AdminReportRow[] }) {
  if (rows.length === 0) return <p className="adm-empty">{COPY.empty}</p>;
  return (
    <>
      <div className="adm-table-wrap adm-table-wrap--swap">
        <table className="adm-table">
          <caption className="sr-only">{COPY.heading}</caption>
          <thead>
            <tr>
              <th scope="col">Nội dung</th>
              <th scope="col">Loại lỗi</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Số người báo</th>
              <th scope="col">Gửi lúc</th>
              <th scope="col">Hạn</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={key(row)}>
                <td>
                  <Title row={row} />
                </td>
                <td>
                  {REPORT_CATEGORY_LABEL[row.category]}
                  {row.priority === 'high' ? (
                    <span className="adm-muted crp-kind">Ưu tiên cao</span>
                  ) : null}
                </td>
                <td>
                  <ReportStatusBadge
                    status={row.status}
                    overdue={row.overdue}
                  />
                </td>
                <td>{row.reporterCount}</td>
                <td className="crp-nowrap">{adminDateTime(row.createdAt)}</td>
                <td className="crp-nowrap">{deadlineLabel(row.dueAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol className="adm-record-list adm-record-list--swap">
        {rows.map((row) => (
          <li key={key(row)}>
            <div className="adm-record-list__head">
              <div className="crp-cardtitle">
                <Title row={row} />
              </div>
              <ReportStatusBadge status={row.status} overdue={row.overdue} />
            </div>
            <dl className="adm-record-list__facts">
              <div>
                <dt>Loại lỗi</dt>
                <dd>
                  {REPORT_CATEGORY_LABEL[row.category]}
                  {row.priority === 'high' ? ' · Ưu tiên cao' : ''}
                </dd>
              </div>
              <div>
                <dt>Số người báo</dt>
                <dd>{row.reporterCount}</dd>
              </div>
              <div>
                <dt>Gửi lúc</dt>
                <dd>{adminDateTime(row.createdAt)}</dd>
              </div>
              <div>
                <dt>Hạn</dt>
                <dd>{deadlineLabel(row.dueAt)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ol>
    </>
  );
}
