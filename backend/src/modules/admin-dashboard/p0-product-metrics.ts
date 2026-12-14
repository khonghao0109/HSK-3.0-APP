import { Prisma } from '@prisma/client';

/**
 * SQL of the P0 product metrics (M2.8, Q75–Q77), shared by `npm run
 * analytics:p0` and the admin dashboard (M5.5). Definitions:
 * docs/analytics/P0_PRODUCT_METRICS.md.
 */
export type MetricsRange = { from: Date; to: Date; asOf: Date };

export type P0ProductMetrics = {
  signups: number;
  onboarded: number;
  activationEligible: number;
  activated: number;
  activationRate: number | null;
  lessonsStarted: number;
  lessonsCompleted: number;
  lessonCompletionRate: number | null;
  completingLearners: number;
};

// Columns are `timestamp` holding UTC wall time. Converting an ISO instant
// with AT TIME ZONE 'UTC' compares correctly whatever the session TimeZone is.
export function utc(date: Date): Prisma.Sql {
  return Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
}

export function rate(numerator: number, denominator: number): number | null {
  return denominator === 0
    ? null
    : Math.round((numerator / denominator) * 10_000) / 10_000;
}

type CohortRow = {
  signups: number;
  onboarded: number;
  activationEligible: number;
  activated: number;
};

type LessonRow = {
  lessonsStarted: number;
  lessonsCompleted: number;
  startedAndCompleted: number;
  completingLearners: number;
};

/** Runs in the caller's read-only transaction. */
export async function p0ProductMetricsInTx(
  tx: Prisma.TransactionClient,
  range: MetricsRange,
): Promise<P0ProductMetrics> {
  const from = utc(range.from);
  const to = utc(range.to);
  const asOf = utc(range.asOf);

  // Q77: onboarded = has ever created a LearningPlan (any status; plans are
  // cancelled, never deleted) before asOf, so the count only grows.
  const [cohort] = await tx.$queryRaw<CohortRow[]>`
      WITH cohort AS (
        SELECT u.id, u."createdAt"
        FROM "User" u
        WHERE u.role = 'user' AND u."createdAt" >= ${from} AND u."createdAt" < ${to}
      )
      SELECT
        (SELECT count(*) FROM cohort)::int AS "signups",
        count(*) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM "LearningPlan" p
            WHERE p."userId" = c.id AND p."createdAt" < ${asOf}
          )
        )::int AS "onboarded",
        count(*) FILTER (WHERE c."createdAt" + interval '7 days' <= ${asOf})::int AS "activationEligible",
        count(*) FILTER (
          WHERE c."createdAt" + interval '7 days' <= ${asOf}
            AND EXISTS (
              SELECT 1 FROM "LearningEvent" e
              WHERE e."userId" = c.id AND e.type = 'lesson_completed'
                AND e."occurredAt" >= c."createdAt"
                AND e."occurredAt" < c."createdAt" + interval '7 days'
            )
        )::int AS "activated"
      FROM cohort c
    `;

  const [lessons] = await tx.$queryRaw<LessonRow[]>`
      WITH learner_events AS (
        SELECT e."userId", e."lessonId", e.type, e."occurredAt"
        FROM "LearningEvent" e
        JOIN "User" u ON u.id = e."userId" AND u.role = 'user'
        WHERE e."lessonId" IS NOT NULL
          AND e.type IN ('lesson_started', 'lesson_completed')
      ),
      started AS (
        SELECT DISTINCT "userId", "lessonId" FROM learner_events
        WHERE type = 'lesson_started' AND "occurredAt" >= ${from} AND "occurredAt" < ${to}
      ),
      completed AS (
        SELECT DISTINCT "userId", "lessonId" FROM learner_events
        WHERE type = 'lesson_completed' AND "occurredAt" >= ${from} AND "occurredAt" < ${to}
      )
      SELECT
        (SELECT count(*) FROM started)::int AS "lessonsStarted",
        (SELECT count(*) FROM completed)::int AS "lessonsCompleted",
        (
          SELECT count(*) FROM started s
          WHERE EXISTS (
            SELECT 1 FROM learner_events e
            WHERE e."userId" = s."userId" AND e."lessonId" = s."lessonId"
              AND e.type = 'lesson_completed' AND e."occurredAt" < ${asOf}
          )
        )::int AS "startedAndCompleted",
        (SELECT count(DISTINCT "userId") FROM completed)::int AS "completingLearners"
    `;

  return {
    signups: cohort.signups,
    onboarded: cohort.onboarded,
    activationEligible: cohort.activationEligible,
    activated: cohort.activated,
    activationRate: rate(cohort.activated, cohort.activationEligible),
    lessonsStarted: lessons.lessonsStarted,
    lessonsCompleted: lessons.lessonsCompleted,
    lessonCompletionRate: rate(
      lessons.startedAndCompleted,
      lessons.lessonsStarted,
    ),
    completingLearners: lessons.completingLearners,
  };
}
