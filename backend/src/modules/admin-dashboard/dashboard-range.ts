import { BadRequestException } from '@nestjs/common';

/** Viet Nam has no daylight saving: a fixed offset is the zone. */
const OFFSET = '+07:00';
const DAY_MS = 86_400_000;
export const DASHBOARD_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const DASHBOARD_DEFAULT_DAYS = 30;
export const DASHBOARD_MAX_DAYS = 366;
/** Before the app; also keeps the previous period in years PostgreSQL has. */
const FIRST_DAY = '2000-01-01';

export type DashboardRange = {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
};

/** Start of a VN day as an instant. */
export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00${OFFSET}`);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function today(now: Date): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Both days included; the previous period has the same number of days. */
export function dashboardRange(
  query: { from?: string; to?: string },
  now: Date,
): DashboardRange {
  const lastDay = today(now);
  const to = query.to ?? lastDay;
  // `addDays` would throw on a day that does not exist: check first.
  if (!isDay(to) || (query.from !== undefined && !isDay(query.from))) {
    throw invalid('from and to must be real calendar days.');
  }
  if (to < FIRST_DAY) throw invalid(`The first day is ${FIRST_DAY}.`);
  const from = query.from ?? addDays(to, 1 - DASHBOARD_DEFAULT_DAYS);
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (
    days < 1 ||
    days > DASHBOARD_MAX_DAYS ||
    // A period still to come would be compared with a full previous one.
    to > lastDay ||
    from < FIRST_DAY
  ) {
    throw invalid(
      `Expected ${FIRST_DAY} <= from <= to, to not in the future and at most ${DASHBOARD_MAX_DAYS} days.`,
    );
  }
  return {
    from,
    to,
    previousFrom: addDays(from, -days),
    previousTo: addDays(from, -1),
  };
}

/** Rejects 2026-02-30, which `Date` would roll over or refuse. */
function isDay(day: string): boolean {
  const time = Date.parse(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day
  );
}

function invalid(message: string): BadRequestException {
  return new BadRequestException({ code: 'DASHBOARD_RANGE_INVALID', message });
}
