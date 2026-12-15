const DAY_MS = 86_400_000;

/** Start of a day in Viet Nam as an instant. No daylight saving: +07:00 is the zone. */
export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The day in Viet Nam at `now`, as `YYYY-MM-DD`. */
export function today(now: Date): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}
