/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { LearningEventType, Prisma } from '@prisma/client';

import { p0ProductMetrics } from '../scripts/analytics/p0-product-metrics';
import { AdminDashboardService } from '../src/modules/admin-dashboard/admin-dashboard.service';
import { CmsAdminE2e } from './utils/cms-admin-e2e';

/**
 * M5.5 (Q495): admin dashboard. Dates far from every other suite's fixtures,
 * so the range numbers are exact; the "now" counts (content, stuck media) are
 * compared before and after the fixture, because the e2e DB is shared.
 *
 * Range 11..20 March (Asia/Ho_Chi_Minh), previous 1..10 March.
 */
/** A year per run: LearningEvent rows cannot be deleted afterwards. */
const YEAR = 2001 + Math.floor(Math.random() * 20);
const FROM = `${YEAR}-03-11`;
const TO = `${YEAR}-03-20`;
const URL = `/admin/dashboard?from=${FROM}&to=${TO}`;
const vn = (local: string) => new Date(`${local}+07:00`);

describe('Admin dashboard (M5.5) E2E', () => {
  const t = CmsAdminE2e.setup();
  let before: Dashboard;
  let data: Dashboard;
  const learners: number[] = [];

  type Dashboard = {
    range: Record<string, unknown>;
    learners: Record<string, number | null>;
    previousLearners: Record<string, number | null>;
    exams: { submissions: number; averageScore: number | null };
    previousExams: { submissions: number; averageScore: number | null };
    scoreDistribution: Array<{ bucket: string; count: number }>;
    skills: Array<Record<string, unknown>>;
    content: {
      words: Array<{ levelCode: string; total: number; missingVi: number }>;
      lessons: { draft: number; published: number };
      exercises: { draft: number; published: number };
      listeningQuestionsWithoutAudio: number;
      failedImports: number;
      failedSchedules: number;
    };
    operations: {
      stuckMedia: number;
      mediaCleanupRequired: number;
      failedJobs: Array<{ name: string; count: number }>;
      reminderEmails: Array<{ date: string; count: number }>;
      reminderOptOuts: number;
    };
    activity: Array<Record<string, unknown>>;
  };

  const load = async () =>
    (await t.admin('get', URL).expect(200)).body.data as Dashboard;

  async function learner(
    name: string | null,
    createdAt: Date,
    displayName?: string,
  ) {
    const user = await t.prisma.user.create({
      data: {
        email: `dash-${learners.length}-${t.suffix}@example.com`,
        name,
        password: 'not-a-real-hash',
        role: 'user',
        createdAt,
        ...(displayName ? { profile: { create: { displayName } } } : {}),
      },
      select: { id: true },
    });
    learners.push(user.id);
    return user.id;
  }

  beforeAll(async () => {
    const { prisma, suffix } = t;
    const level = await t.ensureLevel('HSK3');
    before = await load();

    const anh = await learner('Nguyễn Minh Anh', vn(`${YEAR}-03-12T08:00:00`));
    // Signed up in the previous period; display name wins over the account name.
    const ha = await learner('x', vn(`${YEAR}-03-05T08:00:00`), 'Hà');
    // An email as the name must never be shown.
    const noName = await learner('who@example.com', vn('2000-01-01T00:00:00'));

    // `Lesson.courseUnitId` comes from the HSK3 topic unit trigger.
    const lesson = async (status: 'draft' | 'published', n: number) =>
      prisma.lesson.create({
        data: {
          levelId: level.id,
          title: `Bài dash ${n} ${suffix}`,
          slug: `dash-${n}-${suffix}`,
          orderIndex: 900_000 + n + Math.floor(Math.random() * 90_000),
          status,
          publishedAt: status === 'published' ? new Date() : null,
        },
        select: { id: true },
      });
    const [lessonA, lessonB] = [
      await lesson('published', 1),
      await lesson('draft', 2),
    ];
    const event = (
      userId: number,
      type: LearningEventType,
      lessonId: number,
      occurredAt: Date,
    ) =>
      prisma.learningEvent.create({
        data: {
          userId,
          type,
          lessonId,
          occurredAt,
          idempotencyKey: randomUUID(),
        },
      });
    // First and last instant of the range (VN days) count, the next one does not.
    await event(
      anh,
      'lesson_started',
      lessonA.id,
      vn(`${YEAR}-03-11T00:00:00`),
    );
    await event(
      anh,
      'lesson_completed',
      lessonA.id,
      vn(`${YEAR}-03-20T23:59:59`),
    );
    await event(ha, 'lesson_started', lessonA.id, vn(`${YEAR}-03-12T09:00:00`));
    await event(
      ha,
      'lesson_completed',
      lessonA.id,
      vn(`${YEAR}-03-21T00:00:00`),
    );
    // Previous period.
    await event(ha, 'lesson_started', lessonB.id, vn(`${YEAR}-03-01T00:00:00`));
    await event(
      ha,
      'lesson_completed',
      lessonB.id,
      vn(`${YEAR}-03-10T23:00:00`),
    );
    // Admin activity is never a learner number.
    await event(
      t.adminId,
      'lesson_completed',
      lessonA.id,
      vn(`${YEAR}-03-15T10:00:00`),
    );
    await prisma.progress.create({
      data: {
        userId: anh,
        lessonId: lessonA.id,
        status: 'done',
        score: 92,
        completionPercent: 100,
        completedAt: vn(`${YEAR}-03-20T23:59:59`),
      },
    });

    const test = await prisma.test.create({
      data: { levelId: level.id, title: `Đề dash ${suffix}`, duration: 30 },
      select: { id: true },
    });
    const result = (
      userId: number,
      score: number,
      maxScore: number,
      createdAt: Date,
      sections: Prisma.InputJsonValue = [],
    ) =>
      prisma.result.create({
        data: {
          userId,
          testId: test.id,
          score,
          maxScore,
          createdAt,
          detailJson: { schemaVersion: 1, sections },
        },
      });
    // 180/200 = 90%; 100/200 = 50%; 60/100 = 60% → average 66.7.
    await result(anh, 180, 200, vn(`${YEAR}-03-13T10:00:00`), [
      { skill: 'listening', questionCount: 10, correctCount: 9 },
      { skill: 'reading', questionCount: 20, correctCount: 18 },
    ]);
    await result(ha, 100, 200, vn(`${YEAR}-03-14T10:00:00`), [
      { skill: 'listening', questionCount: 10, correctCount: 2 },
    ]);
    await result(noName, 60, 100, vn(`${YEAR}-03-15T11:00:00`));
    await result(t.adminId, 0, 100, vn(`${YEAR}-03-15T12:00:00`));
    await result(anh, 80, 100, vn(`${YEAR}-03-02T10:00:00`));
    await prisma.user.update({
      where: { id: noName },
      data: { lastLoginAt: vn(`${YEAR}-03-16T09:41:00`) },
    });

    // Content quality.
    const word = (viet: string | null) =>
      prisma.word.create({
        data: {
          hanzi: String.fromCodePoint(
            0x20000 + Math.floor(Math.random() * 40_000),
          ),
          pinyin: 'dash',
          pinyinNormalized: 'dash',
          status: 'published',
          publishedAt: new Date(),
          wordLevels: { create: { levelId: level.id } },
          meanings: {
            create: { meaningOrder: 1, meaningEn: 'x', meaningVi: viet },
          },
        },
      });
    await word(null);
    await word('có nghĩa');
    const listening = () =>
      prisma.question.create({
        data: {
          content: `Nghe dash ${suffix}`,
          type: 'mcq',
          skill: 'listening',
          levelId: level.id,
          answers: {},
          correctAnswer: {},
        },
        select: { id: true },
      });
    await listening();
    await listening();
    // Q387: the mp3 of the whole section counts as audio.
    const covered = await listening();
    const audio = await prisma.media.create({
      data: { url: `/dash-${suffix}.mp3`, type: 'audio' },
      select: { id: true },
    });
    const section = await prisma.testSection.create({
      data: {
        testId: test.id,
        skill: 'listening',
        title: 'Nghe',
        orderIndex: 1,
        audioId: audio.id,
      },
      select: { id: true },
    });
    const placed = await prisma.testQuestion.create({
      data: { testId: test.id, questionId: covered.id, orderIndex: 1 },
      select: { id: true },
    });
    await prisma.testQuestionPlacement.create({
      data: {
        testQuestionId: placed.id,
        testId: test.id,
        sectionId: section.id,
        orderIndex: 1,
      },
    });
    await prisma.importJob.create({
      data: {
        entityType: 'word',
        status: 'failed',
        idempotencyKey: `dash-import-${suffix}`,
        fileName: 'x.json',
        fileChecksum: 'a'.repeat(64),
        createdAt: vn(`${YEAR}-03-12T10:00:00`),
        summary: { contractVersion: 'word-import-v1' },
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "ScheduledPublish" ("entityType", "entityId", "publishAt", "status", "requestedById", "updatedAt")
      VALUES ('story', 1, ${vn(`${YEAR}-03-12T07:00:00`)}, 'failed', ${t.adminId}, ${vn(`${YEAR}-03-12T07:00:00`)})`;

    // Operations.
    await prisma.$executeRaw`
      INSERT INTO pgboss.queue (name, policy, retry_limit, retry_delay, retry_backoff,
        expire_seconds, retention_seconds, deletion_seconds, partition, table_name)
      VALUES (${`dash-${suffix}`}, 'standard', 0, 0, false, 900, 86400, 604800, false, 'job_common')`;
    await prisma.$executeRaw`
      INSERT INTO pgboss.job (name, state, completed_on)
      VALUES (${`dash-${suffix}`}, 'failed', ${vn(`${YEAR}-03-12T07:00:00`)}),
             (${`dash-${suffix}`}, 'failed', ${vn(`${YEAR}-03-19T07:00:00`)}),
             (${`dash-${suffix}`}, 'completed', ${vn(`${YEAR}-03-12T07:00:00`)}),
             (${`dash-${suffix}`}, 'failed', ${vn(`${YEAR}-03-25T07:00:00`)})`;
    await prisma.studyReminderDispatch.createMany({
      data: [
        {
          userId: anh,
          localDate: new Date(`${YEAR}-03-12`),
          channel: 'email',
          sentAt: vn(`${YEAR}-03-12T19:00:00`),
          optedOutAt: vn(`${YEAR}-03-13T07:00:00`),
        },
        {
          userId: ha,
          localDate: new Date(`${YEAR}-03-12`),
          channel: 'email',
          sentAt: vn(`${YEAR}-03-12T19:00:00`),
        },
        // Failed for good: not an email sent.
        {
          userId: noName,
          localDate: new Date(`${YEAR}-03-12`),
          channel: 'email',
        },
        {
          userId: ha,
          localDate: new Date(`${YEAR}-03-21`),
          channel: 'email',
          sentAt: vn(`${YEAR}-03-21T19:00:00`),
        },
      ],
    });
    data = await load();
  });

  afterAll(async () => {
    const { prisma, suffix } = t;
    // question-authoring and dictionary suites count live rows: remove ours.
    const ours = { test: { title: `Đề dash ${suffix}` } };
    await prisma.testQuestionPlacement.deleteMany({ where: { section: ours } });
    await prisma.testQuestion.deleteMany({ where: ours });
    await prisma.testSection.deleteMany({ where: ours });
    await prisma.media.deleteMany({ where: { url: `/dash-${suffix}.mp3` } });
    await prisma.question.deleteMany({
      where: { content: `Nghe dash ${suffix}` },
    });
    const words = await prisma.word.findMany({
      where: { pinyin: 'dash' },
      select: { id: true },
    });
    await prisma.word.deleteMany({
      where: { id: { in: words.map((w) => w.id) } },
    });
    await prisma.result.deleteMany({ where: ours });
    await prisma.test.deleteMany({ where: { title: `Đề dash ${suffix}` } });
    await prisma.studyReminderDispatch.deleteMany({
      where: { userId: { in: learners } },
    });
    await prisma.progress.deleteMany({ where: { userId: { in: learners } } });
    // LearningEvent rows are immutable, so their users and lessons stay.
    await prisma.lesson.updateMany({
      where: { slug: { endsWith: suffix } },
      data: { status: 'archived', deletedAt: new Date() },
    });
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE name = ${`dash-${suffix}`}`;
    await prisma.$executeRaw`DELETE FROM pgboss.queue WHERE name = ${`dash-${suffix}`}`;
    await prisma.$executeRaw`DELETE FROM "ScheduledPublish" WHERE "publishAt" = ${vn(`${YEAR}-03-12T07:00:00`)}`;
    await prisma.importJob.deleteMany({
      where: { idempotencyKey: `dash-import-${suffix}` },
    });
  });

  it('is admin only: 401 without login, 403 for a learner', async () => {
    await t.expectGuarded([['get', '/admin/dashboard']]);
  });

  it('counts VN days inclusively and compares with the period before', () => {
    expect(data.range).toEqual({
      from: FROM,
      to: TO,
      previousFrom: `${YEAR}-03-01`,
      previousTo: `${YEAR}-03-10`,
      timezone: 'Asia/Ho_Chi_Minh',
    });
    expect(data.learners).toEqual({
      // anh and ha (learning), noName (exam only)
      activeLearners: 3,
      signups: 1,
      onboarded: 0,
      // anh signed up 12/03: 7 days passed before the range ended.
      activationEligible: 1,
      activated: 0,
      activationRate: 0,
      lessonsStarted: 2,
      lessonsCompleted: 1,
      lessonCompletionRate: 0.5,
      completingLearners: 1,
    });
    expect(data.previousLearners).toMatchObject({
      activeLearners: 2,
      signups: 1,
      lessonsStarted: 1,
      lessonsCompleted: 1,
      lessonCompletionRate: 1,
    });
  });

  it('does not judge a 7-day activation that is still running', async () => {
    // anh signed up on the 12th at 08:00: one hour short of 7 days.
    const { data: early } = await t.app
      .get(AdminDashboardService)
      .get(
        { id: t.adminId, role: 'admin' },
        { from: FROM, to: `${YEAR}-03-19` },
        vn(`${YEAR}-03-19T07:00:00`),
      );
    expect(early.learners).toMatchObject({
      signups: 1,
      activationEligible: 0,
      activationRate: null,
    });
  });

  it('uses the same P0 numbers as analytics:p0', async () => {
    const script = await p0ProductMetrics(t.prisma, {
      from: vn(`${YEAR}-03-11T00:00:00`),
      to: vn(`${YEAR}-03-21T00:00:00`),
      asOf: vn(`${YEAR}-03-21T00:00:00`),
    });
    expect(data.learners).toMatchObject(script);
  });

  it('averages and buckets exam results in percent', () => {
    expect(data.exams).toEqual({ submissions: 3, averageScore: 66.7 });
    expect(data.previousExams).toEqual({ submissions: 1, averageScore: 80 });
    expect(data.scoreDistribution).toEqual([
      { bucket: '90-100', count: 1 },
      { bucket: '80-89', count: 0 },
      { bucket: '70-79', count: 0 },
      { bucket: '60-69', count: 1 },
      { bucket: '0-59', count: 1 },
    ]);
  });

  it('reports only the skills that have answers', () => {
    expect(data.skills).toEqual([
      { skill: 'listening', questions: 20, correct: 11, correctRate: 0.55 },
      { skill: 'reading', questions: 20, correct: 18, correctRate: 0.9 },
    ]);
  });

  it('counts content gaps as they are now', () => {
    const level = (d: Dashboard) =>
      d.content.words.find((row) => row.levelCode === 'HSK3') ?? {
        total: 0,
        missingVi: 0,
      };
    expect(level(data).total - level(before).total).toBe(2);
    expect(level(data).missingVi - level(before).missingVi).toBe(1);
    const diff = (pick: (c: Dashboard['content']) => number) =>
      pick(data.content) - pick(before.content);
    expect(diff((c) => c.lessons.draft)).toBe(1);
    expect(diff((c) => c.lessons.published)).toBe(1);
    expect(diff((c) => c.listeningQuestionsWithoutAudio)).toBe(2);
    expect(data.content.failedImports).toBe(1);
    expect(data.content.failedSchedules).toBe(1);
  });

  it('counts failed jobs, reminder emails per day and one-click opt-outs', () => {
    expect(data.operations).toMatchObject({
      stuckMedia: before.operations.stuckMedia,
      failedJobs: [{ name: `dash-${t.suffix}`, count: 2 }],
      reminderEmails: [{ date: `${YEAR}-03-12`, count: 2 }],
      reminderOptOuts: 1,
    });
  });

  it('lists recent activity with masked names and no IP, email or user id', () => {
    expect(data.activity).toEqual([
      {
        occurredAt: vn(`${YEAR}-03-20T23:59:59`).toISOString(),
        learner: 'Nguyễn M. A.',
        action: 'lesson_completed',
        levelCode: 'HSK3',
        content: `Bài dash 1 ${t.suffix}`,
        score: 92,
        maxScore: 100,
      },
      {
        occurredAt: vn(`${YEAR}-03-16T09:41:00`).toISOString(),
        learner: 'Học viên',
        action: 'login',
        levelCode: null,
        content: null,
        score: null,
        maxScore: null,
      },
      expect.objectContaining({
        learner: 'Học viên',
        action: 'exam_submitted',
        score: 60,
        maxScore: 100,
      }),
      expect.objectContaining({ learner: 'H.', action: 'exam_submitted' }),
      expect.objectContaining({
        learner: 'Nguyễn M. A.',
        content: `Đề dash ${t.suffix}`,
        score: 180,
        maxScore: 200,
      }),
    ]);
    const body = JSON.stringify(data);
    expect(body).not.toMatch(/@example\.com|ipAddress|userId|Minh Anh/u);
  });

  it('reads in one READ ONLY, REPEATABLE READ transaction', async () => {
    const run = t.prisma.$transaction.bind(t.prisma) as (
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options: object,
    ) => Promise<unknown>;
    let settings: unknown;
    const spy = jest.spyOn(t.prisma, '$transaction').mockImplementation(((
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options: object,
    ) =>
      run(async (tx) => {
        const result = await fn(tx);
        settings = await tx.$queryRaw`
            SELECT current_setting('transaction_read_only') AS "readOnly",
              current_setting('transaction_isolation') AS isolation`;
        return result;
      }, options)) as never);
    try {
      await t.app
        .get(AdminDashboardService)
        .get({ id: t.adminId, role: 'admin' }, { from: FROM, to: TO });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
    expect(settings).toEqual([
      { readOnly: 'on', isolation: 'repeatable read' },
    ]);
  });

  it('defaults to the last 30 days and rejects a bad range (400)', async () => {
    const response = await t.admin('get', '/admin/dashboard').expect(200);
    const { from, to } = response.body.data.range as Record<string, string>;
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(29);
    expect(response.headers['cache-control']).toBe('no-store');
    for (const query of [
      'from=2024-03-20&to=2024-03-11',
      'from=2024-02-30&to=2024-03-11',
      'from=2024-1-1',
      'from=2022-01-01&to=2024-03-11',
      'from=2999-01-01&to=2999-01-02',
      // From today to tomorrow.
      `from=${to}&to=${new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10)}`,
      'foo=1',
    ]) {
      const bad = await t.admin('get', `/admin/dashboard?${query}`);
      expect([query, bad.status]).toEqual([query, 400]);
    }
  });
});
