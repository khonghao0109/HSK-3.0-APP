import type {
  ContentReportCategory,
  ContentReportStatus,
} from '@prisma/client';

import { addDays, dayStart, today } from '../../common/utils/vietnam-day';

import { isHighPriority } from './content-report.policy';

export type Deadlines = { firstResponseDueAt: Date; resolveDueAt: Date };

/**
 * Q519: Monday to Friday in Viet Nam, public holidays not considered. The day
 * of sending does not count; the deadline is the end of the Nth working day
 * after it, returned as the first instant that is late.
 */
export function businessDeadline(from: Date, workingDays: number): Date {
  let day = today(from);
  for (let left = workingDays; left > 0; ) {
    day = addDays(day, 1);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return dayStart(addDays(day, 1));
}

export function reportDeadlines(
  category: ContentReportCategory,
  sentAt: Date,
): Deadlines {
  return isHighPriority(category)
    ? deadlines(sentAt, 1, 3)
    : deadlines(sentAt, 2, 10);
}

export function appealDeadlines(sentAt: Date): Deadlines {
  return deadlines(sentAt, 2, 5);
}

function deadlines(
  sentAt: Date,
  firstResponse: number,
  resolve: number,
): Deadlines {
  return {
    firstResponseDueAt: businessDeadline(sentAt, firstResponse),
    resolveDueAt: businessDeadline(sentAt, resolve),
  };
}

/** Same rule as `OVERDUE_SQL` in content-report-queue.ts. */
export function isOverdue(
  item: Deadlines & { status: ContentReportStatus },
  now: Date,
): boolean {
  return (
    (item.status === 'new' && now >= item.firstResponseDueAt) ||
    ((item.status === 'new' || item.status === 'in_progress') &&
      now >= item.resolveDueAt)
  );
}
