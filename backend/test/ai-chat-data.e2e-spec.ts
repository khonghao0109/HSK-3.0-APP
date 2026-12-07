/// <reference types="jest" />

import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';

import { InMemoryObjectStorageAdapter } from '../src/infrastructure/storage/in-memory-object-storage.adapter';
import {
  AI_DAILY_TURN_LIMIT,
  deleteAiConversation,
  deleteAllAiConversations,
  reserveDailyTurn,
} from '../src/modules/ai/ai-chat-data';
import { PurgeAiQuotaLedgerJob } from '../src/modules/ai/jobs/purge-ai-quota-ledger.job';
import { AnonymizeAccountJob } from '../src/modules/user/jobs/anonymize-account.job';
import {
  DataExportJob,
  EXPORT_COVERAGE,
} from '../src/modules/user/jobs/data-export.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M7.4c2: AI chat tables in the core database: integrity, cascade, the daily
 * quota under concurrency, learner deletion, account anonymization and the
 * data export. Every row belongs to users this suite creates and removes.
 */
describe('AI chat data (M7.4c2)', () => {
  const prisma = new PrismaClient();
  const service = prisma as PrismaService;
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const mark = (name: string) => `AIC${run}-${name}`;
  const HASH = 'a'.repeat(64);
  const DAY = new Date('2026-12-07T00:00:00.000Z');
  const userIds: number[] = [];

  async function user(name: string, status: 'active' | 'deletion_pending') {
    const row = await prisma.user.create({
      data: {
        email: `aic${run}-${name}@example.test`,
        password: 'test-not-a-real-hash',
        name: mark(name),
        status,
        deletedAt: status === 'active' ? null : new Date(),
      },
      select: { id: true },
    });
    userIds.push(row.id);
    return row.id;
  }

  /**
   * One conversation: a question, an answer with feedback, and its quota rows.
   * With a `scenario` it is a roleplay (Q397).
   */
  async function chat(userId: number, name: string, scenario?: string) {
    const conversation = await prisma.aiConversation.create({
      data: {
        userId,
        kind: scenario === undefined ? 'assistant' : 'roleplay',
        scenario,
        messages: {
          create: [
            { role: 'user', text: mark(`${name}-question`) },
            {
              role: 'model',
              text: mark(`${name}-answer`),
              citations: [{ type: 'word', label: '把 bǎ', wordId: 1 }],
              feedback: {
                create: {
                  rating: 'report',
                  reason: 'wrong_information',
                  note: mark(`${name}-note`),
                  questionText: mark(`${name}-question`),
                  answerText: mark(`${name}-answer`),
                },
              },
            },
          ],
        },
      },
      select: { id: true, messages: { select: { id: true, role: true } } },
    });
    const answerId = conversation.messages.find(
      (message) => message.role === 'model',
    )?.id;
    await prisma.aiTurn.create({
      data: {
        userId,
        clientEventId: mark(`${name}-event`),
        requestHash: HASH,
        messageId: answerId,
        status: 'answered',
        day: DAY,
      },
    });
    return { conversationId: conversation.id, answerId };
  }

  const counts = async (userId: number) => ({
    access: await prisma.aiChatAccess.count({ where: { userId } }),
    conversations: await prisma.aiConversation.count({ where: { userId } }),
    messages: await prisma.aiMessage.count({
      where: { conversation: { userId } },
    }),
    feedback: await prisma.aiFeedback.count({
      where: { message: { conversation: { userId } } },
    }),
    turns: await prisma.aiTurn.count({ where: { userId } }),
    usageDays: await prisma.aiUsageDay.count({ where: { userId } }),
  });

  beforeAll(() => {
    assertDisposableTestDatabase();
  });

  afterAll(async () => {
    try {
      // AI rows first (some users cannot be deleted: the anonymized one keeps
      // its deletion request and audit log, which are never hard-deleted).
      await prisma.aiChatAccess.deleteMany({
        where: {
          OR: [{ userId: { in: userIds } }, { grantedById: { in: userIds } }],
        },
      });
      for (const model of ['aiConversation', 'aiTurn', 'aiUsageDay'] as const)
        await (
          prisma[model] as { deleteMany: (args: object) => Promise<unknown> }
        ).deleteMany({
          where: { userId: { in: userIds } },
        });
      await prisma.dataExportJob.deleteMany({
        where: { userId: { in: userIds } },
      });
      for (const id of userIds)
        await prisma.user.delete({ where: { id } }).catch(() => undefined);
    } finally {
      await prisma.$disconnect();
    }
  });

  describe('schema integrity', () => {
    it('grants access with the AI tutor on by default, once per user, always by an admin', async () => {
      const userId = await user('access', 'active');
      const grantedById = await user('access-admin', 'active');
      const access = await prisma.aiChatAccess.create({
        data: { userId, kind: 'committee_demo', grantedById },
      });
      expect(access).toMatchObject({ tutorEnabled: true, revokedAt: null });
      await expect(
        prisma.aiChatAccess.create({
          data: { userId, kind: 'internal_test', grantedById },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      // Q393: only an admin grants access, so a grant without a granter is not a row.
      await expect(
        prisma.$executeRaw(
          Prisma.sql`INSERT INTO "AiChatAccess" ("userId", "kind", "updatedAt") VALUES (${grantedById}, 'internal_test', now())`,
        ),
      ).rejects.toThrow(/23502/); // not_null_violation
      // The granter's row cannot be hard-deleted from under the grant.
      await expect(
        prisma.user.delete({ where: { id: grantedById } }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    it('rejects a blank message, a bad request hash, a negative counter and a long note', async () => {
      const userId = await user('checks', 'active');
      const { answerId } = await chat(userId, 'checks');
      const check = (statement: Prisma.Sql) =>
        expect(prisma.$executeRaw(statement)).rejects.toThrow(/check/i);
      await check(
        Prisma.sql`UPDATE "AiMessage" SET "text" = '  ' WHERE id = ${answerId}`,
      );
      await check(
        Prisma.sql`UPDATE "AiTurn" SET "requestHash" = 'nope' WHERE "userId" = ${userId}`,
      );
      await check(
        Prisma.sql`INSERT INTO "AiUsageDay" ("userId", "day", "used") VALUES (${userId}, '2026-01-01', -1)`,
      );
      await check(
        Prisma.sql`UPDATE "AiFeedback" SET "note" = ${'x'.repeat(501)} WHERE "messageId" = ${answerId}`,
      );
    });

    it('keeps a scenario of 1 to 200 characters, on roleplay conversations only (Q397)', async () => {
      const userId = await user('scenario', 'active');
      const roleplay = await chat(userId, 'scenario-roleplay', 'x'.repeat(200));
      const assistant = await chat(userId, 'scenario-assistant');
      const set = (conversationId: number, scenario: string) =>
        prisma.$executeRaw(
          Prisma.sql`UPDATE "AiConversation" SET "scenario" = ${scenario} WHERE id = ${conversationId}`,
        );
      for (const scenario of ['', 'x'.repeat(201)])
        await expect(set(roleplay.conversationId, scenario)).rejects.toThrow(
          /AiConversation_scenario_length_check/,
        );
      await expect(set(assistant.conversationId, 'gọi món')).rejects.toThrow(
        /AiConversation_scenario_roleplay_only_check/,
      );
      // Counted in characters, not bytes.
      expect(await set(roleplay.conversationId, '点菜'.repeat(100))).toBe(1);
    });

    it('keeps a client event id unique per user, not across users', async () => {
      const first = await user('event-a', 'active');
      const second = await user('event-b', 'active');
      const turn = (userId: number) =>
        prisma.aiTurn.create({
          data: {
            userId,
            clientEventId: mark('same-event'),
            requestHash: HASH,
            day: DAY,
          },
        });
      await turn(first);
      await turn(second);
      await expect(turn(first)).rejects.toMatchObject({ code: 'P2002' });
    });

    it('allows one feedback per answer', async () => {
      const userId = await user('feedback', 'active');
      const { answerId } = await chat(userId, 'feedback');
      await expect(
        prisma.aiFeedback.create({
          data: {
            messageId: answerId ?? 0,
            rating: 'helpful',
            questionText: 'q',
            answerText: 'a',
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  describe('daily quota (Q390)', () => {
    it('never charges more than the limit when requests race', async () => {
      const userId = await user('quota', 'active');
      const results = await Promise.all(
        Array.from({ length: 25 }, () =>
          reserveDailyTurn(prisma, userId, '2026-12-07'),
        ),
      );
      expect(AI_DAILY_TURN_LIMIT).toBe(10);
      expect(results.filter(Boolean)).toHaveLength(10);
      expect(
        await prisma.aiUsageDay.findUniqueOrThrow({
          where: { userId_day: { userId, day: DAY } },
        }),
      ).toMatchObject({ used: 10 });
      // Another day and another user have their own counter.
      expect(await reserveDailyTurn(prisma, userId, '2026-12-08')).toBe(true);
      expect(
        await reserveDailyTurn(
          prisma,
          await user('quota-b', 'active'),
          '2026-12-07',
        ),
      ).toBe(true);
      expect(await reserveDailyTurn(prisma, userId, '2026-12-07')).toBe(false);
    });

    it('rejects a day that is not a calendar date', async () => {
      const userId = await user('quota-day', 'active');
      for (const day of ['2026-13-40', '07/12/2026', '', '2026-12-07T00:00'])
        await expect(reserveDailyTurn(prisma, userId, day)).rejects.toThrow(
          'calendar date',
        );
    });
  });

  describe('learner deletion (Q391)', () => {
    it('deletes one conversation with its messages and feedback, only for its owner', async () => {
      const owner = await user('delete-owner', 'active');
      const other = await user('delete-other', 'active');
      const kept = await chat(owner, 'kept');
      const removed = await chat(owner, 'removed', mark('removed-scenario'));

      expect(
        await deleteAiConversation(prisma, other, removed.conversationId),
      ).toBe(false);
      expect((await counts(owner)).conversations).toBe(2);

      expect(
        await deleteAiConversation(prisma, owner, removed.conversationId),
      ).toBe(true);
      expect(await counts(owner)).toMatchObject({
        conversations: 1,
        messages: 2,
        feedback: 1,
        // The quota ledger stays: deleting history must not hand turns back.
        turns: 2,
      });
      expect(
        await prisma.aiMessage.count({
          where: { conversationId: kept.conversationId },
        }),
      ).toBe(2);
      expect(
        await prisma.aiConversation.count({
          where: { scenario: mark('removed-scenario') },
        }),
      ).toBe(0);
      // The stored answer is gone, so the turn no longer points at it.
      expect(
        await prisma.aiTurn.findFirstOrThrow({
          where: { userId: owner, clientEventId: mark('removed-event') },
        }),
      ).toMatchObject({ messageId: null, status: 'answered' });
      // Idempotent.
      expect(
        await deleteAiConversation(prisma, owner, removed.conversationId),
      ).toBe(false);
    });

    it('deletes all conversations of the learner and nobody else', async () => {
      const owner = await user('delete-all', 'active');
      const other = await user('delete-all-other', 'active');
      await chat(owner, 'all-1');
      await chat(owner, 'all-2');
      await chat(other, 'other');

      expect(await deleteAllAiConversations(prisma, owner)).toBe(2);
      expect(await counts(owner)).toMatchObject({
        conversations: 0,
        messages: 0,
        feedback: 0,
        turns: 2,
      });
      expect(await counts(other)).toMatchObject({
        conversations: 1,
        messages: 2,
      });
    });
  });

  describe('purge of the quota ledger (chat-spec §8)', () => {
    // The ledger compares `reservedAt` with the database clock, which is only
    // right in the UTC session of the real PrismaService (two minutes matter
    // here; the bare client of this suite runs in the server's time zone).
    const utc = new PrismaService();
    afterAll(() => utc.$disconnect());

    it('deletes turns and usage days older than 30 days and keeps fresh rows', async () => {
      const userId = await user('purge', 'active');
      const DAY_MS = 86_400_000;
      const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
      const day = (days: number) =>
        new Date(`${ago(days).toISOString().slice(0, 10)}T00:00:00.000Z`);
      const turn = (
        name: string,
        status: 'reserved' | 'answered' | 'refunded',
        days: number,
      ) =>
        prisma.aiTurn.create({
          data: {
            userId,
            clientEventId: name,
            requestHash: HASH,
            status,
            day: day(days),
            reservedAt: ago(days),
          },
        });
      const old = [
        await turn('old-answered', 'answered', 31),
        await turn('old-refunded', 'refunded', 45),
        // Died with its process a month ago: handed back, then purged.
        await turn('old-reserved', 'reserved', 31),
      ];
      const kept = [
        await turn('fresh-answered', 'answered', 29),
        await turn('today', 'answered', 0),
      ];
      await prisma.aiUsageDay.createMany({
        data: [32, 29, 0].map((days) => ({ userId, day: day(days), used: 1 })),
      });

      const job = new PurgeAiQuotaLedgerJob(null, utc);
      // The job is global and counts rows of other suites too: only this
      // test's own rows say what it did.
      await job.purge();

      expect(
        (
          await prisma.aiTurn.findMany({
            where: { id: { in: [...old, ...kept].map((row) => row.id) } },
            orderBy: { id: 'asc' },
            select: { id: true, status: true },
          })
        ).map((row) => [row.id, row.status]),
      ).toEqual(kept.map((row) => [row.id, 'answered']));
      expect(
        (
          await prisma.aiUsageDay.findMany({
            where: { userId },
            orderBy: { day: 'asc' },
            select: { day: true },
          })
        ).map((row) => row.day),
      ).toEqual([day(29), day(0)]);
      // Nothing of this learner is left to purge.
      await job.purge();
      expect(await prisma.aiTurn.count({ where: { userId } })).toBe(2);
      expect(await prisma.aiUsageDay.count({ where: { userId } })).toBe(2);
    });

    it('hands back the stale reservations of learners who never come back, exactly once, and never one that reached rag-api', async () => {
      const gone = await user('purge-gone', 'active');
      const other = await user('purge-other', 'active');
      const today = new Date(
        `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
      );
      const started = await prisma.aiConversation.create({
        data: {
          userId: gone,
          kind: 'assistant',
          messages: { create: { role: 'model', text: 'dở', incomplete: true } },
        },
        select: { messages: { select: { id: true } } },
      });
      const reserved = async (
        userId: number,
        name: string,
        ageMs: number,
        extra: { ragCalledAt?: Date; messageId?: number } = {},
      ) =>
        (
          await prisma.aiTurn.create({
            data: {
              userId,
              clientEventId: mark(name),
              requestHash: HASH,
              status: 'reserved',
              day: today,
              reservedAt: new Date(Date.now() - ageMs),
              ...extra,
            },
            select: { id: true },
          })
        ).id;
      const uncalled = await reserved(gone, 'stale-uncalled', 180_000);
      const called = await reserved(gone, 'stale-called', 180_000, {
        ragCalledAt: new Date(Date.now() - 179_000),
      });
      const begun = await reserved(gone, 'stale-begun', 180_000, {
        messageId: started.messages[0].id,
      });
      const running = await reserved(gone, 'running', 60_000);
      const foreign = await reserved(other, 'stale-foreign', 180_000);
      await prisma.aiUsageDay.createMany({
        data: [
          { userId: gone, day: today, used: 4 },
          { userId: other, day: today, used: 1 },
        ],
      });
      const state = async () => ({
        turns: (
          await prisma.aiTurn.findMany({
            where: { id: { in: [uncalled, called, begun, running, foreign] } },
            orderBy: { id: 'asc' },
            select: { id: true, status: true },
          })
        ).map((row) => [row.id, row.status]),
        used: (
          await prisma.aiUsageDay.findMany({
            where: { userId: { in: [gone, other] } },
            orderBy: { userId: 'asc' },
            select: { userId: true, used: true },
          })
        ).map((row) => [row.userId, row.used]),
      });
      const settled = {
        turns: [
          [uncalled, 'refunded'],
          [called, 'answered'],
          [begun, 'answered'],
          [running, 'reserved'],
          [foreign, 'refunded'],
        ],
        used: [
          [gone, 3],
          [other, 0],
        ],
      };

      // Neither learner sends a request: only the job runs.
      const job = new PurgeAiQuotaLedgerJob(null, utc);
      await job.purge();
      expect(await state()).toEqual(settled);
      // Exactly once: a second run finds nothing to hand back.
      await job.purge();
      expect(await state()).toEqual(settled);
    });
  });

  describe('account anonymization (ADR-001, Q391)', () => {
    it('hard-deletes every AI row of the account and leaves other accounts alone', async () => {
      const userId = await user('anonymize', 'deletion_pending');
      const other = await user('anonymize-other', 'active');
      const admin = await user('anonymize-admin', 'active');
      await prisma.aiChatAccess.create({
        data: { userId, kind: 'internal_test', grantedById: admin },
      });
      await prisma.aiChatAccess.create({
        data: { userId: other, kind: 'internal_test', grantedById: userId },
      });
      await chat(userId, 'anon-1', mark('anon-1-scenario'));
      await chat(userId, 'anon-2');
      await chat(other, 'anon-other');
      await reserveDailyTurn(prisma, userId, '2026-12-07');
      await reserveDailyTurn(prisma, other, '2026-12-07');
      const request = await prisma.accountDeletionRequest.create({
        data: { userId, scheduledAt: new Date(Date.now() - 60_000) },
      });

      const job = new AnonymizeAccountJob(
        null,
        service,
        new ConfigService({ AUTH_PASSWORD_PEPPER: 'test-pepper-0123456789' }),
      );
      expect(await job.process({ requestId: request.id })).toBe(true);

      expect(
        await prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      ).toMatchObject({ status: 'anonymized', name: null });
      expect(await counts(userId)).toEqual({
        access: 0,
        conversations: 0,
        messages: 0,
        feedback: 0,
        turns: 0,
        usageDays: 0,
      });
      // No chat text of the account survives anywhere in the AI tables.
      const leftovers = await prisma.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
        SELECT (
          (SELECT count(*) FROM "AiMessage" WHERE "text" LIKE ${`%${mark('anon-1')}%`} OR "text" LIKE ${`%${mark('anon-2')}%`})
          + (SELECT count(*) FROM "AiFeedback" WHERE "questionText" LIKE ${`%${mark('anon-1')}%`} OR "note" LIKE ${`%${mark('anon-2')}%`})
          + (SELECT count(*) FROM "AiConversation" WHERE "scenario" LIKE ${`%${mark('anon-1')}%`})
        ) AS n
      `);
      expect(Number(leftovers[0].n)).toBe(0);
      // Another learner's data, and a grant the deleted account once gave, stay.
      expect(await counts(other)).toEqual({
        access: 1,
        conversations: 1,
        messages: 2,
        feedback: 1,
        turns: 1,
        usageDays: 1,
      });
    });
  });

  describe('data export (Q391)', () => {
    it('includes the chat history, feedback, access and quota of the account only', async () => {
      const userId = await user('export', 'active');
      const other = await user('export-other', 'active');
      await prisma.aiChatAccess.create({
        data: {
          userId,
          kind: 'committee_demo',
          tutorEnabled: false,
          grantedById: other,
        },
      });
      await chat(userId, 'export');
      await chat(userId, 'export-roleplay', mark('export-scenario'));
      await chat(other, 'export-foreign', mark('export-foreign-scenario'));
      await reserveDailyTurn(prisma, userId, '2026-12-07');
      const exportRow = await prisma.dataExportJob.create({ data: { userId } });

      const storage = new InMemoryObjectStorageAdapter();
      const put = jest.spyOn(storage, 'putPrivateObject');
      expect(
        await new DataExportJob(null, service, storage).process({
          exportId: exportRow.id,
        }),
      ).toBe(true);
      const payload = JSON.parse(
        Buffer.from(put.mock.calls[0][0].body).toString('utf8'),
      ) as {
        aiChat: { conversations: unknown[]; turns: unknown[] };
      };

      // Q397: the scenario of a roleplay, as typed.
      expect(payload.aiChat.conversations[1]).toMatchObject({
        kind: 'roleplay',
        scenario: mark('export-scenario'),
        messages: [
          { text: mark('export-roleplay-question') },
          { text: mark('export-roleplay-answer') },
        ],
      });
      // The rest is compared exactly on the first conversation and its turn.
      expect(payload.aiChat.conversations).toHaveLength(2);
      expect(payload.aiChat.turns).toHaveLength(2);
      payload.aiChat.conversations.splice(1);
      payload.aiChat.turns.splice(1);
      expect(payload.aiChat).toEqual({
        access: {
          kind: 'committee_demo',
          grantedAt: expect.any(String),
          revokedAt: null,
          tutorEnabled: false,
        },
        conversations: [
          {
            id: expect.any(Number),
            kind: 'assistant',
            scenario: null,
            createdAt: expect.any(String),
            messages: [
              {
                role: 'user',
                text: mark('export-question'),
                citations: null,
                incomplete: false,
                refused: false,
                outOfCurriculum: false,
                createdAt: expect.any(String),
                feedback: null,
              },
              {
                role: 'model',
                text: mark('export-answer'),
                citations: [{ type: 'word', label: '把 bǎ', wordId: 1 }],
                incomplete: false,
                refused: false,
                outOfCurriculum: false,
                createdAt: expect.any(String),
                feedback: {
                  rating: 'report',
                  reason: 'wrong_information',
                  note: mark('export-note'),
                  createdAt: expect.any(String),
                },
              },
            ],
          },
        ],
        usageDays: [{ day: '2026-12-07', used: 1 }],
        turns: [
          {
            clientEventId: mark('export-event'),
            status: 'answered',
            day: '2026-12-07',
            reservedAt: expect.any(String),
          },
        ],
      });
      expect(JSON.stringify(payload)).not.toContain(mark('export-foreign'));
      // Internal fields stay out, and the coverage list says so with a reason.
      expect(JSON.stringify(payload.aiChat)).not.toMatch(
        new RegExp(`${HASH}|grantedById|questionText|answerText|ragCalledAt`),
      );
      expect(EXPORT_COVERAGE.excluded.map((entry) => entry.model)).toEqual(
        expect.arrayContaining([
          'AiTurn.requestHash',
          'AiTurn.ragCalledAt',
          'AiChatAccess.grantedById',
          'AiFeedback.questionText',
          'AiFeedback.answerText',
        ]),
      );
    });
  });
});
