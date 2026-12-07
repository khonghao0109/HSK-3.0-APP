import {
  addLocalDays,
  localDateOf,
  localMidnight,
} from '../learning/review/review-calendar';

/**
 * chat-spec §4: the quota day is the learner's local calendar date (profile
 * timezone) and the allowance comes back at the next local midnight.
 */
export function aiQuotaDay(
  now: Date,
  timezone: string,
): { day: string; resetsAt: Date } {
  const day = localDateOf(now, timezone);
  return { day, resetsAt: localMidnight(addLocalDays(day, 1), timezone) };
}

/**
 * chat-spec §5, ADR-010 §5: the provider's daily quota is per project and
 * comes back at midnight Pacific time, whatever the season.
 */
export function providerQuotaDay(now: Date): { day: string; resetsAt: Date } {
  return aiQuotaDay(now, 'America/Los_Angeles');
}
