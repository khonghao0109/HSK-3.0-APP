import { Prisma, Skill } from '@prisma/client';

import { MEDIA_INGESTION_STUCK_PROCESSING_SQL } from '../cms/media-ingestion/media-ingestion.policy';
import { queueTotal } from '../content-report/content-report-queue';

import {
  ACTIVITY_ACTIONS,
  DashboardContentDto,
  DashboardOperationsDto,
  SCORE_BUCKETS,
} from './dto/admin-dashboard-response.dto';
import { rate, utc } from './p0-product-metrics';

/**
 * M5.5 (Q495) read-only SQL over existing tables. Every definition and the
 * query that cross-checks it against the base tables is in
 * docs/database/P0_SCHEMA_MIGRATION_RUNBOOK.md §56: change both together.
 */
type Tx = Prisma.TransactionClient;
export type Period = { from: Date; to: Date };

const within = (column: Prisma.Sql, { from, to }: Period) =>
  Prisma.sql`${column} >= ${utc(from)} AND ${column} < ${utc(to)}`;

/** Learners only; an invalidated attempt is no result. */
const learnerResults = (period: Period) => Prisma.sql`
  FROM "Result" r
  JOIN "User" u ON u.id = r."userId" AND u.role = 'user'
  LEFT JOIN "ExamAttempt" a ON a.id = r."attemptId"
  WHERE r."maxScore" > 0
    AND a.status IS DISTINCT FROM 'invalidated'
    AND ${within(Prisma.sql`r."createdAt"`, period)}`;

export async function activeLearners(tx: Tx, period: Period): Promise<number> {
  const [row] = await tx.$queryRaw<[{ count: number }]>`
    SELECT count(DISTINCT x."userId")::int AS count
    FROM (
      SELECT "userId" FROM "LearningEvent" WHERE ${within(Prisma.sql`"occurredAt"`, period)}
      UNION ALL
      SELECT "userId" FROM "ExamAttempt" WHERE ${within(Prisma.sql`"startedAt"`, period)}
      UNION ALL
      SELECT "userId" FROM "Result" WHERE ${within(Prisma.sql`"createdAt"`, period)}
      UNION ALL
      SELECT c."userId" FROM "ReviewEvent" e JOIN "ReviewCard" c ON c.id = e."cardId"
      WHERE ${within(Prisma.sql`e."reviewedAt"`, period)}
    ) x
    JOIN "User" u ON u.id = x."userId" AND u.role = 'user'
  `;
  return row.count;
}

export async function examScores(tx: Tx, period: Period) {
  const [row] = await tx.$queryRaw<
    [{ submissions: number; average: number | null; buckets: number[] }]
  >`
    WITH scores AS (
      SELECT 100.0 * r.score / r."maxScore" AS percent ${learnerResults(period)}
    )
    SELECT
      count(*)::int AS submissions,
      round(avg(percent), 1)::float8 AS average,
      ARRAY[
        count(*) FILTER (WHERE percent >= 90),
        count(*) FILTER (WHERE percent >= 80 AND percent < 90),
        count(*) FILTER (WHERE percent >= 70 AND percent < 80),
        count(*) FILTER (WHERE percent >= 60 AND percent < 70),
        count(*) FILTER (WHERE percent < 60)
      ]::int[] AS buckets
    FROM scores
  `;
  return {
    exams: { submissions: row.submissions, averageScore: row.average },
    distribution: SCORE_BUCKETS.map((bucket, index) => ({
      bucket,
      count: row.buckets[index],
    })),
  };
}

/** Right answers by skill, from the graded sections of `Result.detailJson`. */
export async function skillRates(tx: Tx, period: Period) {
  const rows = await tx.$queryRaw<
    Array<{ skill: Skill; questions: number; correct: number }>
  >`
    SELECT
      s->>'skill' AS skill,
      sum((s->>'questionCount')::int)::int AS questions,
      sum((s->>'correctCount')::int)::int AS correct
    FROM (
      SELECT r."detailJson" AS detail ${learnerResults(period)}
        AND jsonb_typeof(r."detailJson"->'sections') = 'array'
    ) graded, jsonb_array_elements(graded.detail->'sections') s
    GROUP BY 1
    HAVING sum((s->>'questionCount')::int) > 0
  `;
  const order = Object.values(Skill);
  return rows
    .sort((a, b) => order.indexOf(a.skill) - order.indexOf(b.skill))
    .map((row) => ({
      ...row,
      correctRate: rate(row.correct, row.questions) ?? 0,
    }));
}

/** Content as it is now; failed imports and schedules are in the period. */
export async function contentQuality(
  tx: Tx,
  period: Period,
): Promise<DashboardContentDto> {
  const words = await tx.$queryRaw<DashboardContentDto['words']>`
    SELECT l.code AS "levelCode", count(*)::int AS total,
      count(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM "WordMeaning" m
        WHERE m."wordId" = w.id AND btrim(coalesce(m."meaningVi", '')) <> ''
      ))::int AS "missingVi"
    FROM "Level" l
    JOIN "WordLevel" wl ON wl."levelId" = l.id
    JOIN "Word" w ON w.id = wl."wordId" AND w.status = 'published' AND w."deletedAt" IS NULL
    WHERE l."deletedAt" IS NULL
    GROUP BY l.id
    ORDER BY l."orderIndex"
  `;
  const [counts] = await tx.$queryRaw<
    [
      {
        lessonDraft: number;
        lessonPublished: number;
        exerciseDraft: number;
        exercisePublished: number;
        noAudio: number;
        failedImports: number;
        failedSchedules: number;
      },
    ]
  >`
    SELECT
      (SELECT count(*) FROM "Lesson" WHERE status = 'draft' AND "deletedAt" IS NULL)::int AS "lessonDraft",
      (SELECT count(*) FROM "Lesson" WHERE status = 'published' AND "deletedAt" IS NULL)::int AS "lessonPublished",
      (SELECT count(*) FROM "LessonExercise" WHERE status = 'draft' AND "deletedAt" IS NULL)::int AS "exerciseDraft",
      (SELECT count(*) FROM "LessonExercise" WHERE status = 'published' AND "deletedAt" IS NULL)::int AS "exercisePublished",
      (
        SELECT count(*) FROM "Question" q
        WHERE q.skill = 'listening' AND q.status <> 'archived' AND q."deletedAt" IS NULL
          AND q."audioId" IS NULL
          -- Q459/Q387: the group or the whole listening section may carry the mp3.
          AND NOT EXISTS (
            SELECT 1 FROM "TestQuestion" tq
            JOIN "TestQuestionPlacement" p ON p."testQuestionId" = tq.id
            JOIN "TestSection" ts ON ts.id = p."sectionId"
            LEFT JOIN "QuestionGroup" g ON g.id = p."groupId"
            WHERE tq."questionId" = q.id
              AND (g."audioId" IS NOT NULL OR ts."audioId" IS NOT NULL)
          )
      )::int AS "noAudio",
      (SELECT count(*) FROM "ImportJob" WHERE status = 'failed' AND ${within(Prisma.sql`"createdAt"`, period)})::int AS "failedImports",
      (SELECT count(*) FROM "ScheduledPublish" WHERE status = 'failed' AND ${within(Prisma.sql`"updatedAt"`, period)})::int AS "failedSchedules"
  `;
  return {
    words,
    lessons: { draft: counts.lessonDraft, published: counts.lessonPublished },
    exercises: {
      draft: counts.exerciseDraft,
      published: counts.exercisePublished,
    },
    listeningQuestionsWithoutAudio: counts.noAudio,
    failedImports: counts.failedImports,
    failedSchedules: counts.failedSchedules,
  };
}

/** Stuck media is "now"; pg-boss keeps finished jobs 7 days, reminder rows 35. */
export async function operations(
  tx: Tx,
  period: Period,
  days: { from: string; to: string },
  now: Date,
): Promise<DashboardOperationsDto> {
  const [media] = await tx.$queryRaw<[{ stuck: number; cleanup: number }]>`
    SELECT
      count(*) FILTER (WHERE ${MEDIA_INGESTION_STUCK_PROCESSING_SQL})::int AS stuck,
      count(*) FILTER (WHERE status = 'cleanup_required')::int AS cleanup
    FROM "MediaIngestion"
  `;
  const failedJobs = await tx.$queryRaw<DashboardOperationsDto['failedJobs']>`
    SELECT name, count(*)::int AS count
    FROM pgboss.job
    WHERE state = 'failed'
      AND completed_on >= ${period.from.toISOString()}::timestamptz
      AND completed_on < ${period.to.toISOString()}::timestamptz
    GROUP BY name ORDER BY count(*) DESC, name
  `;
  const reminderEmails = await tx.$queryRaw<
    DashboardOperationsDto['reminderEmails']
  >`
    SELECT "localDate"::text AS date, count(*)::int AS count
    FROM "StudyReminderDispatch"
    WHERE channel = 'email' AND "sentAt" IS NOT NULL
      AND "localDate" BETWEEN ${days.from}::date AND ${days.to}::date
    GROUP BY "localDate" ORDER BY "localDate"
  `;
  const [optOuts] = await tx.$queryRaw<[{ count: number }]>`
    SELECT count(*)::int AS count FROM "StudyReminderDispatch"
    WHERE ${within(Prisma.sql`"optedOutAt"`, period)}
  `;
  return {
    stuckMedia: media.stuck,
    mediaCleanupRequired: media.cleanup,
    failedJobs,
    reminderEmails,
    reminderOptOuts: optOuts.count,
    overdueContentReports: await queueTotal(tx, { overdue: true }, now),
  };
}

export type ActivityRow = {
  occurredAt: Date;
  name: string | null;
  action: (typeof ACTIVITY_ACTIONS)[number];
  levelCode: string | null;
  content: string | null;
  score: number | null;
  maxScore: number | null;
};

/** The learner's raw name leaves this module only through `maskLearnerName`. */
export function recentActivity(
  tx: Tx,
  period: Period,
  limit: number,
): Promise<ActivityRow[]> {
  return tx.$queryRaw<ActivityRow[]>`
    SELECT x."occurredAt", x.action, x."levelCode", x.content, x.score, x."maxScore",
      coalesce(NULLIF(btrim(p."displayName"), ''), u.name) AS name
    FROM (
      (SELECT e."userId", e."occurredAt", 'lesson_completed' AS action, l.code AS "levelCode",
          le.title AS content, g.score, CASE WHEN g.score IS NULL THEN NULL ELSE 100 END AS "maxScore"
        FROM "LearningEvent" e
        JOIN "User" eu ON eu.id = e."userId" AND eu.role = 'user'
        JOIN "Lesson" le ON le.id = e."lessonId"
        LEFT JOIN "Level" l ON l.id = le."levelId"
        LEFT JOIN "Progress" g ON g."userId" = e."userId" AND g."lessonId" = e."lessonId"
        WHERE e.type = 'lesson_completed' AND ${within(Prisma.sql`e."occurredAt"`, period)}
        ORDER BY e."occurredAt" DESC LIMIT ${limit})
      UNION ALL
      (SELECT r."userId", r."createdAt", 'exam_submitted', l.code, t.title, r.score, r."maxScore"
        FROM (SELECT r.* ${learnerResults(period)}) r
        JOIN "Test" t ON t.id = r."testId"
        JOIN "Level" l ON l.id = t."levelId"
        ORDER BY r."createdAt" DESC LIMIT ${limit})
      UNION ALL
      -- Only the last sign-in of each account is kept ("User"."lastLoginAt").
      (SELECT id, "lastLoginAt", 'login', NULL, NULL, NULL, NULL
        FROM "User"
        WHERE role = 'user' AND ${within(Prisma.sql`"lastLoginAt"`, period)}
        ORDER BY "lastLoginAt" DESC LIMIT ${limit})
    ) x
    JOIN "User" u ON u.id = x."userId"
    LEFT JOIN "UserProfile" p ON p."userId" = u.id
    ORDER BY x."occurredAt" DESC, x."userId"
    LIMIT ${limit}
  `;
}
