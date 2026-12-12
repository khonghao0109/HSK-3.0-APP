/// <reference types="jest" />

import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  JOB_NAMES,
  JobQueuePort,
} from '../src/infrastructure/jobs/job-queue.port';
import { InMemoryJobQueue } from '../src/infrastructure/jobs/in-memory-job-queue.adapter';
import { InMemoryMailerAdapter } from '../src/infrastructure/mail/in-memory-mailer.adapter';
import { AnonymizeAccountJob } from '../src/modules/user/jobs/anonymize-account.job';
import { SendAccountDeletionScheduledJob } from '../src/modules/user/jobs/send-account-deletion-scheduled.job';
import { UserService } from '../src/modules/user/user.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

type EnvelopeResponse<T> = {
  success: boolean;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
  };
};

type DeletionResponse = {
  requestId: number;
  scheduledAt: string;
};

describe('Account Deletion E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let inMemoryQueue: InMemoryJobQueue;
  let inMemoryMailer: InMemoryMailerAdapter;
  let anonymizeHandler: AnonymizeAccountJob;
  let mailHandler: SendAccountDeletionScheduledJob;
  let userService: UserService;

  const prefix = `e2e_del_${Date.now()}`;
  const password = 'Password123!';
  const emailFor = (label: string) => `${prefix}_${label}@example.com`;
  const http = () => request(app.getHttpServer());

  const registerUser = async (
    label: string,
  ): Promise<{ token: string; userId: number; email: string }> => {
    const email = emailFor(label);
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password, name: `User ${label}` })
      .expect(HttpStatus.CREATED);

    const envelope = res.body as EnvelopeResponse<{ accessToken: string }>;
    const token = envelope.data.accessToken;
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });

    return { token, userId: user.id, email };
  };

  beforeAll(async () => {
    assertDisposableTestDatabase();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );

    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    userService = app.get(UserService);

    const queuePort = app.get<JobQueuePort>(JobQueuePort);
    expect(queuePort).toBeInstanceOf(InMemoryJobQueue);
    inMemoryQueue = queuePort as InMemoryJobQueue;

    inMemoryMailer = new InMemoryMailerAdapter();
    const config = app.get(ConfigService);
    anonymizeHandler = new AnonymizeAccountJob(null, prisma, config);
    mailHandler = new SendAccountDeletionScheduledJob(
      null,
      prisma,
      inMemoryMailer,
      config,
    );
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    inMemoryQueue.clear();
    inMemoryMailer.clear();
  });

  it('P1: wrong password returns 400 INVALID_PASSWORD and database remains unchanged', async () => {
    const { token, userId } = await registerUser('p1');

    const res = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'WrongPassword456!' })
      .expect(HttpStatus.BAD_REQUEST);

    expect(res.body.error.code).toBe('INVALID_PASSWORD');

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(user.status).toBe('active');
    expect(user.deletedAt).toBeNull();

    const requestCount = await prisma.accountDeletionRequest.count({
      where: { userId },
    });
    expect(requestCount).toBe(0);
  });

  it('P2 & P3: correct password returns 202, revokes session, sets deletion_pending, and enqueues 2 jobs', async () => {
    const { token, userId } = await registerUser('p2');

    const res = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${token}`)
      .send({ password, reason: 'Temporary break' })
      .expect(HttpStatus.ACCEPTED);

    const envelope = res.body as EnvelopeResponse<DeletionResponse>;
    expect(envelope.data.requestId).toBeGreaterThan(0);
    expect(envelope.data.scheduledAt).toBeDefined();

    const { requestId, scheduledAt } = envelope.data;

    // Previous access token is revoked immediately
    await http()
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(HttpStatus.UNAUTHORIZED);

    // Database reflects deletion_pending and deletedAt set
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(user.status).toBe('deletion_pending');
    expect(user.deletedAt).not.toBeNull();

    // All active sessions are revoked
    const activeSessions = await prisma.userSession.count({
      where: { userId, revokedAt: null },
    });
    expect(activeSessions).toBe(0);

    // P3: exactly 2 jobs enqueued
    const anonJobs = inMemoryQueue.getJobsByName(JOB_NAMES.ANONYMIZE_ACCOUNT);
    expect(anonJobs.length).toBe(1);
    expect(anonJobs[0].data).toEqual({ requestId });
    expect(anonJobs[0].options?.singletonKey).toBe(`anonymize:${requestId}`);
    expect(anonJobs[0].options?.startAfter).toBeDefined();

    const scheduledDate = new Date(scheduledAt).getTime();
    const jobStartDate = anonJobs[0].options?.startAfter
      ? new Date(anonJobs[0].options.startAfter).getTime()
      : 0;
    expect(Math.abs(jobStartDate - scheduledDate)).toBeLessThanOrEqual(1000);

    const mailJobs = inMemoryQueue.getJobsByName(
      JOB_NAMES.SEND_ACCOUNT_DELETION_SCHEDULED,
    );
    expect(mailJobs.length).toBe(1);
    expect(mailJobs[0].data).toEqual({ requestId });
    expect(mailJobs[0].options?.singletonKey).toBe(
      `deletion-mail:${requestId}`,
    );

    const mailProcessed = await mailHandler.process({ requestId });
    expect(mailProcessed).toBe(true);
  });

  it('P4: idempotent when duplicate requests submitted in parallel', async () => {
    const { userId } = await registerUser('p4');

    const [res1, res2] = await Promise.all([
      userService.requestAccountDeletion(userId, { password }),
      userService.requestAccountDeletion(userId, { password }),
    ]);

    expect(res1.requestId).toBe(res2.requestId);

    const count = await prisma.accountDeletionRequest.count({
      where: { userId },
    });
    expect(count).toBe(1);
  });

  it('P5: login during grace period cancels deletion, reactivates account, and anonymize handler skips', async () => {
    const { token, userId, email } = await registerUser('p5');

    const delRes = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${token}`)
      .send({ password })
      .expect(HttpStatus.ACCEPTED);

    const envelope = delRes.body as EnvelopeResponse<DeletionResponse>;
    const requestId = envelope.data.requestId;

    // Login with correct password during grace period
    const loginRes = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(HttpStatus.CREATED);

    const loginEnvelope = loginRes.body as EnvelopeResponse<{
      accessToken: string;
    }>;
    expect(loginEnvelope.data.accessToken).toBeDefined();

    // Verify account reactivated
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(user.status).toBe('active');
    expect(user.deletedAt).toBeNull();

    // Verify request cancelled
    const requestRow = await prisma.accountDeletionRequest.findUniqueOrThrow({
      where: { id: requestId },
    });
    expect(requestRow.status).toBe('cancelled');
    expect(requestRow.cancelledAt).not.toBeNull();

    // Running anonymize handler later does nothing
    const processResult = await anonymizeHandler.process({ requestId });
    expect(processResult).toBe(true);

    const userAfter = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(userAfter.status).toBe('active');
    expect(userAfter.email).toBe(email);
  });

  it('P6: H.7 decoy timing protection; wrong password or inactive account returns 401', async () => {
    // 1. Wrong password during grace period -> 401
    const { token, email } = await registerUser('p6_pending');
    const delRes = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${token}`)
      .send({ password })
      .expect(HttpStatus.ACCEPTED);

    const reqId = (delRes.body as EnvelopeResponse<DeletionResponse>).data
      .requestId;

    await http()
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassword789!' })
      .expect(HttpStatus.UNAUTHORIZED);

    const reqStillPending =
      await prisma.accountDeletionRequest.findUniqueOrThrow({
        where: { id: reqId },
      });
    expect(reqStillPending.status).toBe('requested');

    // 2. Suspended account -> 401
    const { email: suspEmail, userId: suspUserId } =
      await registerUser('p6_susp');
    await prisma.user.update({
      where: { id: suspUserId },
      data: { status: 'suspended' },
    });

    await http()
      .post('/api/v1/auth/login')
      .send({ email: suspEmail, password })
      .expect(HttpStatus.UNAUTHORIZED);

    // 3. Anonymized account -> 401
    const { email: anonEmail, userId: anonUserId } =
      await registerUser('p6_anon');
    await prisma.user.update({
      where: { id: anonUserId },
      data: { status: 'anonymized' },
    });

    await http()
      .post('/api/v1/auth/login')
      .send({ email: anonEmail, password })
      .expect(HttpStatus.UNAUTHORIZED);

    // 4. Expired deletion_pending -> 401
    const { token: expToken, email: expEmail } = await registerUser('p6_exp');
    const expDelRes = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${expToken}`)
      .send({ password })
      .expect(HttpStatus.ACCEPTED);

    const expReqId = (expDelRes.body as EnvelopeResponse<DeletionResponse>).data
      .requestId;

    // Shift scheduledAt to the past via raw SQL
    await prisma.$executeRawUnsafe(
      `UPDATE "AccountDeletionRequest" SET "scheduledAt" = CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE id = $1`,
      expReqId,
    );

    await http()
      .post('/api/v1/auth/login')
      .send({ email: expEmail, password })
      .expect(HttpStatus.UNAUTHORIZED);

    const expReqStillPending =
      await prisma.accountDeletionRequest.findUniqueOrThrow({
        where: { id: expReqId },
      });
    expect(expReqStillPending.status).toBe('requested');
  });

  it('P6b (M1.7d): login never cancels an admin-initiated request and keeps the H.7 decoy', async () => {
    const label = 'p6b_admin_request';
    const email = emailFor(label);
    const { userId } = await registerUser(label);

    const scheduledAt = new Date(Date.now() + 7 * 86_400_000);
    const adminRequest = await prisma.accountDeletionRequest.create({
      data: {
        userId,
        status: 'requested',
        initiatedBy: 'admin',
        reason: 'under_age',
        verifiedAt: new Date(),
        scheduledAt,
      },
    });
    await prisma.user.update({
      where: { id: userId },
      data: { status: 'deletion_pending', deletedAt: new Date() },
    });
    await prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // Baseline: an unknown email also runs the decoy verification.
    const unknownStart = process.hrtime.bigint();
    await http()
      .post('/api/v1/auth/login')
      .send({ email: `${prefix}_no_such_account@example.com`, password })
      .expect(HttpStatus.UNAUTHORIZED);
    const unknownMs = Number(process.hrtime.bigint() - unknownStart) / 1e6;

    const start = process.hrtime.bigint();
    await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(HttpStatus.UNAUTHORIZED);
    const adminRequestMs = Number(process.hrtime.bigint() - start) / 1e6;

    // H.7: the 401 costs a full decoy verification, so it cannot be an order
    // of magnitude cheaper than the unknown-email path.
    expect(adminRequestMs).toBeGreaterThan(unknownMs * 0.2);

    const after = await prisma.accountDeletionRequest.findUniqueOrThrow({
      where: { id: adminRequest.id },
    });
    expect(after.status).toBe('requested');
    expect(after.initiatedBy).toBe('admin');
    expect(after.cancelledAt).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'account.deletion_cancelled',
          targetId: String(userId),
        },
      }),
    ).toBe(0);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(user.status).toBe('deletion_pending');
    expect(user.deletedAt).not.toBeNull();
  });

  it('P7, P8, P9, P10: full anonymization, idempotency, email release, and zero PII', async () => {
    const { token, userId, email } = await registerUser('p7_full');

    // Add profile and historical consent
    await prisma.userProfile.create({
      data: {
        userId,
        displayName: 'Learner One',
        locale: 'vi-VN',
        timezone: 'Asia/Ho_Chi_Minh',
        reminderDeviceSeenAt: new Date(),
      },
    });

    await prisma.consent.create({
      data: {
        userId,
        type: 'terms',
        consentVersion: '1.0',
        policyVersion: '1.0',
        channel: 'signup',
      },
    });

    const delRes = await http()
      .post('/api/v1/users/me/deletion-request')
      .set('Authorization', `Bearer ${token}`)
      .send({ password, reason: 'Confidential personal reason' })
      .expect(HttpStatus.ACCEPTED);

    const requestId = (delRes.body as EnvelopeResponse<DeletionResponse>).data
      .requestId;

    // Shift scheduledAt to past
    await prisma.$executeRawUnsafe(
      `UPDATE "AccountDeletionRequest" SET "scheduledAt" = CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE id = $1`,
      requestId,
    );

    // Run anonymization handler (P7)
    const processed = await anonymizeHandler.process({ requestId });
    expect(processed).toBe(true);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(user.email).toBe(`deleted+${userId}@anonymized.invalid`);
    expect(user.name).toBeNull();
    expect(user.status).toBe('anonymized');

    const profile = await prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    expect(profile.displayName).toBeNull();
    expect(profile.avatarUrl).toBeNull();
    // M7.3 (Q485): the "app reminds" stamp goes with the account.
    expect(profile.reminderDeviceSeenAt).toBeNull();
    expect(profile.locale).toBe('vi-VN');
    expect(profile.timezone).toBe('Asia/Ho_Chi_Minh');

    const sessions = await prisma.userSession.count({ where: { userId } });
    expect(sessions).toBe(0);

    const resetTokens = await prisma.passwordResetToken.count({
      where: { userId },
    });
    expect(resetTokens).toBe(0);

    const verifTokens = await prisma.emailVerificationToken.count({
      where: { userId },
    });
    expect(verifTokens).toBe(0);

    const reqRow = await prisma.accountDeletionRequest.findUniqueOrThrow({
      where: { id: requestId },
    });
    expect(reqRow.status).toBe('completed');
    expect(reqRow.reason).toBeNull();
    expect(reqRow.completedAt).not.toBeNull();

    // Historical consent record retained
    const consentCount = await prisma.consent.count({ where: { userId } });
    expect(consentCount).toBe(1);

    // P8: handler is idempotent on rerun
    const rerun = await anonymizeHandler.process({ requestId });
    expect(rerun).toBe(true);

    const userAfterRerun = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(userAfterRerun.email).toBe(`deleted+${userId}@anonymized.invalid`);

    // P9: original email is released and can register again with a new user ID
    const reRegRes = await http()
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Re-registered User' })
      .expect(HttpStatus.CREATED);

    const newUserId = (
      reRegRes.body as EnvelopeResponse<{ user: { id: number } }>
    ).data.user.id;
    expect(newUserId).not.toBe(userId);

    // P10: AuditLog contains zero PII (no email, no reason, no password)
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        actorId: userId,
        targetType: 'User',
      },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(2);

    for (const log of auditLogs) {
      const beforeStr = JSON.stringify(log.beforeSummary);
      const afterStr = JSON.stringify(log.afterSummary);
      expect(beforeStr).not.toContain(email);
      expect(beforeStr).not.toContain('Confidential personal reason');
      expect(beforeStr).not.toContain(password);
      expect(afterStr).not.toContain(email);
      expect(afterStr).not.toContain('Confidential personal reason');
      expect(afterStr).not.toContain(password);
    }
  });
  describe('M1.7c-H1: the last active admin cannot delete their own account (M5.3)', () => {
    const requestDeletion = (token: string) =>
      http()
        .post('/api/v1/users/me/deletion-request')
        .set('Authorization', `Bearer ${token}`)
        .send({ password });

    const registerAdmin = async (label: string) => {
      const user = await registerUser(label);
      await prisma.user.update({
        where: { id: user.userId },
        data: { role: 'admin' },
      });
      return user;
    };

    /**
     * Other suites leave admins behind: demote every active admin except
     * `keep` for the duration of `run`, then restore them.
     */
    const withOnlyAdmins = async (
      keep: number[],
      run: () => Promise<void>,
    ): Promise<void> => {
      const others = await prisma.user.findMany({
        where: { role: 'admin', id: { notIn: keep } },
        select: { id: true },
      });
      const otherIds = others.map((row) => row.id);
      await prisma.user.updateMany({
        where: { id: { in: otherIds } },
        data: { role: 'user' },
      });
      try {
        await run();
      } finally {
        await prisma.user.updateMany({
          where: { id: { in: otherIds } },
          data: { role: 'admin' },
        });
      }
    };

    it('refuses the only active admin with 409 and keeps the account and session', async () => {
      const admin = await registerAdmin('h1_sole');
      await withOnlyAdmins([admin.userId], async () => {
        const res = await requestDeletion(admin.token).expect(
          HttpStatus.CONFLICT,
        );
        expect(res.body.error.code).toBe('LAST_ADMIN_REQUIRED');

        const user = await prisma.user.findUniqueOrThrow({
          where: { id: admin.userId },
        });
        expect(user.status).toBe('active');
        expect(
          await prisma.accountDeletionRequest.count({
            where: { userId: admin.userId },
          }),
        ).toBe(0);
        expect(
          await prisma.userSession.count({ where: { userId: admin.userId } }),
        ).toBeGreaterThan(0);
        expect(
          inMemoryQueue.getJobsByName(JOB_NAMES.ANONYMIZE_ACCOUNT),
        ).toHaveLength(0);
        await http()
          .get('/api/v1/users/me')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(HttpStatus.OK);
      });
    });

    it('lets an admin delete their account while another active admin remains', async () => {
      const leaving = await registerAdmin('h1_leaving');
      const staying = await registerAdmin('h1_staying');
      await withOnlyAdmins([leaving.userId, staying.userId], async () => {
        await requestDeletion(leaving.token).expect(HttpStatus.ACCEPTED);
        const user = await prisma.user.findUniqueOrThrow({
          where: { id: leaving.userId },
        });
        expect(user.status).toBe('deletion_pending');
      });
    });

    it('still lets a learner delete their account when only one admin exists', async () => {
      const admin = await registerAdmin('h1_lone_admin');
      const learner = await registerUser('h1_learner');
      await withOnlyAdmins([admin.userId], async () => {
        await requestDeletion(learner.token).expect(HttpStatus.ACCEPTED);
      });
    });

    it('the anonymize job keeps a pending admin who became the last admin meanwhile', async () => {
      const leaving = await registerAdmin('h1_job_leaving');
      const other = await registerAdmin('h1_job_other');
      await withOnlyAdmins([leaving.userId, other.userId], async () => {
        const res = await requestDeletion(leaving.token).expect(
          HttpStatus.ACCEPTED,
        );
        const { requestId } = (res.body as EnvelopeResponse<DeletionResponse>)
          .data;
        // The other admin is demoted during the grace period (not through the
        // guarded admin API) and the request falls due.
        await prisma.user.update({
          where: { id: other.userId },
          data: { role: 'user' },
        });
        await prisma.accountDeletionRequest.update({
          where: { id: requestId },
          data: { scheduledAt: new Date(Date.now() - 1000) },
        });
        try {
          await expect(anonymizeHandler.process({ requestId })).resolves.toBe(
            false,
          );
          const user = await prisma.user.findUniqueOrThrow({
            where: { id: leaving.userId },
          });
          expect(user.status).toBe('deletion_pending');
          expect(user.email).toBe(leaving.email);
          const pending = await prisma.accountDeletionRequest.findUniqueOrThrow(
            { where: { id: requestId } },
          );
          expect(pending.status).toBe('requested');
          expect(
            await prisma.auditLog.count({
              where: {
                action: 'account.anonymize_blocked_last_admin',
                targetId: String(leaving.userId),
              },
            }),
          ).toBe(1);
        } finally {
          await prisma.user.update({
            where: { id: other.userId },
            data: { role: 'admin' },
          });
        }
      });
    });

    it('lets exactly one of the last two admins delete their account when both ask at once', async () => {
      const first = await registerAdmin('h1_race_a');
      const second = await registerAdmin('h1_race_b');
      await withOnlyAdmins([first.userId, second.userId], async () => {
        const responses = await Promise.all([
          requestDeletion(first.token),
          requestDeletion(second.token),
        ]);

        expect(responses.map((res) => res.status).sort()).toEqual([202, 409]);
        const refused = responses.find((res) => res.status === 409);
        expect(refused?.body.error.code).toBe('LAST_ADMIN_REQUIRED');
        expect(
          await prisma.accountDeletionRequest.count({
            where: { userId: { in: [first.userId, second.userId] } },
          }),
        ).toBe(1);
        expect(
          await prisma.user.count({
            where: {
              id: { in: [first.userId, second.userId] },
              role: 'admin',
              status: 'active',
            },
          }),
        ).toBe(1);
      });
    });
  });
});
