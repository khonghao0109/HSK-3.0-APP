import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { adminDateTime } from '@/features/admin-shell/admin-labels';
import { actorLabel } from '@/features/content/content-values';

import { ScheduleCancelButton } from './schedule-controls';
import {
  SCHEDULE_TEXT,
  scheduleEntityHref,
  scheduleFailureReason,
  scheduleStatusLabel,
  scheduleStatusTone,
  scheduleTypeLabel,
  type ScheduleRow,
} from './schedule-values';

/** Bảng /admin/schedules (M5.4, Q461 — không có mockup). */
export function ScheduleTable({
  rows,
  sessionAdminId,
}: {
  rows: ScheduleRow[];
  sessionAdminId: number;
}) {
  if (rows.length === 0) {
    return <p className="adm-empty">{SCHEDULE_TEXT.listEmpty}</p>;
  }
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <caption className="sr-only">{SCHEDULE_TEXT.listCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{SCHEDULE_TEXT.columnType}</th>
            <th scope="col">{SCHEDULE_TEXT.columnEntity}</th>
            <th scope="col">{SCHEDULE_TEXT.columnPublishAt}</th>
            <th scope="col">{SCHEDULE_TEXT.columnStatus}</th>
            <th scope="col">{SCHEDULE_TEXT.columnRequester}</th>
            <th scope="col">{SCHEDULE_TEXT.columnError}</th>
            <th scope="col">{SCHEDULE_TEXT.columnActions}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const type = scheduleTypeLabel(row.entityType);
            return (
              <tr key={row.id}>
                <td>{type}</td>
                <td>
                  <Link
                    className="adm-link adm-mono"
                    href={scheduleEntityHref(row.entityType, row.entityId)}
                    aria-label={`${type} #${row.entityId}`}
                  >
                    #{row.entityId}
                  </Link>
                </td>
                <td className="adm-sched-nowrap">
                  {adminDateTime(row.publishAt)}
                </td>
                <td>
                  <AdminBadge
                    tone={scheduleStatusTone(row.status)}
                    label={scheduleStatusLabel(row.status)}
                  />
                </td>
                <td>{actorLabel(row.requestedById, sessionAdminId)}</td>
                <td>
                  {row.status === 'failed'
                    ? scheduleFailureReason(row.lastError)
                    : '—'}
                </td>
                <td>
                  {row.status === 'pending' ? (
                    <ScheduleCancelButton
                      scheduleId={row.id}
                      label={SCHEDULE_TEXT.cancelShort}
                      accessibleName={`${SCHEDULE_TEXT.cancel} ${type} #${row.entityId}`}
                    />
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
