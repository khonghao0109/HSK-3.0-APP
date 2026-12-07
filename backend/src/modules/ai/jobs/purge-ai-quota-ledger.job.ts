import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import type { PgBoss } from 'pg-boss' with { 'resolution-mode': 'import' };

import { JOB_NAMES } from '../../../infrastructure/jobs/job-queue.port';
import { PG_BOSS_INSTANCE } from '../../../infrastructure/jobs/jobs.module';
import { PrismaService } from '../../../prisma/prisma.service';
import { refundStaleTurns } from '../ai-turn-ledger';

export const AI_LEDGER_PURGE_BATCH = 1000;
const MAX_BATCHES = 1000;

/**
 * chat-spec §8: `AiTurn` and `AiUsageDay` are counters only and are deleted
 * after 30 days. The daily allowance and the 20-in-24-hours guard look back
 * 24 hours at most, so a row this old cannot change them. The lookup of a
 * resent `clientEventId` has no time bound: once its turn is purged, the same
 * id is a new turn and is charged again. Accepted (chat-spec §8): 30 days is
 * far beyond any retry of a client.
 */
@Injectable()
export class PurgeAiQuotaLedgerJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(PurgeAiQuotaLedgerJob.name);

  constructor(
    @Inject(PG_BOSS_INSTANCE) private readonly boss: PgBoss | null,
    private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.boss) return;

    await this.boss.schedule(
      JOB_NAMES.PURGE_AI_QUOTA_LEDGER,
      '47 3 * * *',
      null,
      { retryLimit: 3, retryBackoff: true },
    );

    await this.boss.work(JOB_NAMES.PURGE_AI_QUOTA_LEDGER, async (jobs) => {
      for (const job of jobs) {
        try {
          await this.purge();
        } catch (error) {
          this.logger.error(
            `Job ${job.name} failed (id: ${job.id}, retry: ${job.retryCount}): ${error instanceof Error ? error.message : String(error)}`,
          );
          throw error;
        }
      }
    });
  }

  /** How many rows were deleted. */
  async purge(): Promise<number> {
    // A learner who never comes back never triggers the sweep of their own
    // stale reservations: settle everybody's first, with the same rules and
    // the same statements (exactly once, never a turn that reached rag-api).
    // A turn still `reserved` after that is running now and is not purged.
    await refundStaleTurns(this.prisma);
    // shortcut: no index on "reservedAt" alone, the table only holds turns of
    // granted test accounts; add one when the chat opens to every learner.
    const turns = await inBatches(
      () => this.prisma.$executeRaw`
        DELETE FROM "AiTurn"
        WHERE id IN (
          SELECT id FROM "AiTurn"
          WHERE "status" <> 'reserved'
            AND "reservedAt" < CURRENT_TIMESTAMP - INTERVAL '30 days'
          LIMIT ${AI_LEDGER_PURGE_BATCH}
        )
      `,
    );
    const usageDays = await inBatches(
      () => this.prisma.$executeRaw`
        DELETE FROM "AiUsageDay"
        WHERE ("userId", "day") IN (
          SELECT "userId", "day" FROM "AiUsageDay"
          WHERE "day" < CURRENT_DATE - INTERVAL '30 days'
          LIMIT ${AI_LEDGER_PURGE_BATCH}
        )
      `,
    );
    this.logger.log(
      `Purged ${String(turns)} AI turns and ${String(usageDays)} AI usage days older than 30 days.`,
    );
    return turns + usageDays;
  }
}

/** Runs `deleteBatch` until a batch comes back short of a full batch. */
async function inBatches(deleteBatch: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const deleted = await deleteBatch();
    total += deleted;
    if (deleted < AI_LEDGER_PURGE_BATCH) break;
  }
  return total;
}
