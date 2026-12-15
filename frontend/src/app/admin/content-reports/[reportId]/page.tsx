import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { loadReport } from '@/features/admin-content-reports/admin-reports-service';
import { ReportDetail } from '@/features/admin-content-reports/report-detail';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadSessionAdminId } from '@/features/content/content-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-content-reports.css';
import '../../admin-users.css';

export const metadata: Metadata = { title: 'Xử lý báo lỗi nội dung' };

export default async function ContentReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = await params;
  if (!/^[1-9]\d{0,9}$/u.test(reportId) || Number(reportId) > 2_147_483_647)
    notFound();
  let detail;
  let sessionAdminId;
  try {
    [detail, sessionAdminId] = await Promise.all([
      loadReport(reportId),
      loadSessionAdminId(),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Xử lý báo lỗi nội dung</h1>
          <p>
            <Link className="adm-link" href="/admin/content-reports">
              Về danh sách báo lỗi
            </Link>
          </p>
        </div>
      </header>
      <ReportDetail
        reportId={Number(reportId)}
        detail={detail}
        sessionAdminId={sessionAdminId}
      />
    </div>
  );
}
