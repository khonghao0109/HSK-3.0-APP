import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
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
  reminderOptOutUrl,
  reminderSettingsUrl,
} from './study-reminder.mail';
import { hashOptOutToken } from './reminder-opt-out.service';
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
          await this.run(() => new Date());
        } catch (error) {
          this.logger.error(
            `Job ${job.name} failed (id: ${job.id}): ${error instanceof Error ? error.message : String(error)}`,
          );
          throw error;
        }
      }
    });
  }

  /**
   * F12: `clock` is read again for every batch and right before every send,
   * so a long run never mails a learner whose 60-minute window has closed or
   * who studied since the batch was read.
   */
  async run(clock: () => Date): Promise<StudyReminderRunSummary> {
    const appPublicUrl = this.config.getOrThrow<string>('APP_PUBLIC_URL');
    const summary: StudyReminderRunSummary = {
      due: 0,
      sent: 0,
      failed: 0,
      retried: 0,
      purged: await this.purgeOldDispatches(clock()),
    };
    let afterUserId = 0;
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const due = await findDueReminders(this.prisma, clock(), {
        channel: 'email',
        afterUserId,
        limit: BATCH,
      });
      for (const reminder of due) {
        summary.due += 1;
        const outcome = (await this.stillDue(reminder, clock()))
          ? await this.sendOne(reminder, appPublicUrl)
          : 'skipped';
        if (outcome !== 'skipped') summary[outcome] += 1;
      }
      if (due.length < BATCH) break;
      afterUserId = due[due.length - 1].userId;
    }
    this.logger.log(`Study reminders ${JSON.stringify(summary)}`);
    return summary;
  }

  /** The same rules as the batch (reader), for this one learner at `now`. */
  private async stillDue(
    reminder: DueStudyReminder,
    now: Date,
  ): Promise<boolean> {
    const [again] = await findDueReminders(this.prisma, now, {
      channel: 'email',
      afterUserId: reminder.userId - 1,
      limit: 1,
    });
    return (
      again?.userId === reminder.userId &&
      again.localDate === reminder.localDate
    );
  }

  private async sendOne(
    reminder: DueStudyReminder,
    appPublicUrl: string,
  ): Promise<'sent' | 'failed' | 'retried' | 'skipped'> {
    // M5.8 (Q480): only the hash is stored; the token is only in the mail.
    const optOutToken = randomBytes(32).toString('base64url');
    const claimed = await this.prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "StudyReminderDispatch" ("userId", "localDate", channel, "optOutTokenHash")
      VALUES (${reminder.userId}, ${reminder.localDate}::date, 'email', ${hashOptOutToken(optOutToken)})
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
          offUrl: reminderOptOutUrl(appPublicUrl, optOutToken),
          settingsUrl: reminderSettingsUrl(appPublicUrl),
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
