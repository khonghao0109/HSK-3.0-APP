import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadSessionAdminId } from '@/features/content/content-service';
import { ScheduleTable } from '@/features/schedules/schedule-table';
import {
  parseScheduleStatus,
  SCHEDULE_STATUSES,
  SCHEDULE_TEXT,
  scheduleStatusLabel,
} from '@/features/schedules/schedule-values';
import { loadSchedules } from '@/features/schedules/schedules-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-levels.css';
import '../admin-schedules.css';

export const metadata: Metadata = { title: 'Lịch xuất bản' };

/** M5.4 (Q461, không có mockup): danh sách lịch hẹn giờ xuất bản. */
export default async function SchedulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const status = parseScheduleStatus((await searchParams).status);
  let rows;
  let sessionAdminId;
  try {
    // shortcut: API trả tối đa 200 lịch (pending trước, rồi lịch đã kết thúc mới nhất trước), không phân trang; thêm phân trang khi lịch cũ nhiều.
    [rows, sessionAdminId] = await Promise.all([
      loadSchedules(status ? { status } : {}),
      loadSessionAdminId(),
    ]);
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
          <h1>{SCHEDULE_TEXT.heading}</h1>
          <p>{SCHEDULE_TEXT.intro}</p>
        </div>
      </header>
      <section
        className="adm-card adm-panel"
        aria-label={SCHEDULE_TEXT.heading}
      >
        <form
          className="adm-filters"
          method="get"
          action="/admin/schedules"
          role="search"
          aria-label={SCHEDULE_TEXT.filterForm}
        >
          <label className="sr-only" htmlFor="sched-status">
            {SCHEDULE_TEXT.filterLabel}
          </label>
          <select
            className="adm-input"
            id="sched-status"
            name="status"
            defaultValue={status ?? ''}
          >
            <option value="">{SCHEDULE_TEXT.filterAll}</option>
            {SCHEDULE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {scheduleStatusLabel(value)}
              </option>
            ))}
          </select>
          <button className="adm-btn adm-btn--primary" type="submit">
            {SCHEDULE_TEXT.filter}
          </button>
          <Link className="adm-btn adm-btn--ghost" href="/admin/schedules">
            {SCHEDULE_TEXT.clearFilter}
          </Link>
        </form>
        <ScheduleTable rows={rows} sessionAdminId={sessionAdminId} />
        <p className="adm-muted">{SCHEDULE_TEXT.listLimit}</p>
      </section>
    </div>
  );
}
