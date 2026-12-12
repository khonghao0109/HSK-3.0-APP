import { Prisma } from '@prisma/client';

import { DEFAULT_USER_PROFILE } from '../user/validation/user-profile.validator';

/** Q463: a reminder later than this after its time is skipped for that day. */
export const STUDY_REMINDER_WINDOW_MINUTES = 60;

/**
 * M7.3 (Q485): no reminder email while the app said, this recently, that it
 * schedules reminders on a device. The last reminder the app schedules must be
 * later than that stamp plus these days, or a day passes with neither: its
 * REMINDER_DAYS (mobile/src/reminders/reminder-plan.ts) is 9.
 */
export const APP_REMINDER_DAYS = 8;

/** Learning-day events of Q13, same list as the Home streak. */
const LEARNING_EVENT_TYPES = [
  'lesson_completed',
  'topic_completed',
  'exercise_submitted',
] as const;

export type DueStudyReminder = {
  userId: number;
  email: string;
  /** The learner's local day the reminder belongs to, `YYYY-MM-DD`. */
  localDate: string;
  /** Reminder time, `HH:mm`. */
  reminderTime: string;
  learningPurpose: string | null;
  targetBand: number | null;
};

type Reader = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * M2.B7 (Q462, Q463): learners due for a study reminder at `now`, channel-free
 * so M7.3 (push) reuses it with its own `channel`. A learner is due when:
 * - the active goal has the reminder on with a time;
 * - the account is `active`, not deleted, its email verified;
 * - local time (UserProfile.timezone, a zone PostgreSQL does not know falls
 *   back to Asia/Ho_Chi_Minh) is at or after the reminder time of a day and
 *   less than 60 minutes after it (the day before counts near midnight);
 * - no learning event (Q13) on that local day up to `now`;
 * - no reminder of `channel` for that local day yet;
 * - email only (Q485): the app has not said it reminds within APP_REMINDER_DAYS.
 * Keyset by `userId` (`afterUserId`) so a run can page without repeats.
 */
export async function findDueReminders(
  db: Reader,
  now: Date,
  options: { channel: 'email'; afterUserId?: number; limit: number },
): Promise<DueStudyReminder[]> {
  const nowUtc = now.toISOString();
  const window = `${STUDY_REMINDER_WINDOW_MINUTES} minutes`;
  const appWindow = `${APP_REMINDER_DAYS} days`;
  return db.$queryRaw<DueStudyReminder[]>`
    WITH zones AS MATERIALIZED (SELECT name FROM pg_timezone_names),
    goals AS (
      SELECT DISTINCT ON (g."userId")
        g."userId", g."reminderTime", g."learningPurpose"::text AS "learningPurpose",
        g."targetBand", u.email,
        COALESCE(z.name, ${DEFAULT_USER_PROFILE.timezone}::text) AS tz
      FROM "UserGoal" g
      JOIN "User" u ON u.id = g."userId"
      LEFT JOIN "UserProfile" p ON p."userId" = u.id
      LEFT JOIN zones z ON z.name = p.timezone
      WHERE g."isActive" AND g."reminderEnabled" AND g."reminderTime" IS NOT NULL
        AND u.status = 'active' AND u."deletedAt" IS NULL AND u."emailVerifiedAt" IS NOT NULL
        AND g."userId" > ${options.afterUserId ?? 0}
        AND NOT (
          ${options.channel}::text = 'email'
          AND p."reminderDeviceSeenAt" IS NOT NULL
          AND p."reminderDeviceSeenAt" > (${nowUtc}::timestamptz AT TIME ZONE 'UTC') - ${appWindow}::interval
        )
      ORDER BY g."userId", g."updatedAt" DESC, g.id DESC
    ),
    due AS (
      SELECT goals.*, d.day AS "localDate"
      FROM goals
      CROSS JOIN LATERAL (
        SELECT (${nowUtc}::timestamptz AT TIME ZONE goals.tz) AS local_now
      ) l
      CROSS JOIN LATERAL (
        VALUES (l.local_now::date), (l.local_now::date - 1)
      ) d(day)
      WHERE l.local_now >= d.day + goals."reminderTime"
        AND l.local_now < d.day + goals."reminderTime" + ${window}::interval
    )
    SELECT due."userId", due.email, due."localDate"::text AS "localDate",
      to_char(due."reminderTime", 'HH24:MI') AS "reminderTime",
      due."learningPurpose", due."targetBand"
    FROM due
    WHERE NOT EXISTS (
        SELECT 1 FROM "StudyReminderDispatch" s
        WHERE s."userId" = due."userId" AND s."localDate" = due."localDate"
          AND s.channel = ${options.channel}::"StudyReminderChannel"
      )
      AND NOT EXISTS (
        SELECT 1 FROM "LearningEvent" e
        WHERE e."userId" = due."userId"
          AND e.type::text IN (${Prisma.join(LEARNING_EVENT_TYPES)})
          AND e."occurredAt" <= (${nowUtc}::timestamptz AT TIME ZONE 'UTC')
          AND ((e."occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE due.tz)::date = due."localDate"
      )
    ORDER BY due."userId"
    LIMIT ${options.limit}
  `;
}
