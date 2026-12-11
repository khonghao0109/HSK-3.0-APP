import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PgBoss } from 'pg-boss' with { 'resolution-mode': 'import' };

import {
  JOB_NAMES,
  PG_BOSS_INSTANCE,
} from '../../infrastructure/jobs/job-queue.port';
import {
  MAILER_PORT,
  MailDeliveryError,
  type MailerPort,
} from '../../infrastructure/mail/mailer.port';
import { PrismaService } from '../../prisma/prisma.service';
import {
  STUDY_REMINDER_SUBJECT,
  buildStudyReminderText,
  reminderSettingsUrl,
} from './study-reminder.mail';
import {
  findDueReminders,
  type DueStudyReminder,
} from './study-reminder.reader';

/** Every 5 minutes: a reminder goes out at most 5 minutes after its time. */
export const STUDY_REMINDER_CRON = '*/5 * * * *';
const BATCH = 200;
/** Batches per run; the next run picks up the rest, still inside the window. */
const MAX_BATCHES = 25;
/** Dispatch rows only prevent a second mail the same day; older ones go. */
const DISPATCH_RETENTION_DAYS = 35;

export type StudyReminderRunSummary = {
  due: number;
  sent: number;
  failed: number;
  retried: number;
  purged: number;
};

/**
 * M2.B7 (Q462, Q463): study reminder email from the worker (pg-boss cron).
 * Each due learner is claimed with an `INSERT … ON CONFLICT DO NOTHING` on
 * (userId, localDate, channel) before the mail, so two runs or two workers
 * never send twice the same day. A retryable failure releases the claim.
 */
@Injectable()
export class SendStudyRemindersJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(SendStudyRemindersJob.name);

  constructor(
    @Inject(PG_BOSS_INSTANCE) private readonly boss: PgBoss | null,
    private readonly prisma: PrismaService,
    @Inject(MAILER_PORT) private readonly mailer: MailerPort,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.boss) return;
    await this.boss.schedule(
      JOB_NAMES.SEND_STUDY_REMINDERS,
      STUDY_REMINDER_CRON,
      null,
      { retryLimit: 0 },
    );
    await this.boss.work(JOB_NAMES.SEND_STUDY_REMINDERS, async (jobs) => {
      for (const job of jobs) {
        try {
          await this.run(new Date());
        } catch (error) {
          this.logger.error(
            `Job ${job.name} failed (id: ${job.id}): ${error instanceof Error ? error.message : String(error)}`,
          );
          throw error;
        }
      }
    });
  }

  async run(now: Date): Promise<StudyReminderRunSummary> {
    const appPublicUrl = this.config.getOrThrow<string>('APP_PUBLIC_URL');
    const summary: StudyReminderRunSummary = {
      due: 0,
      sent: 0,
      failed: 0,
      retried: 0,
      purged: await this.purgeOldDispatches(now),
    };
    let afterUserId = 0;
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const due = await findDueReminders(this.prisma, now, {
        channel: 'email',
        afterUserId,
        limit: BATCH,
      });
      for (const reminder of due) {
        summary.due += 1;
        const outcome = await this.sendOne(reminder, appPublicUrl);
        if (outcome !== 'skipped') summary[outcome] += 1;
      }
      if (due.length < BATCH) break;
      afterUserId = due[due.length - 1].userId;
    }
    this.logger.log(`Study reminders ${JSON.stringify(summary)}`);
    return summary;
  }

  private async sendOne(
    reminder: DueStudyReminder,
    appPublicUrl: string,
  ): Promise<'sent' | 'failed' | 'retried' | 'skipped'> {
    const claimed = await this.prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "StudyReminderDispatch" ("userId", "localDate", channel)
      VALUES (${reminder.userId}, ${reminder.localDate}::date, 'email')
      ON CONFLICT ("userId", "localDate", channel) DO NOTHING
      RETURNING id
    `;
    const id = claimed[0]?.id;
    if (id === undefined) return 'skipped';
    try {
      await this.mailer.send({
        to: reminder.email,
        subject: STUDY_REMINDER_SUBJECT,
        text: buildStudyReminderText({
          reminderTime: reminder.reminderTime,
          learnUrl: `${appPublicUrl.replace(/\/+$/u, '')}/learn`,
          settingsUrl: reminderSettingsUrl(appPublicUrl, reminder),
        }),
      });
    } catch (error) {
      const retryable =
        !(error instanceof MailDeliveryError) || error.retryable;
      // userId only: never the address (privacy).
      this.logger.warn(
        `Study reminder mail failed (userId=${reminder.userId}, retryable=${String(retryable)}): ${error instanceof Error ? error.name : 'unknown'}`,
      );
      if (retryable) {
        await this.prisma.studyReminderDispatch.delete({ where: { id } });
        return 'retried';
      }
      return 'failed';
    }
    await this.prisma.studyReminderDispatch.update({
      where: { id },
      data: { sentAt: new Date() },
    });
    return 'sent';
  }

  private purgeOldDispatches(now: Date): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM "StudyReminderDispatch"
      WHERE "localDate" < (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')::date - ${DISPATCH_RETENTION_DAYS}::int
    `;
  }
}
