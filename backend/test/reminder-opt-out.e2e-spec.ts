/// <reference types="jest" />

import { createHash, randomBytes } from 'node:crypto';

import { HttpStatus, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { configureTrustProxy } from '../src/config/runtime-security';
import type {
  MailerPort,
  SendMailOptions,
} from '../src/infrastructure/mail/mailer.port';
import { OBJECT_STORAGE } from '../src/infrastructure/storage/object-storage.port';
import { InMemoryObjectStorageAdapter } from '../src/infrastructure/storage/in-memory-object-storage.adapter';
import { reminderOptOutIpLimit } from '../src/modules/reminders/reminder-opt-out.controller';
import { REMINDER_LINK_INVALID } from '../src/modules/reminders/reminder-opt-out.service';
import { SendStudyRemindersJob } from '../src/modules/reminders/send-study-reminders.job';
import { DataExportJob } from '../src/modules/user/jobs/data-export.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

class RecordingMailer implements MailerPort {
  readonly sent: SendMailOptions[] = [];

  send(message: SendMailOptions) {
    this.sent.push(message);
    return Promise.resolve({ providerMessageId: `rec-${this.sent.length}` });
  }
}

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/**
 * M5.8 (Q480): one-click "Tắt nhắc nhở" link of the study reminder email.
 * The token comes from a mail the real job sent (fake mailer, fixed clock:
 * 2026-12-11T12:05:00Z is 19:05 in Asia/Ho_Chi_Minh).
 */
describe('Reminder opt-out (M5.8) E2E', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: RecordingMailer;
  let job: SendStudyRemindersJob;
  let levelId: number;
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const NOW = new Date('2026-12-11T12:05:00.000Z');
  const PATH = '/api/v1/reminders/opt-out';
  let seq = 0;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication<NestExpressApplication>();
    // As in production: the throttler keys on the X-Forwarded-For client.
    configureTrustProxy(app, app.get(ConfigService));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: createSafeValidationException,
      }),
    );
    await app.init();
    // Bound to 127.0.0.1: supertest's own listener on :: can share its port with another local server.
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    mailer = new RecordingMailer();
    job = new SendStudyRemindersJob(
      null,
      prisma,
      mailer,
      app.get(ConfigService),
    );
    levelId = (
      await prisma.level.upsert({
        where: { code: 'HSK2' },
        update: {},
        create: {
          code: 'HSK2',
          name: 'HSK2',
          orderIndex: 2,
          minBand: 2,
          maxBand: 2,
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await app?.close();
  });

  /** A learner due at 19:00 local; returns the token of the mail they got. */
  async function mailedLearner(label: string) {
    seq += 1;
    const email = `m58-${label}-${seq}-${suffix}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        password: 'not-a-real-hash',
        emailVerifiedAt: new Date('2026-12-01T00:00:00Z'),
        profile: { create: { timezone: 'Asia/Ho_Chi_Minh' } },
        goals: {
          create: {
            targetLevelId: levelId,
            targetBand: 2,
            learningPurpose: 'hsk_exam',
            dailyMinutes: 15,
            reminderEnabled: true,
            reminderTime: new Date('1970-01-01T19:00:00.000Z'),
            startDate: new Date('2026-12-01'),
            isActive: true,
          },
        },
      },
      select: { id: true },
    });
    await job.run(() => NOW);
    const mail = mailer.sent.find((sent) => sent.to === email);
    const token = /\/reminders\/off#token=([A-Za-z0-9_-]{43})\n/u.exec(
      mail?.text ?? '',
    )?.[1];
    expect(token).toBeDefined();
    return { id: user.id, token: token ?? '' };
  }

  function goal(userId: number) {
    return prisma.userGoal.findFirstOrThrow({
      where: { userId, isActive: true },
      select: { reminderEnabled: true, reminderTime: true },
    });
  }

  const optOut = (token: unknown) => http().post(PATH).send({ token });

  it('[O1] mails a one-click link and stores only the sha256 of its token', async () => {
    const { id, token } = await mailedLearner('hash');
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT * FROM "StudyReminderDispatch" WHERE "userId" = ${id}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0].optOutTokenHash).toBe(sha256(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('[O2] turns reminders off (app included) and answers 200 again when already off', async () => {
    const { id, token } = await mailedLearner('ok');
    const first = await optOut(token).expect(HttpStatus.OK);
    expect(first.body.data).toEqual({ reminderEnabled: false });
    expect(await goal(id)).toEqual({
      reminderEnabled: false,
      reminderTime: null,
    });
    // M5.5: the dashboard counts this once, however often the link is opened.
    const dispatch = () =>
      prisma.studyReminderDispatch.findFirstOrThrow({
        where: { userId: id },
        select: { optedOutAt: true },
      });
    const { optedOutAt } = await dispatch();
    expect(optedOutAt).toBeInstanceOf(Date);
    const again = await optOut(token).expect(HttpStatus.OK);
    expect(again.body.data).toEqual({ reminderEnabled: false });
    expect(await dispatch()).toEqual({ optedOutAt });
  });

  it('[O3] answers one error for an unknown token', async () => {
    const res = await optOut(randomBytes(32).toString('base64url')).expect(
      HttpStatus.BAD_REQUEST,
    );
    expect(res.body.error).toEqual(REMINDER_LINK_INVALID);
  });

  it('[O4] refuses a token older than 30 days with the same error', async () => {
    const { id, token } = await mailedLearner('expired');
    await prisma.$executeRaw`
      UPDATE "StudyReminderDispatch"
      SET "createdAt" = now() - interval '31 days'
      WHERE "userId" = ${id}
    `;
    const res = await optOut(token).expect(HttpStatus.BAD_REQUEST);
    expect(res.body.error).toEqual(REMINDER_LINK_INVALID);
    expect((await goal(id)).reminderEnabled).toBe(true);
  });

  it('[O5] refuses a deleted or suspended account with the same error', async () => {
    const deleted = await mailedLearner('deleted');
    const suspended = await mailedLearner('suspended');
    await prisma.user.update({
      where: { id: deleted.id },
      data: { status: 'deletion_pending', deletedAt: new Date() },
    });
    await prisma.user.update({
      where: { id: suspended.id },
      data: { status: 'suspended' },
    });
    for (const learner of [deleted, suspended]) {
      const res = await optOut(learner.token).expect(HttpStatus.BAD_REQUEST);
      expect(res.body.error).toEqual(REMINDER_LINK_INVALID);
      expect((await goal(learner.id)).reminderEnabled).toBe(true);
    }
  });

  it('[O6] GET changes nothing, and a malformed token is not echoed back', async () => {
    const { id, token } = await mailedLearner('get');
    await http().get(`${PATH}?token=${token}`).expect(HttpStatus.NOT_FOUND);
    expect((await goal(id)).reminderEnabled).toBe(true);

    const malformed = `${token.slice(0, 42)}!`;
    const res = await optOut(malformed).expect(HttpStatus.BAD_REQUEST);
    expect(JSON.stringify(res.body)).not.toContain(malformed);
  });

  it('[O7] leaves the token and its hash out of the data export', async () => {
    const { id, token } = await mailedLearner('export');
    const exportJob = await prisma.dataExportJob.create({
      data: { userId: id },
      select: { id: true },
    });
    const storage = app.get<InMemoryObjectStorageAdapter>(OBJECT_STORAGE);
    expect(
      await new DataExportJob(null, prisma, storage).process({
        exportId: exportJob.id,
      }),
    ).toBe(true);
    const { outputStorageKey } = await prisma.dataExportJob.findUniqueOrThrow({
      where: { id: exportJob.id },
    });
    const body = (
      await storage.getPrivateObject(outputStorageKey ?? '')
    ).body.toString('utf8');
    expect(body).toContain('studyReminders');
    expect(body).not.toContain(token);
    expect(body).not.toContain(sha256(token));
  });

  it('[O8] rate-limits the route per IP at exactly the configured limit', async () => {
    // A client address of its own, so the earlier tests' posts do not count.
    const ip = `203.0.113.${1 + Math.floor(Math.random() * 254)}`;
    const limit = reminderOptOutIpLimit();
    const statuses: number[] = [];
    for (let i = 0; i <= limit; i += 1) {
      statuses.push(
        (
          await http()
            .post(PATH)
            .set('X-Forwarded-For', ip)
            .send({ token: randomBytes(32).toString('base64url') })
        ).status,
      );
    }
    expect(statuses.slice(0, limit)).toEqual(
      Array<number>(limit).fill(HttpStatus.BAD_REQUEST),
    );
    expect(statuses[limit]).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });
});
