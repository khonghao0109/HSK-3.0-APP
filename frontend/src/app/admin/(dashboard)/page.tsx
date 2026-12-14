import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import {
  dashboardSearch,
  loadDashboard,
} from '@/features/admin-dashboard/dashboard-service';
import {
  DashboardHeader,
  DashboardView,
} from '@/features/admin-dashboard/dashboard-view';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-dashboard.css';

export const metadata: Metadata = { title: 'Tổng quan' };

const RANGE_ERROR =
  'Khoảng thời gian không hợp lệ. Ngày bắt đầu phải trước ngày kết thúc, không ở tương lai và cả khoảng dài tối đa 366 ngày.';

/** M5.5 (Q495): trang Tổng quan `/admin`. */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = dashboardSearch(await searchParams);
  let data;
  try {
    data = await loadDashboard(search);
  } catch (error) {
    if (error instanceof BackendRequestError) {
      if (error.status === 401) redirectToSessionLogin();
      if (error.status === 403) redirect('/forbidden');
      if (error.status === 400) {
        return (
          <div className="adm-page-stack">
            <DashboardHeader range={null} />
            <p className="adm-form-error" role="alert">
              {RANGE_ERROR}
            </p>
          </div>
        );
      }
    }
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <DashboardHeader range={{ from: data.range.from, to: data.range.to }} />
      <DashboardView data={data} />
    </div>
  );
}
