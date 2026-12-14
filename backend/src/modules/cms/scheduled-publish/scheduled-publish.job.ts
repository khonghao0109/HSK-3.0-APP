import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import type { PgBoss } from 'pg-boss' with { 'resolution-mode': 'import' };

import {
  JOB_NAMES,
  PG_BOSS_INSTANCE,
} from '../../../infrastructure/jobs/job-queue.port';
import { ScheduledPublishRunner } from './scheduled-publish.runner';

/** M5.4: worker side of the scheduled publish (pg-boss, ADR-008). */
@Injectable()
export class ScheduledPublishJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(ScheduledPublishJob.name);

  constructor(
    @Inject(PG_BOSS_INSTANCE) private readonly boss: PgBoss | null,
    private readonly runner: ScheduledPublishRunner,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.boss) return;

    await this.boss.work(JOB_NAMES.CMS_SCHEDULED_PUBLISH, async (jobs) => {
      for (const job of jobs) {
        const data = job.data as { scheduleId?: unknown };
        if (typeof data?.scheduleId !== 'number') continue;
        const outcome = await this.runner.run(data.scheduleId);
        this.logger.log(
          `Scheduled publish ${data.scheduleId}: ${outcome} (job ${job.id})`,
        );
      }
    });

    await this.boss.schedule(
      JOB_NAMES.CMS_SCHEDULED_PUBLISH_SWEEP,
      '* * * * *',
      null,
      { retryLimit: 3, retryBackoff: true },
    );
    await this.boss.work(JOB_NAMES.CMS_SCHEDULED_PUBLISH_SWEEP, async () => {
      const resent = await this.runner.sweep();
      if (resent > 0) this.logger.warn(`Re-sent ${resent} overdue schedules`);
    });
  }
}
