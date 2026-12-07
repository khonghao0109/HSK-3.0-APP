import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { PgBoss } from 'pg-boss' with { 'resolution-mode': 'import' };

import { JOB_NAMES } from '../../../infrastructure/jobs/job-queue.port';
import { PG_BOSS_INSTANCE } from '../../../infrastructure/jobs/jobs.module';
import { PrismaService } from '../../../prisma/prisma.service';
import { refundStaleTurns } from '../ai-turn-ledger';
import {
  AI_LEDGER_PURGE_BATCH,
  PurgeAiQuotaLedgerJob,
} from './purge-ai-quota-ledger.job';

// The sweep has its own tests on a real database (ai-chat-data.e2e-spec.ts).
jest.mock('../ai-turn-ledger');

describe('PurgeAiQuotaLedgerJob', () => {
  let jobHandler: PurgeAiQuotaLedgerJob;
  let mockBoss: Partial<PgBoss>;
  let mockPrisma: Partial<PrismaService>;
  const sqlOf = (call: unknown[]) => (call[0] as string[]).join('?');

  beforeEach(async () => {
    mockBoss = { schedule: jest.fn(), work: jest.fn() };
    mockPrisma = { $executeRaw: jest.fn() };
    (refundStaleTurns as jest.Mock).mockReset().mockResolvedValue(0);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PurgeAiQuotaLedgerJob,
        { provide: PG_BOSS_INSTANCE, useValue: mockBoss },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    jobHandler = module.get(PurgeAiQuotaLedgerJob);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('registers a daily schedule and a handler', async () => {
    expect(JOB_NAMES.PURGE_AI_QUOTA_LEDGER).toBe('ai.purge-quota-ledger');
    await jobHandler.onApplicationBootstrap();
    expect(mockBoss.schedule).toHaveBeenCalledWith(
      JOB_NAMES.PURGE_AI_QUOTA_LEDGER,
      '47 3 * * *',
      null,
      { retryLimit: 3, retryBackoff: true },
    );
    expect(mockBoss.work).toHaveBeenCalledWith(
      JOB_NAMES.PURGE_AI_QUOTA_LEDGER,
      expect.any(Function),
    );
  });

  it('does nothing without pg-boss', async () => {
    const job = new PurgeAiQuotaLedgerJob(null, mockPrisma as PrismaService);
    await expect(job.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('purges turns, then usage days, in batches until a batch is short', async () => {
    (mockPrisma.$executeRaw as jest.Mock)
      .mockResolvedValueOnce(AI_LEDGER_PURGE_BATCH)
      .mockResolvedValueOnce(AI_LEDGER_PURGE_BATCH)
      .mockResolvedValueOnce(AI_LEDGER_PURGE_BATCH - 1) // three batches of turns
      .mockResolvedValueOnce(AI_LEDGER_PURGE_BATCH)
      .mockResolvedValueOnce(7); // two batches of usage days

    await jobHandler.onApplicationBootstrap();
    const workHandler = (mockBoss.work as jest.Mock).mock.calls[0][1] as (
      jobs: unknown[],
    ) => Promise<void>;
    await workHandler([
      { name: JOB_NAMES.PURGE_AI_QUOTA_LEDGER, id: 'job-id', retryCount: 0 },
    ]);

    const calls = (mockPrisma.$executeRaw as jest.Mock).mock
      .calls as unknown[][];
    const statements = calls.map((call) => sqlOf(call));
    expect(statements).toHaveLength(5);
    // One value: the size of a batch in SQL is the size the loop compares to.
    for (const call of calls)
      expect(call.slice(1)).toEqual([AI_LEDGER_PURGE_BATCH]);
    for (const statement of statements.slice(0, 3)) {
      expect(statement).toContain('DELETE FROM "AiTurn"');
      // A reservation is settled by the sweep of stale turns, never purged.
      expect(statement).toContain(`"status" <> 'reserved'`);
      expect(statement).toContain(
        `"reservedAt" < CURRENT_TIMESTAMP - INTERVAL '30 days'`,
      );
      expect(statement).toContain('LIMIT ?');
    }
    for (const statement of statements.slice(3)) {
      expect(statement).toContain('DELETE FROM "AiUsageDay"');
      expect(statement).toContain(`"day" < CURRENT_DATE - INTERVAL '30 days'`);
      expect(statement).toContain('LIMIT ?');
    }
  });

  it('settles the stale reservations of every learner before it deletes anything', async () => {
    (mockPrisma.$executeRaw as jest.Mock).mockResolvedValue(0);
    await jobHandler.purge();

    // No user id: a learner who never comes back is settled here.
    expect((refundStaleTurns as jest.Mock).mock.calls).toEqual([[mockPrisma]]);
    expect(
      (refundStaleTurns as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(
      (mockPrisma.$executeRaw as jest.Mock).mock.invocationCallOrder[0],
    );
  });

  it('returns how many rows it deleted', async () => {
    (mockPrisma.$executeRaw as jest.Mock)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2);
    await expect(jobHandler.purge()).resolves.toBe(5);
  });

  it('rethrows a failure so pg-boss retries', async () => {
    (mockPrisma.$executeRaw as jest.Mock).mockRejectedValue(new Error('down'));
    await jobHandler.onApplicationBootstrap();
    const workHandler = (mockBoss.work as jest.Mock).mock.calls[0][1] as (
      jobs: unknown[],
    ) => Promise<void>;
    await expect(
      workHandler([{ name: 'x', id: 'job-id', retryCount: 1 }]),
    ).rejects.toThrow('down');
  });
});
