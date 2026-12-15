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

/**
 * Q519: a report is kept 24 months after it closed, counted from the closing
 * of its appeal when there is one. An open report or appeal is never purged.
 */
@Injectable()
export class PurgeClosedContentReportsJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(PurgeClosedContentReportsJob.name);

  constructor(
    @Inject(PG_BOSS_INSTANCE) private readonly boss: PgBoss | null,
    private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.boss) return;

    await this.boss.schedule(
      JOB_NAMES.PURGE_CLOSED_CONTENT_REPORTS,
      '17 4 * * *',
      null,
      { retryLimit: 3, retryBackoff: true },
    );

    await this.boss.work(
      JOB_NAMES.PURGE_CLOSED_CONTENT_REPORTS,
      async (jobs) => {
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
      },
    );
  }

  /**
   * How many reports were deleted; their appeals go with them (FK cascade).
   * shortcut: one DELETE without batches, a learner sends at most 10 reports a
   * day; batch it when a run deletes tens of thousands of rows.
   */
  async purge(): Promise<number> {
    const deleted = await this.prisma.$executeRaw`
      DELETE FROM "ContentReport" r
      WHERE r."closedAt" < CURRENT_TIMESTAMP - INTERVAL '24 months'
        AND NOT EXISTS (
          SELECT 1 FROM "ContentReportAppeal" a
          WHERE a."reportId" = r.id
            AND (a."closedAt" IS NULL
              OR a."closedAt" >= CURRENT_TIMESTAMP - INTERVAL '24 months')
        )
    `;
    this.logger.log(
      `Purged ${String(deleted)} content reports closed more than 24 months ago.`,
    );
    return deleted;
  }
}
