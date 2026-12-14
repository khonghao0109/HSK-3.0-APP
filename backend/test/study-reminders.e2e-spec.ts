/// <reference types="jest" />

import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import {
  MailDeliveryError,
  type MailerPort,
  type SendMailOptions,
} from '../src/infrastructure/mail/mailer.port';
import { SendStudyRemindersJob } from '../src/modules/reminders/send-study-reminders.job';
import { STUDY_REMINDER_SUBJECT } from '../src/modules/reminders/study-reminder.mail';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/** Mailer double: records mails, fails on demand per address (never sends). */
class RecordingMailer implements MailerPort {
  readonly sent: SendMailOptions[] = [];
  readonly failures = new Map<string, MailDeliveryError>();

  send(message: SendMailOptions) {
    const failure = this.failures.get(message.to);
    if (failure) return Promise.reject(failure);
    this.sent.push(message);
    return Promise.resolve({ providerMessageId: `rec-${this.sent.length}` });
  }

  to(email: string) {
    return this.sent.filter((mail) => mail.to === email);
  }
}

/**
 * M2.B7 (Q462, Q463): the study reminder job on a disposable DB with a fake
 * mailer (no mail leaves the machine). `run(now)` gets a fixed clock:
 * 2026-12-11T12:05:00Z is 19:05 in Asia/Ho_Chi_Minh and 07:05 in New York.
 * Other suites' users may be due too; every assertion filters this suite's.
 */
describe('Study reminders (M2.B7) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: RecordingMailer;
  let job: SendStudyRemindersJob;
  let levelId: number;
  let lessonId: number;
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const NOW = new Date('2026-12-11T12:05:00.000Z');
  let seq = 0;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    mailer = new RecordingMailer();
    job = new SendStudyRemindersJob(
      null,
      prisma,
      mailer,
      app.get(ConfigService),
    );

    levelId = (
      (await prisma.level.findUnique({
        where: { code: 'HSK2' },
        select: { id: true },
      })) ??
      (await prisma.level.create({
        data: {
          code: 'HSK2',
          name: 'HSK2',
          orderIndex: 2,
          minBand: 2,
          maxBand: 2,
        },
        select: { id: true },
      }))
    ).id;
    lessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'B7 lesson',
          orderIndex: 600_000 + Math.floor(Math.random() * 300_000),
          slug: `b7-lesson-${suffix}`,
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    mailer.sent.length = 0;
    mailer.failures.clear();
  });

  async function learner(
    label: string,
    options: {
      time?: string | null;
      enabled?: boolean;
      active?: boolean;
      timezone?: string;
      user?: {
        status?: 'active' | 'suspended' | 'deletion_pending' | 'anonymized';
        deletedAt?: Date | null;
        emailVerifiedAt?: Date | null;
      };
      purpose?: 'hsk_exam' | null;
      band?: number | null;
    } = {},
  ) {
    seq += 1;
    const email = `b7-${label}-${seq}-${suffix}@example.com`;
    const time = options.time === undefined ? '19:00' : options.time;
    const user = await prisma.user.create({
      data: {
        email,
        password: 'not-a-real-hash',
        status: options.user?.status ?? 'active',
        deletedAt: options.user?.deletedAt ?? null,
        emailVerifiedAt:
          options.user?.emailVerifiedAt === undefined
            ? new Date('2026-12-01T00:00:00Z')
            : options.user.emailVerifiedAt,
        profile: {
          create: { timezone: options.timezone ?? 'Asia/Ho_Chi_Minh' },
        },
        goals: {
          create: {
            targetLevelId: levelId,
            targetBand: options.band === undefined ? 2 : options.band,
            learningPurpose:
              options.purpose === undefined ? 'hsk_exam' : options.purpose,
            dailyMinutes: 15,
            reminderEnabled: options.enabled ?? true,
            reminderTime:
              time === null ? null : new Date(`1970-01-01T${time}:00.000Z`),
            startDate: new Date('2026-12-01'),
            isActive: options.active ?? true,
          },
        },
      },
      select: { id: true },
    });
    return { id: user.id, email };
  }

  async function studied(userId: number, occurredAt: string) {
    seq += 1;
    await prisma.learningEvent.create({
      data: {
        userId,
        type: 'lesson_completed',
        lessonId,
        idempotencyKey: `b7-event-${seq}-${suffix}`,
        occurredAt: new Date(occurredAt),
      },
    });
  }

  function dispatches(userId: number) {
    return prisma.studyReminderDispatch.findMany({
      where: { userId },
      select: { localDate: true, channel: true, sentAt: true },
    });
  }

  it('[R1] mails a learner at most 60 minutes after the reminder time, with the settings link', async () => {
    const onTime = await learner('on-time', { time: '19:00' });
    const edge = await learner('edge', { time: '18:06' });
    const early = await learner('early', { time: '19:30' });
    const late = await learner('late', { time: '18:05' });

    await job.run(() => NOW);

    expect(mailer.to(early.email)).toHaveLength(0);
    // 18:05 + 60 min = 19:05: the window is closed at 19:05 exactly.
    expect(mailer.to(late.email)).toHaveLength(0);
    expect(mailer.to(edge.email)).toHaveLength(1);
    const [mail] = mailer.to(onTime.email);
    expect(mail.subject).toBe(STUDY_REMINDER_SUBJECT);
    expect(mail.text).toContain('(19:00)');
    expect(mail.text).toContain('Học tiếp: http://localhost:3000/learn');
    expect(mail.text).toContain(
      'Đổi giờ nhắc trong Hồ sơ (cần đăng nhập): http://localhost:3000/learn/profile?anchor=nhac-hoc#nhac-hoc',
    );
    expect(await dispatches(onTime.id)).toEqual([
      {
        localDate: new Date('2026-12-11T00:00:00.000Z'),
        channel: 'email',
        sentAt: expect.any(Date),
      },
    ]);
  });

  it('[R2] sends once per local day, also when the job runs again or twice at once', async () => {
    const once = await learner('once');
    await Promise.all([job.run(() => NOW), job.run(() => NOW)]);
    await job.run(() => new Date(NOW.getTime() + 5 * 60_000));
    expect(mailer.to(once.email)).toHaveLength(1);
    expect(await dispatches(once.id)).toHaveLength(1);
  });

  // M7.3 (Q485): while the app schedules reminders on a device, no email.
  it('[R8] skips the email while the app said it reminds within 8 days, and mails again after', async () => {
    const day = 24 * 60 * 60 * 1000;
    const recent = await learner('app-recent');
    const stale = await learner('app-stale');
    await prisma.userProfile.update({
      where: { userId: recent.id },
      data: { reminderDeviceSeenAt: new Date(NOW.getTime() - 7 * day) },
    });
    await prisma.userProfile.update({
      where: { userId: stale.id },
      data: { reminderDeviceSeenAt: new Date(NOW.getTime() - 9 * day) },
    });

    await job.run(() => NOW);

    expect(mailer.to(recent.email)).toHaveLength(0);
    expect(await dispatches(recent.id)).toEqual([]);
    expect(mailer.to(stale.email)).toHaveLength(1);
  });

  it('[R3] skips a learner who already studied that local day (Q13)', async () => {
    const today = await learner('studied-today');
    // 2026-12-11 00:30 in Ho Chi Minh City.
    await studied(today.id, '2026-12-10T17:30:00.000Z');
    const yesterday = await learner('studied-yesterday');
    // 2026-12-10 23:30 in Ho Chi Minh City.
    await studied(yesterday.id, '2026-12-10T16:30:00.000Z');

    await job.run(() => NOW);

    expect(mailer.to(today.email)).toHaveLength(0);
    expect(await dispatches(today.id)).toEqual([]);
    expect(mailer.to(yesterday.email)).toHaveLength(1);
  });

  it('[R4] mails only an active account with a verified email and the reminder on', async () => {
    const skipped = await Promise.all([
      learner('off', { enabled: false }),
      learner('inactive-goal', { active: false }),
      learner('suspended', { user: { status: 'suspended' } }),
      learner('pending', { user: { status: 'deletion_pending' } }),
      learner('anonymized', { user: { status: 'anonymized' } }),
      learner('deleted', { user: { deletedAt: new Date('2026-12-01') } }),
      learner('unverified', { user: { emailVerifiedAt: null } }),
    ]);
    const ok = await learner('ok');

    await job.run(() => NOW);

    for (const one of skipped) {
      expect(mailer.to(one.email)).toHaveLength(0);
    }
    expect(mailer.to(ok.email)).toHaveLength(1);
  });

  it('[R5] uses the learner timezone, Asia/Ho_Chi_Minh when it is unknown, and the day before near midnight', async () => {
    const newYork = await learner('ny', {
      time: '07:00',
      timezone: 'America/New_York',
    });
    const hcmAtSeven = await learner('hcm-seven', { time: '07:00' });
    const unknown = await learner('unknown-zone', {
      time: '19:00',
      timezone: 'Mars/Olympus',
    });
    await job.run(() => NOW);
    expect(mailer.to(newYork.email)).toHaveLength(1);
    expect(mailer.to(hcmAtSeven.email)).toHaveLength(0);
    expect(mailer.to(unknown.email)).toHaveLength(1);

    // 23:30 reminder, run at 00:10 the next local day (2026-12-12).
    const night = await learner('night', { time: '23:30' });
    await job.run(() => new Date('2026-12-11T17:10:00.000Z'));
    expect(mailer.to(night.email)).toHaveLength(1);
    expect(await dispatches(night.id)).toEqual([
      expect.objectContaining({
        localDate: new Date('2026-12-11T00:00:00.000Z'),
      }),
    ]);
  });

  it('[R6] retries a retryable mail failure on the next run, never a final one', async () => {
    const flaky = await learner('flaky');
    const bounced = await learner('bounced');
    mailer.failures.set(
      flaky.email,
      new MailDeliveryError('provider down', { retryable: true }),
    );
    mailer.failures.set(
      bounced.email,
      new MailDeliveryError('bad address', { retryable: false }),
    );

    const first = await job.run(() => NOW);
    expect(first.retried).toBeGreaterThanOrEqual(1);
    expect(first.failed).toBeGreaterThanOrEqual(1);
    expect(await dispatches(flaky.id)).toEqual([]);
    expect(await dispatches(bounced.id)).toEqual([
      expect.objectContaining({ sentAt: null }),
    ]);

    mailer.failures.clear();
    await job.run(() => new Date(NOW.getTime() + 5 * 60_000));
    expect(mailer.to(flaky.email)).toHaveLength(1);
    expect(mailer.to(bounced.email)).toHaveLength(0);
  });

  it('[R7] links Hồ sơ #nhac-hoc also when the goal has no purpose or band (F3), and purges old dispatch rows', async () => {
    const noPurpose = await learner('no-purpose', {
      purpose: null,
      band: null,
    });
    const old = await learner('old', { enabled: false });
    await prisma.studyReminderDispatch.create({
      data: {
        userId: old.id,
        localDate: new Date('2026-10-01'),
        channel: 'email',
      },
    });

    const summary = await job.run(() => NOW);

    expect(mailer.to(noPurpose.email)[0]?.text).toContain(
      'Đổi giờ nhắc trong Hồ sơ (cần đăng nhập): http://localhost:3000/learn/profile?anchor=nhac-hoc#nhac-hoc\n',
    );
    expect(summary.purged).toBeGreaterThanOrEqual(1);
    expect(await dispatches(old.id)).toEqual([]);
  });
});
