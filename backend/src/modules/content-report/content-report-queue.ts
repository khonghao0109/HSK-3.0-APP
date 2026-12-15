import {
  type ContentReportCategory,
  type ContentReportStatus,
  Prisma,
} from '@prisma/client';

import {
  HIGH_PRIORITY_CATEGORIES,
  type ReportTargetType,
} from './content-report.policy';

type Tx = Prisma.TransactionClient;

export type QueueFilter = {
  status?: ContentReportStatus;
  category?: ContentReportCategory;
  overdue?: boolean;
};

export type QueueRow = {
  kind: 'report' | 'appeal';
  reportId: number;
  targetType: ReportTargetType;
  targetId: number;
  targetLabel: string;
  category: ContentReportCategory;
  status: ContentReportStatus;
  reporterCount: number;
  createdAt: Date;
  dueAt: Date | null;
  overdue: boolean;
};

/** Times are `timestamp` holding UTC: pass them as such, whatever the session. */
const utc = (value: Date) =>
  Prisma.sql`${value.toISOString().slice(0, -1)}::timestamp`;

/** Same rule as `isOverdue` in content-report-sla.ts. */
const overdueSql = (now: Date) => Prisma.sql`(
  (i.status = 'new' AND i."firstResponseDueAt" <= ${utc(now)})
  OR (i.status IN ('new', 'in_progress') AND i."resolveDueAt" <= ${utc(now)})
)`;

/**
 * Q519: one row per (content, category), over the open reports, or over the
 * closed ones of one status when asked for. An appeal is always a row of its
 * own: each has its own reason to answer.
 */
function queueSql({ status, category, overdue }: QueueFilter, now: Date) {
  const closed = status === 'resolved' || status === 'rejected';
  const statuses = closed
    ? Prisma.sql`= ${status}::"ContentReportStatus"`
    : Prisma.sql`IN ('new', 'in_progress')`;
  const ofCategory = category
    ? Prisma.sql`AND r.category = ${category}::"ContentReportCategory"`
    : Prisma.empty;
  const having = [
    ...(status === 'new' ? [Prisma.sql`bool_or(i.status = 'new')`] : []),
    ...(status === 'in_progress'
      ? [Prisma.sql`NOT bool_or(i.status = 'new')`]
      : []),
    ...(overdue ? [Prisma.sql`bool_or(${overdueSql(now)})`] : []),
  ];
  return Prisma.sql`
    SELECT
      i.kind,
      max(i."reportId") AS "reportId",
      i."targetType"::text AS "targetType",
      i."targetId",
      (array_agg(i."targetLabel" ORDER BY i."reportId" DESC))[1] AS "targetLabel",
      i.category::text AS category,
      -- A report that joins a claimed group still waits for its first response.
      CASE WHEN bool_or(i.status = 'new') THEN 'new' ELSE min(i.status::text) END AS status,
      count(DISTINCT i."userId")::int AS "reporterCount",
      min(i."createdAt") AS "createdAt",
      min(CASE i.status
        WHEN 'new' THEN LEAST(i."firstResponseDueAt", i."resolveDueAt")
        WHEN 'in_progress' THEN i."resolveDueAt"
      END) AS "dueAt",
      bool_or(${overdueSql(now)}) AS overdue,
      max(i."closedAt") AS "closedAt"
    FROM (
      SELECT 'report' AS kind, 0 AS "appealOf", r.id AS "reportId", r."userId",
        r."targetType", r."targetId", r."targetLabel", r.category, r.status,
        r."createdAt", r."firstResponseDueAt", r."resolveDueAt", r."closedAt"
      FROM "ContentReport" r
      WHERE r.status ${statuses} ${ofCategory}
      UNION ALL
      SELECT 'appeal', r.id, r.id, r."userId",
        r."targetType", r."targetId", r."targetLabel", r.category, a.status,
        a."createdAt", a."firstResponseDueAt", a."resolveDueAt", a."closedAt"
      FROM "ContentReportAppeal" a
      JOIN "ContentReport" r ON r.id = a."reportId"
      WHERE a.status ${statuses} ${ofCategory}
    ) i
    GROUP BY i.kind, i."appealOf", i."targetType", i."targetId", i.category
    ${having.length > 0 ? Prisma.sql`HAVING ${Prisma.join(having, ' AND ')}` : Prisma.empty}`;
}

/** Open: late first, then high priority, then the nearest deadline. */
export function queuePage(
  tx: Tx,
  filter: QueueFilter,
  now: Date,
  page: { skip: number; take: number },
): Promise<QueueRow[]> {
  return tx.$queryRaw<QueueRow[]>`
    SELECT q.kind, q."reportId", q."targetType", q."targetId", q."targetLabel",
      q.category, q.status, q."reporterCount", q."createdAt", q."dueAt", q.overdue
    FROM (${queueSql(filter, now)}) q
    ORDER BY q."closedAt" DESC NULLS LAST, q.overdue DESC,
      (q.category IN (${Prisma.join([...HIGH_PRIORITY_CATEGORIES])})) DESC,
      q."dueAt", q."reportId", q.kind
    LIMIT ${page.take} OFFSET ${page.skip}`;
}

/** Number of queue rows; `{ overdue: true }` is the number on the dashboard. */
export async function queueTotal(
  tx: Tx,
  filter: QueueFilter,
  now: Date,
): Promise<number> {
  const [row] = await tx.$queryRaw<[{ count: number }]>`
    SELECT count(*)::int AS count FROM (${queueSql(filter, now)}) q`;
  return row.count;
}
