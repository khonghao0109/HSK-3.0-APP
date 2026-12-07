import { Prisma } from '@prisma/client';

/**
 * M7.4c2 (docs/ai/chat-spec.md §4, §8): data rules of the AI chat that do not
 * depend on the gateway (M7.4c3). Each function takes the client it runs on,
 * so a caller can put it inside its own transaction.
 */
type Db = Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw'>;
type ConversationDb = Pick<Prisma.TransactionClient, 'aiConversation'>;

/** Q390: turns per learner and day, shared by every chat feature. */
export const AI_DAILY_TURN_LIMIT = 10;

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function assertCalendarDate(day: string): void {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (
    !CALENDAR_DATE.test(day) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== day
  )
    throw new Error('day must be a calendar date (YYYY-MM-DD)');
}

/**
 * Charges one turn to `(userId, day)` unless the day is already at `limit`.
 * One statement: the row lock taken by the upsert serializes racing requests,
 * so the counter can never pass the limit. `day` is the learner's local date,
 * chosen by the caller (chat-spec §4).
 */
export async function reserveDailyTurn(
  db: Db,
  userId: number,
  day: string,
  limit: number = AI_DAILY_TURN_LIMIT,
): Promise<boolean> {
  assertCalendarDate(day);
  if (!Number.isInteger(limit) || limit < 1) return false;
  const charged = await db.$executeRaw(Prisma.sql`
    INSERT INTO "AiUsageDay" ("userId", "day", "used")
    VALUES (${userId}, ${day}::date, 1)
    ON CONFLICT ("userId", "day") DO UPDATE
      SET "used" = "AiUsageDay"."used" + 1
      WHERE "AiUsageDay"."used" < ${limit}
  `);
  return charged === 1;
}

/**
 * Q391: a learner deletes one conversation. Messages and their feedback go
 * with it (FK cascade). The quota ledger stays, so deleting history never
 * hands turns back; its `AiTurn.messageId` becomes NULL.
 */
export async function deleteAiConversation(
  db: ConversationDb,
  userId: number,
  conversationId: number,
): Promise<boolean> {
  const { count } = await db.aiConversation.deleteMany({
    where: { id: conversationId, userId },
  });
  return count === 1;
}

/** Q391: a learner deletes the whole chat history. */
export async function deleteAllAiConversations(
  db: ConversationDb,
  userId: number,
): Promise<number> {
  const { count } = await db.aiConversation.deleteMany({ where: { userId } });
  return count;
}

/**
 * Account anonymization (ADR-001, Q391): every AI row the account owns is
 * hard-deleted: conversations with their messages and feedback, the quota
 * ledger, and the access grant with the tutor switch. Grants this account gave
 * to other accounts are theirs and stay.
 */
export async function deleteAiDataOfUser(
  db: Db,
  userId: number,
): Promise<void> {
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "AiConversation" WHERE "userId" = ${userId}`,
  );
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "AiTurn" WHERE "userId" = ${userId}`,
  );
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "AiUsageDay" WHERE "userId" = ${userId}`,
  );
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "AiChatAccess" WHERE "userId" = ${userId}`,
  );
}

export type AiChatExport = {
  access: {
    kind: string;
    grantedAt: Date;
    revokedAt: Date | null;
    tutorEnabled: boolean;
  } | null;
  conversations: Array<{
    id: number;
    kind: string;
    /** Q397: what the learner typed to open a roleplay; `null` otherwise. */
    scenario: string | null;
    createdAt: Date;
    messages: Array<{
      role: string;
      text: string;
      citations: unknown;
      incomplete: boolean;
      refused: boolean;
      outOfCurriculum: boolean;
      createdAt: Date;
      feedback: {
        rating: string;
        reason: string | null;
        note: string | null;
        createdAt: Date;
      } | null;
    }>;
  }>;
  usageDays: Array<{ day: string; used: number }>;
  turns: Array<{
    clientEventId: string;
    status: string;
    day: string;
    reservedAt: Date;
  }>;
};

/**
 * The account's AI chat for the data export (Q391). Internal ids of messages,
 * the admin who granted access and request hashes are left out: they say
 * nothing to the learner.
 */
export async function readAiChatExport(
  db: Db,
  userId: number,
): Promise<AiChatExport> {
  const access = await db.$queryRaw<NonNullable<AiChatExport['access']>[]>(
    Prisma.sql`
      SELECT kind::text AS kind, "grantedAt", "revokedAt", "tutorEnabled"
      FROM "AiChatAccess" WHERE "userId" = ${userId}
    `,
  );
  const conversations = await db.$queryRaw<
    Array<{
      id: number;
      kind: string;
      scenario: string | null;
      createdAt: Date;
    }>
  >(Prisma.sql`
    SELECT id, kind::text AS kind, scenario, "createdAt"
    FROM "AiConversation" WHERE "userId" = ${userId} ORDER BY id
  `);
  const messages = await db.$queryRaw<
    Array<
      AiChatExport['conversations'][number]['messages'][number] & {
        conversationId: number;
        feedbackRating: string | null;
        feedbackReason: string | null;
        feedbackNote: string | null;
        feedbackCreatedAt: Date | null;
      }
    >
  >(Prisma.sql`
    SELECT m."conversationId", m.role::text AS role, m."text", m.citations,
           m.incomplete, m.refused, m."outOfCurriculum", m."createdAt",
           f.rating::text AS "feedbackRating", f.reason AS "feedbackReason",
           f.note AS "feedbackNote", f."createdAt" AS "feedbackCreatedAt"
    FROM "AiMessage" m
    JOIN "AiConversation" c ON c.id = m."conversationId"
    LEFT JOIN "AiFeedback" f ON f."messageId" = m.id
    WHERE c."userId" = ${userId}
    ORDER BY m.id
  `);
  const usageDays = await db.$queryRaw<AiChatExport['usageDays']>(Prisma.sql`
    SELECT to_char("day", 'YYYY-MM-DD') AS day, used
    FROM "AiUsageDay" WHERE "userId" = ${userId} ORDER BY "day"
  `);
  const turns = await db.$queryRaw<AiChatExport['turns']>(Prisma.sql`
    SELECT "clientEventId", status::text AS status,
           to_char("day", 'YYYY-MM-DD') AS day, "reservedAt"
    FROM "AiTurn" WHERE "userId" = ${userId} ORDER BY id
  `);

  return {
    access: access[0] ?? null,
    conversations: conversations.map((conversation) => ({
      ...conversation,
      messages: messages
        .filter((message) => message.conversationId === conversation.id)
        .map((message) => ({
          role: message.role,
          text: message.text,
          citations: message.citations,
          incomplete: message.incomplete,
          refused: message.refused,
          outOfCurriculum: message.outOfCurriculum,
          createdAt: message.createdAt,
          feedback:
            message.feedbackRating === null ||
            message.feedbackCreatedAt === null
              ? null
              : {
                  rating: message.feedbackRating,
                  reason: message.feedbackReason,
                  note: message.feedbackNote,
                  createdAt: message.feedbackCreatedAt,
                },
        })),
    })),
    usageDays,
    turns,
  };
}
