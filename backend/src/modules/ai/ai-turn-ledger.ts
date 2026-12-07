import { Prisma } from '@prisma/client';

import { providerQuotaDay } from './ai-quota-day';

/**
 * M7.4c3 (docs/ai/chat-spec.md §4): the SQL of the turn ledger and of the
 * fixed-window counters of the chat. Each function takes the client it runs
 * on, so the gateway can put several of them in one transaction.
 */
type Db = Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw'>;

export type AiCounter = { key: string; expireAt: Date };

/**
 * Counters on `RateLimitCounter`. The key carries its window and the row
 * expires when the window ends, so a count never decreases inside its window.
 * Throttler keys are SHA-256 hex strings; these readable keys cannot collide.
 */
export function aiCounterKeys(
  now: Date,
  userId: number,
): { userMinute: AiCounter; projectMinute: AiCounter; projectDay: AiCounter } {
  const minute = Math.floor(now.getTime() / 60_000);
  const minuteEnd = new Date((minute + 1) * 60_000);
  // The provider counts its daily quota per Pacific day (ADR-010 §5).
  const provider = providerQuotaDay(now);
  return {
    userMinute: {
      key: `ai:user:${String(userId)}:minute:${String(minute)}`,
      expireAt: minuteEnd,
    },
    projectMinute: {
      key: `ai:project:minute:${String(minute)}`,
      expireAt: minuteEnd,
    },
    projectDay: {
      key: `ai:project:day:${provider.day}`,
      expireAt: provider.resetsAt,
    },
  };
}

/**
 * Adds one to `counter` unless it is at `cap`. One statement, so racing
 * requests can never pass the cap. A missing cap refuses: it never means
 * "unlimited" (ADR-010 §5).
 */
export async function takeCounter(
  db: Db,
  counter: AiCounter,
  cap: number | undefined,
): Promise<boolean> {
  if (cap === undefined || !Number.isInteger(cap) || cap < 1) return false;
  const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
    INSERT INTO "RateLimitCounter" AS counter ("key", "points", "expireAt")
    VALUES (${counter.key}, 1, ${counter.expireAt}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET "points" = counter."points" + 1
      WHERE counter."points" < ${cap}::integer
    RETURNING "points"
  `);
  return rows.length === 1;
}

/** Retries rag-api reports after the call (chat-spec §4): added, never taken back. */
export async function addProviderAttempts(
  db: Db,
  counters: readonly AiCounter[],
  extra: number,
): Promise<void> {
  if (!Number.isInteger(extra) || extra < 1) return;
  // One row per statement, in the order given (minute, then day): the order
  // in which the reservation locks them, so the two cannot deadlock.
  for (const counter of counters)
    await db.$executeRaw(Prisma.sql`
      UPDATE "RateLimitCounter" SET "points" = "points" + ${extra}::integer
      WHERE "key" = ${counter.key}
    `);
}

/**
 * Hands back turns that are still `reserved` and gives each one's `day` its
 * unit back. The status condition makes it exactly-once: whoever comes second
 * finds nothing to refund.
 */
async function refundWhere(db: Db, where: Prisma.Sql): Promise<number> {
  const [row] = await db.$queryRaw<[{ turns: number }]>(Prisma.sql`
    WITH refunded AS (
      UPDATE "AiTurn" SET "status" = 'refunded', "updatedAt" = CURRENT_TIMESTAMP
      WHERE "status" = 'reserved' AND ${where}
      RETURNING "userId", "day"
    ), per_day AS (
      SELECT "userId", "day", count(*)::integer AS turns
      FROM refunded GROUP BY "userId", "day"
    ), usage AS (
      UPDATE "AiUsageDay" AS usage
      SET "used" = GREATEST(usage."used" - per_day.turns, 0)
      FROM per_day
      WHERE usage."userId" = per_day."userId" AND usage."day" = per_day."day"
      RETURNING 1
    )
    SELECT count(*)::integer AS turns FROM refunded
  `);
  return row.turns;
}

/** `false` when the turn was not `reserved` any more. */
export async function refundTurn(db: Db, turnId: number): Promise<boolean> {
  return (await refundWhere(db, Prisma.sql`"id" = ${turnId}`)) === 1;
}

/** chat-spec §4: a turn left `reserved` this long died with its process. */
export const AI_STALE_TURN_MS = 120_000;

/**
 * Settles the stale reservations of one learner, or of every learner when no
 * `userId` is given (the daily purge job: a learner who never comes back). A
 * turn for which rag-api was called (`ragCalledAt`) or whose answer had
 * started (`messageId`) is charged: the provider may have the request (§4).
 * The others are handed back.
 */
export async function refundStaleTurns(
  db: Db,
  userId?: number,
): Promise<number> {
  const owner =
    userId === undefined ? Prisma.empty : Prisma.sql`"userId" = ${userId} AND`;
  const stale = Prisma.sql`${owner} "reservedAt" < CURRENT_TIMESTAMP
      - ${AI_STALE_TURN_MS}::integer * INTERVAL '1 millisecond'`;
  await db.$executeRaw(Prisma.sql`
    UPDATE "AiTurn" SET "status" = 'answered', "updatedAt" = CURRENT_TIMESTAMP
    WHERE "status" = 'reserved'
      AND ("messageId" IS NOT NULL OR "ragCalledAt" IS NOT NULL) AND ${stale}
  `);
  return refundWhere(db, Prisma.sql`${stale} AND "ragCalledAt" IS NULL`);
}

/**
 * Serializes the reservations of one learner (the rolling 24-hour guard counts
 * rows) and re-checks the account and the grant inside the transaction. The
 * `User` row is locked first, like the admin grant does: the turn's foreign
 * keys need it anyway, and taking it second could deadlock with a revoke.
 */
export async function lockAccess(db: Db, userId: number): Promise<boolean> {
  const users = await db.$queryRaw<unknown[]>(Prisma.sql`
    SELECT 1 FROM "User"
    WHERE "id" = ${userId} AND "status" = 'active' AND "deletedAt" IS NULL
    FOR SHARE
  `);
  if (users.length !== 1) return false;
  const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
    SELECT 1 FROM "AiChatAccess"
    WHERE "userId" = ${userId} AND "revokedAt" IS NULL
    FOR UPDATE
  `);
  return rows.length === 1;
}
