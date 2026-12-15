/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  OBJECT_STORAGE,
  ObjectStoragePort,
} from '../src/infrastructure/storage/object-storage.port';
import { AnonymizeAccountJob } from '../src/modules/user/jobs/anonymize-account.job';
import {
  DataExportJob,
  EXPORT_COVERAGE,
} from '../src/modules/user/jobs/data-export.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * GĐ4-CLOSE M1.E: one learner with rows in every table of
 * docs/legal/data-inventory.md. The downloaded export holds all of them; after
 * the deletion worker, personal tables are empty and history is kept, unchanged,
 * without email or name (ADR-001). Adding a user table without a fixture here
 * fails the first test.
 */

/** Rows of one user, per model: through which parent a child table reaches them. */
const PARENT: Record<string, [table: string, key: string]> = {
  LearningPlanItem: ['LearningPlan', 'learningPlanId'],
  ReviewEvent: ['ReviewCard', 'cardId'],
  ExamAnswer: ['ExamAttempt', 'attemptId'],
  ExamAttemptEvent: ['ExamAttempt', 'attemptId'],
  ExamAttemptSnapshot: ['ExamAttempt', 'attemptId'],
  ResultSkillScore: ['Result', 'resultId'],
  AiMessage: ['AiConversation', 'conversationId'],
  ContentReportAppeal: ['ContentReport', 'reportId'],
};
const DELETED = [
  'UserSession',
  'PasswordResetToken',
  'EmailVerificationToken',
  'AuthIdentity',
  'OAuthLoginState',
  'AiChatAccess',
  'AiConversation',
  'AiMessage',
  'AiFeedback',
  'AiTurn',
  'AiUsageDay',
];
/** ADR-001: rewritten by the worker, everything else is kept byte for byte. */
const REWRITTEN = [
  'User',
  'UserProfile',
  'AccountDeletionRequest',
  'AuditLog',
  'ContentReport',
  'ContentReportAppeal',
];
/** Where each exported table is in the file: a missing SELECT is a red test. */
const EXPORT_KEY: Record<string, string> = {
  User: 'user',
  UserProfile: 'profile',
  UserSession: 'sessions',
  UserGoal: 'goals',
  PlacementAttempt: 'placementAttempts',
  LearningPlan: 'learningPlans',
  LearningPlanItem: 'learningPlans.0.items',
  Consent: 'consents',
  DataExportJob: 'dataExportJobs',
  AccountDeletionRequest: 'accountDeletionRequests',
  LessonExerciseAttempt: 'lessonExerciseAttempts',
  Progress: 'progresses',
  UserTopicProgress: 'topicProgresses',
  CourseEnrollment: 'courseEnrollments',
  StudyReminderDispatch: 'studyReminders',
  AuthIdentity: 'authIdentities',
  LearningEvent: 'learningEvents',
  UserWord: 'userWords',
  UserWordProgress: 'wordProgresses',
  ReviewCard: 'reviewCards',
  ReviewEvent: 'reviewCards.0.events',
  ReviewSession: 'reviewSessions',
  ReviewPreference: 'reviewPreference',
  PronunciationAttempt: 'pronunciationAttempts',
  ExamAttempt: 'examAttempts',
  ExamAnswer: 'examAttempts.0.answers',
  ExamAttemptEvent: 'examAttempts.0.events',
  Result: 'results',
  ResultSkillScore: 'results.0.skillScores',
  AuditLog: 'auditLogs',
  AiChatAccess: 'aiChat.access',
  AiConversation: 'aiChat.conversations',
  AiMessage: 'aiChat.conversations.0.messages',
  AiFeedback: 'aiChat.conversations.0.messages.0.feedback',
  AiTurn: 'aiChat.turns',
  AiUsageDay: 'aiChat.usageDays',
  ContentReport: 'contentReports',
  ContentReportAppeal: 'contentReports.0.appeal',
};

describe('privacy evidence: export and deletion over every user table (M1.E) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userId: number;
  let token: string;
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const email = `evidence-${stamp}@example.com`;
  const name = `Người Chứng ${stamp}`;
  const password = 'StrongPassword123!';
  const http = () => request(app.getHttpServer());
  const personalTables = [
    ...EXPORT_COVERAGE.included,
    'PasswordResetToken',
    'EmailVerificationToken',
    'OAuthLoginState',
    'ExamAttemptSnapshot',
  ];

  /** Every row of `table` that belongs to the learner, as JSON. */
  const rowsOf = async (table: string): Promise<unknown[]> => {
    const parent = PARENT[table];
    const owner =
      table === 'User'
        ? Prisma.sql`t.id = ${userId}`
        : table === 'AuditLog'
          ? Prisma.sql`t."actorId" = ${userId}`
          : table === 'AiFeedback'
            ? Prisma.sql`t."messageId" IN (SELECT m.id FROM "AiMessage" m JOIN "AiConversation" c ON c.id = m."conversationId" WHERE c."userId" = ${userId})`
            : parent
              ? Prisma.sql`t.${Prisma.raw(`"${parent[1]}"`)} IN (SELECT id FROM ${Prisma.raw(`"${parent[0]}"`)} WHERE "userId" = ${userId})`
              : Prisma.sql`t."userId" = ${userId}`;
    const rows = await prisma.$queryRaw<{ row: unknown }[]>(
      Prisma.sql`SELECT to_jsonb(t) AS row FROM ${Prisma.raw(`"${table}"`)} t WHERE ${owner} ORDER BY to_jsonb(t)::text`,
    );
    return rows.map(({ row }) => row);
  };
  const snapshot = async () =>
    Object.fromEntries(
      await Promise.all(
        personalTables.map(
          async (table) => [table, await rowsOf(table)] as const,
        ),
      ),
    );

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
    const registered = await http()
      .post('/api/v1/auth/register')
      .send({ email, password, name })
      .expect(201);
    userId = registered.body.data.user.id as number;
    token = registered.body.data.accessToken as string;
    await seedEveryTable();
  });

  afterAll(() => app?.close());

  async function seedEveryTable() {
    const now = new Date();
    const day = new Date('2026-12-12');
    const soon = new Date(now.getTime() + 3_600_000);
    const published = { status: 'published' as const, publishedAt: now };
    const level = await prisma.level.upsert({
      where: { code: 'HSK1' },
      update: {},
      create: {
        name: 'HSK 1',
        code: 'HSK1',
        orderIndex: 1,
        minBand: 1,
        maxBand: 1,
        ...published,
      },
    });
    // Drafts: content other suites never list.
    const lesson = await prisma.lesson.create({
      data: {
        levelId: level.id,
        title: 'Evidence',
        slug: `evidence-${stamp}`,
        orderIndex: 700_000 + Math.floor(Math.random() * 100_000),
      },
    });
    const topic = await prisma.topic.create({
      data: { lessonId: lesson.id, title: 'E', content: [], orderIndex: 1 },
    });
    const exercise = await prisma.lessonExercise.create({
      data: {
        lessonId: lesson.id,
        topicId: topic.id,
        type: 'mcq',
        prompt: 'Evidence?',
        content: { options: [{ id: 'a', text: '一' }] },
        answer: { optionId: 'a' },
        orderIndex: 1,
      },
    });
    const word = await prisma.word.create({
      data: {
        hanzi: `证${stamp.slice(-6)}`,
        pinyin: 'zheng',
        pinyinNormalized: 'zheng',
      },
    });
    const practice = await prisma.pronunciationPractice.create({
      data: {
        lessonId: lesson.id,
        wordId: word.id,
        targetType: 'word',
        targetText: word.hanzi,
        orderIndex: 1,
      },
    });
    const test = await prisma.test.create({
      data: {
        levelId: level.id,
        title: 'Evidence',
        slug: `evidence-test-${stamp}`,
        duration: 3600,
      },
    });
    const course = await prisma.course.create({
      data: {
        code: `EVIDENCE_${stamp}`.slice(0, 40),
        kind: 'specialty',
        title: 'Evidence',
        orderIndex: 700_000 + Math.floor(Math.random() * 100_000),
      },
    });

    await prisma.userProfile.upsert({
      where: { userId },
      update: { displayName: name },
      create: {
        userId,
        displayName: name,
        locale: 'vi-VN',
        timezone: 'Asia/Ho_Chi_Minh',
      },
    });
    const user = { userId };
    const seconds = { timeSpentSeconds: 5 };
    await prisma.passwordResetToken.create({
      data: {
        ...user,
        tokenHash: `reset-${stamp}`,
        expiresAt: soon,
        usedAt: soon,
      },
    });
    await prisma.emailVerificationToken.create({
      data: {
        ...user,
        tokenHash: `verify-${stamp}`,
        expiresAt: soon,
        usedAt: soon,
      },
    });
    await prisma.authIdentity.create({
      data: {
        ...user,
        provider: 'google',
        subject: `google-sub-${stamp}`,
        providerVerifiedEmail: true,
      },
    });
    await prisma.oAuthLoginState.create({
      data: {
        ...user,
        provider: 'google',
        intent: 'signin',
        client: 'mobile',
        stateHash: stamp.padStart(64, 'a'),
        bindingHash: 'b'.repeat(64),
        codeVerifier: 'v',
        nonce: 'n',
        expiresAt: soon,
        identityEmail: email,
      },
    });
    await prisma.userGoal.create({
      data: {
        ...user,
        targetLevelId: level.id,
        dailyMinutes: 15,
        startDate: day,
      },
    });
    await prisma.studyReminderDispatch.create({
      data: {
        ...user,
        localDate: day,
        channel: 'email',
        sentAt: now,
        optOutTokenHash: stamp.padStart(64, 'e'),
      },
    });
    await prisma.placementAttempt.create({
      data: {
        ...user,
        status: 'completed',
        score: 3,
        detailSnapshot: { answers: [] },
        recommendedLevelId: level.id,
        recommendedBand: 1,
        completedAt: soon,
      },
    });
    // Not finished: the snapshot holds the answer key (Q378).
    for (const status of ['in_progress', 'abandoned'] as const) {
      await prisma.placementAttempt.create({
        data: {
          ...user,
          status,
          score: 0,
          detailSnapshot: {
            items: [{ correctAnswer: `key-${status}-${stamp}` }],
          },
          recommendedLevelId: level.id,
        },
      });
    }
    await prisma.learningPlan.create({
      data: {
        ...user,
        targetLevelId: level.id,
        startDate: day,
        items: { create: { lessonId: lesson.id, orderIndex: 1 } },
      },
    });
    await prisma.consent.create({
      data: {
        ...user,
        type: 'terms',
        consentVersion: '1.0',
        policyVersion: '1.0',
        channel: 'signup',
      },
    });
    const attempt = await prisma.lessonExerciseAttempt.create({
      data: {
        ...user,
        exerciseId: exercise.id,
        attemptNumber: 1,
        answer: { optionId: 'a' },
        contentSnapshot: { prompt: 'Evidence?' },
        isCorrect: true,
        score: 100,
        submittedAt: now,
      },
    });
    await prisma.progress.create({
      data: { ...user, lessonId: lesson.id, status: 'learning', ...seconds },
    });
    await prisma.userTopicProgress.create({
      data: { ...user, topicId: topic.id, status: 'learning', ...seconds },
    });
    await prisma.courseEnrollment.create({
      data: { ...user, courseId: course.id },
    });
    await prisma.learningEvent.create({
      data: {
        ...user,
        type: 'exercise_submitted',
        lessonId: lesson.id,
        topicId: topic.id,
        exerciseId: exercise.id,
        attemptId: attempt.id,
        idempotencyKey: `evidence-${stamp}`,
        metadata: { score: 100 },
      },
    });
    await prisma.userWord.create({ data: { ...user, wordId: word.id } });
    await prisma.userWordProgress.create({
      data: { ...user, wordId: word.id, status: 'learning' },
    });
    await prisma.reviewPreference.create({ data: user });
    const session = await prisma.reviewSession.create({
      data: { ...user, mode: 'due', plannedCount: 1 },
    });
    await prisma.reviewCard.create({
      data: {
        ...user,
        wordId: word.id,
        events: {
          create: {
            sessionId: session.id,
            grade: 'good',
            previousState: 'new',
            nextState: 'learning',
            previousDueAt: now,
            nextDueAt: soon,
            previousIntervalDays: 0,
            nextIntervalDays: 1,
            previousEaseFactor: 2.5,
            nextEaseFactor: 2.5,
            idempotencyKey: `evidence-${stamp}`,
          },
        },
      },
    });
    await prisma.pronunciationAttempt.create({
      data: {
        ...user,
        practiceId: practice.id,
        score: 80,
        detailJson: { syllables: [{ expected: 1, heard: 1 }] },
      },
    });
    const exam = await prisma.examAttempt.create({
      data: {
        ...user,
        testId: test.id,
        status: 'in_progress',
        expiresAt: soon,
        remainingSeconds: 3600,
        scoringVersion: 'v1',
        idempotencyKey: `evidence-${stamp}`,
        snapshot: {
          create: {
            testVersion: 1,
            snapshotVersion: 1,
            contentHash: 'c'.repeat(64),
            payload: { sections: [] },
          },
        },
        answers: {
          create: { snapshotQuestionKey: 'q1', answer: { selected: 'A' } },
        },
        events: {
          create: { type: 'started', idempotencyKey: `evidence-${stamp}` },
        },
      },
    });
    await prisma.examAttempt.update({
      where: { id: exam.id },
      data: { status: 'submitted', submittedAt: now, score: 70, maxScore: 100 },
    });
    await prisma.result.create({
      data: {
        ...user,
        testId: test.id,
        attemptId: exam.id,
        score: 70,
        maxScore: 100,
        passed: true,
        detailJson: {},
        skillScores: { create: { skill: 'reading', score: 70, total: 100 } },
      },
    });
    const admin = await prisma.user.create({
      data: {
        email: `evidence-admin-${stamp}@example.com`,
        password: 'unusable',
      },
    });
    await prisma.aiChatAccess.create({
      data: { ...user, kind: 'internal_test', grantedById: admin.id },
    });
    const conversation = await prisma.aiConversation.create({
      data: { ...user, kind: 'roleplay', scenario: 'Gọi món ở quán' },
    });
    const message = await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'model',
        text: `Trả lời ${stamp}`,
      },
    });
    await prisma.aiFeedback.create({
      data: {
        messageId: message.id,
        rating: 'unclear',
        note: 'Chưa hiểu',
        questionText: 'hỏi',
        answerText: 'đáp',
      },
    });
    await prisma.aiTurn.create({
      data: {
        ...user,
        clientEventId: `evidence-${stamp}`,
        requestHash: 'd'.repeat(64),
        messageId: message.id,
        status: 'answered',
        day,
      },
    });
    await prisma.aiUsageDay.create({ data: { ...user, day, used: 1 } });
    const closedReport = {
      status: 'rejected' as const,
      outcome: 'not_an_error' as const,
      reply: 'Nghĩa này đúng.',
      firstResponseDueAt: now,
      resolveDueAt: now,
      closedAt: now,
      handledById: admin.id,
    };
    await prisma.contentReport.create({
      data: {
        ...user,
        targetType: 'word',
        targetId: word.id,
        contentVersion: 0,
        targetLabel: word.hanzi,
        category: 'wrong_meaning',
        description: `Mô tả riêng ${stamp}`,
        ...closedReport,
        appeal: {
          create: { reason: `Khiếu nại riêng ${stamp}`, ...closedReport },
        },
      },
    });
    // A past request the learner took back, with words of their own.
    await prisma.accountDeletionRequest.create({
      data: {
        ...user,
        status: 'cancelled',
        reason: `Lý do riêng ${stamp}`,
        scheduledAt: soon,
        cancelledAt: now,
      },
    });
    await prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'account.deletion_cancelled',
        targetType: 'User',
        targetId: String(userId),
      },
    });
  }

  it('the download holds the rows of every included table and no secret', async () => {
    const created = await http()
      .post('/api/v1/users/me/data-exports')
      .auth(token, { type: 'bearer' })
      .expect(202);
    const exportId = created.body.data.exportId as number;

    const empty = Object.entries(await snapshot())
      .filter(([, rows]) => rows.length === 0)
      .map(([table]) => table);
    expect(empty).toEqual([]);

    await new DataExportJob(
      null,
      prisma,
      app.get<ObjectStoragePort>(OBJECT_STORAGE),
    ).process({ exportId });
    const file = await http()
      .get(`/api/v1/users/me/data-exports/${exportId}/download`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const data = JSON.parse(file.text) as Record<string, unknown>;

    expect(data.user).toMatchObject({
      id: userId,
      email,
      name,
      status: 'active',
    });
    expect(data.user).toHaveProperty('lastLoginAt');
    expect(data.profile).toMatchObject({ displayName: name });
    expect(data.reviewPreference).not.toBeNull();
    expect(Object.keys(EXPORT_KEY).sort()).toEqual(
      [...EXPORT_COVERAGE.included].sort(),
    );
    const at = (path: string): unknown =>
      path
        .split('.')
        .reduce<unknown>(
          (value, key) => (value as Record<string, unknown> | undefined)?.[key],
          data,
        );
    const absent = Object.entries(EXPORT_KEY).filter(([, path]) => {
      const value = at(path);
      return !value || (Array.isArray(value) && value.length === 0);
    });
    expect(absent).toEqual([]);
    const one = {
      sessions: {},
      goals: { dailyMinutes: 15 },
      placementAttempts: {
        status: 'completed',
        score: 3,
        detailSnapshot: { answers: [] },
      },
      learningPlans: {
        status: 'active',
        items: [expect.objectContaining({ orderIndex: 1 })],
      },
      consents: { type: 'terms', channel: 'signup' },
      dataExportJobs: { id: exportId },
      accountDeletionRequests: {
        status: 'cancelled',
        initiatedBy: 'user',
        reason: `Lý do riêng ${stamp}`,
      },
      lessonExerciseAttempts: { score: 100, answer: { optionId: 'a' } },
      progresses: { status: 'learning' },
      topicProgresses: { status: 'learning' },
      courseEnrollments: { status: 'active' },
      studyReminders: { channel: 'email' },
      authIdentities: { provider: 'google' },
      learningEvents: { type: 'exercise_submitted', metadata: { score: 100 } },
      userWords: {},
      wordProgresses: { status: 'learning' },
      reviewCards: { events: [expect.objectContaining({ grade: 'good' })] },
      reviewSessions: { mode: 'due' },
      pronunciationAttempts: { score: 80 },
      examAttempts: {
        status: 'submitted',
        answers: [expect.objectContaining({ answer: { selected: 'A' } })],
        events: [expect.objectContaining({ type: 'started' })],
      },
      results: {
        score: 70,
        maxScore: 100,
        passed: true,
        skillScores: [expect.objectContaining({ skill: 'reading', score: 70 })],
      },
      auditLogs: {},
      contentReports: {
        category: 'wrong_meaning',
        description: `Mô tả riêng ${stamp}`,
        outcome: 'not_an_error',
        reply: 'Nghĩa này đúng.',
        appeal: expect.objectContaining({
          reason: `Khiếu nại riêng ${stamp}`,
          outcome: 'not_an_error',
        }),
      },
    };
    for (const [key, expected] of Object.entries(one)) {
      expect({ [key]: data[key] }).toEqual({
        [key]: expect.arrayContaining([expect.objectContaining(expected)]),
      });
    }
    expect(data.aiChat).toMatchObject({
      access: { kind: 'internal_test' },
      conversations: [
        {
          scenario: 'Gọi món ở quán',
          messages: [
            {
              text: `Trả lời ${stamp}`,
              feedback: { rating: 'unclear', note: 'Chưa hiểu' },
            },
          ],
        },
      ],
      turns: [{ status: 'answered' }],
      usageDays: [{ used: 1 }],
    });

    for (const secret of [
      `google-sub-${stamp}`,
      `reset-${stamp}`,
      `verify-${stamp}`,
      `key-in_progress-${stamp}`,
      `key-abandoned-${stamp}`,
      'tokenHash',
      stamp.padStart(64, 'e'),
      '$argon2',
      'codeVerifier',
      'handledBy',
    ]) {
      expect(file.text).not.toContain(secret);
    }
  });

  it('deletion empties the personal tables and keeps history unchanged, without email or name', async () => {
    const requested = await http()
      .post('/api/v1/users/me/deletion-request')
      .auth(token, { type: 'bearer' })
      .send({ password, reason: `Nghỉ học ${stamp}` })
      .expect(202);
    const requestId = requested.body.data.requestId as number;
    await prisma.$executeRaw`
      UPDATE "AccountDeletionRequest"
      SET "scheduledAt" = CURRENT_TIMESTAMP - INTERVAL '1 day'
      WHERE id = ${requestId}
    `;
    const before = await snapshot();
    await expect(
      new AnonymizeAccountJob(null, prisma, app.get(ConfigService)).process({
        requestId,
      }),
    ).resolves.toBe(true);
    const after = await snapshot();
    // What the request itself already removed would prove nothing about the worker.
    expect(DELETED.filter((table) => before[table].length === 0)).toEqual([]);

    for (const table of personalTables) {
      if (DELETED.includes(table)) {
        expect({ [table]: after[table] }).toEqual({ [table]: [] });
      } else if (!REWRITTEN.includes(table)) {
        expect({ [table]: after[table] }).toEqual({ [table]: before[table] });
        expect(after[table]).not.toHaveLength(0);
      }
    }
    expect(after.User).toEqual([
      expect.objectContaining({
        email: `deleted+${userId}@anonymized.invalid`,
        name: null,
        status: 'anonymized',
      }),
    ]);
    const hashOf = (rows: unknown[]) =>
      (rows as { password: string }[])[0].password;
    expect(hashOf(after.User)).not.toBe(hashOf(before.User));
    expect(after.AuditLog).toHaveLength(before.AuditLog.length + 1);
    expect(after.AuditLog).toEqual(expect.arrayContaining(before.AuditLog));
    expect(after.AuditLog).toContainEqual(
      expect.objectContaining({ action: 'account.anonymized' }),
    );
    expect(after.AccountDeletionRequest).toHaveLength(2);
    expect(
      (after.AccountDeletionRequest as { reason: unknown }[]).map(
        ({ reason }) => reason,
      ),
    ).toEqual([null, null]);
    // Q519: the learner's words go, everything else of the report stays.
    for (const [table, text] of [
      ['ContentReport', 'description'],
      ['ContentReportAppeal', 'reason'],
    ]) {
      const updated = { updatedAt: expect.any(String), [text]: null };
      expect(after[table]).toEqual(
        (before[table] as object[]).map((row) => ({ ...row, ...updated })),
      );
    }
    const left = JSON.stringify(after);
    for (const personal of [
      email,
      name,
      `google-sub-${stamp}`,
      `Nghỉ học ${stamp}`,
      `Lý do riêng ${stamp}`,
      `Mô tả riêng ${stamp}`,
      `Khiếu nại riêng ${stamp}`,
    ]) {
      expect(left).not.toContain(personal);
    }
    await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(401);
  });
});
