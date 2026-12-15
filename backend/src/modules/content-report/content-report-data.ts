import { Prisma } from '@prisma/client';

type Db = Prisma.TransactionClient;

/**
 * Q519: the learner's own words go when the account is anonymized; category,
 * status, outcome and the admin's reply stay. Call with the `User` row locked.
 */
export async function eraseContentReportTextOfUser(
  db: Db,
  userId: number,
): Promise<void> {
  await db.$executeRaw(Prisma.sql`
    UPDATE "ContentReport"
    SET description = NULL, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "userId" = ${userId} AND description IS NOT NULL
  `);
  await db.$executeRaw(Prisma.sql`
    UPDATE "ContentReportAppeal" a
    SET reason = NULL, "updatedAt" = CURRENT_TIMESTAMP
    FROM "ContentReport" r
    WHERE r.id = a."reportId" AND r."userId" = ${userId} AND a.reason IS NOT NULL
  `);
}

const PROGRESS = {
  status: true,
  outcome: true,
  reply: true,
  createdAt: true,
  firstRespondedAt: true,
  closedAt: true,
} as const;

/** Personal data export: without the admin who handled it. */
export function readContentReportExport(db: Db, userId: number) {
  return db.contentReport.findMany({
    where: { userId },
    orderBy: { id: 'desc' },
    select: {
      id: true,
      category: true,
      description: true,
      targetType: true,
      targetId: true,
      targetLabel: true,
      contentVersion: true,
      ...PROGRESS,
      appeal: { select: { reason: true, ...PROGRESS } },
    },
  });
}
