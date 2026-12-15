/// <reference types="jest" />

import {
  type ContentEntityType,
  type ContentReportCategory,
  Prisma,
} from '@prisma/client';
import request from 'supertest';

import { PUBLIC_CONTENT_WHERE } from '../src/common/policies/lesson-readiness.policy';
import { AdminContentReportService } from '../src/modules/content-report/admin-content-report.service';
import { ContentReportService } from '../src/modules/content-report/content-report.service';
import type { AdminContentReportsQueryDto } from '../src/modules/content-report/dto/admin-content-reports-query.dto';
import { PurgeClosedContentReportsJob } from '../src/modules/content-report/jobs/purge-closed-content-reports.job';
import { CmsAdminE2e, randomHanzi } from './utils/cms-admin-e2e';

/**
 * M5.6, M5.7 (Q519): content reports and appeals. Deadlines and the daily
 * limit depend on the clock, so those tests call the service with a fixed
 * `now`; everything else goes through HTTP.
 */
const vn = (local: string) => new Date(`${local}+07:00`);
/** A Monday. */
const MONDAY = vn('2026-11-09T09:00:00');
const SECRET = 'chữ riêng của người học';

type Report = {
  id: number;
  targetType: string;
  targetId: number | null;
  targetLabel: string;
  status: string;
  outcome: string | null;
  reply: string | null;
  canAppeal: boolean;
  appealUntil: string | null;
  appeal: Record<string, unknown> | null;
};
type QueueRow = Record<string, unknown> & { targetId: number; kind: string };

/** Every page of the queue: other suites and earlier runs fill it too. */
async function ofTarget<T extends { targetId: number }>(
  targetId: number,
  load: (page: number) => Promise<{ data: T[]; totalPages: number }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1, last = 1; page <= last; page += 1) {
    const { data, totalPages } = await load(page);
    rows.push(...data);
    last = totalPages;
  }
  return rows.filter((row) => row.targetId === targetId);
}

describe('Content reports (M5.6, M5.7) E2E', () => {
  const t = CmsAdminE2e.setup();
  let reports: ContentReportService;
  let admins: AdminContentReportService;
  let levelId: number;
  let wordId: number;
  let lessonId: number;
  let videoId: number;
  let question: { id: number; attempts: Record<string, number> };
  let learner: { id: number; token: string };
  let other: { id: number; token: string };
  let seq = 0;

  const http = () => request(t.app.getHttpServer());
  const send = (token: string, body: Record<string, unknown>) =>
    http()
      .post('/api/v1/content-reports')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const as = (token: string, path: string) =>
    http().get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  const queueAt = (
    targetId: number,
    now: Date,
    query: Omit<AdminContentReportsQueryDto, 'page' | 'limit'>,
  ) =>
    ofTarget(targetId, async (page) => {
      const { data, meta } = await admins.queue(
        admin(),
        { ...query, page, limit: 100 },
        now,
      );
      return { data, totalPages: meta?.totalPages ?? 0 };
    });
  const context = () => ({ correlationId: `cr-${t.suffix}` });
  const admin = () => ({ id: t.adminId, role: 'admin' });

  async function register(): Promise<{ id: number; token: string }> {
    const response = await http()
      .post('/api/v1/auth/register')
      .send({
        email: `report-${++seq}-${t.suffix}@example.com`,
        password: 'StrongPassword123!',
        name: 'Người học',
      })
      .expect(201);
    return {
      id: response.body.data.user.id as number,
      token: response.body.data.accessToken as string,
    };
  }

  const newWord = async (data: Partial<Prisma.WordCreateInput> = {}) =>
    (
      await t.prisma.word.create({
        data: {
          hanzi: randomHanzi(),
          pinyin: 'ce',
          pinyinNormalized: 'ce',
          status: 'published',
          publishedAt: new Date(),
          meanings: { create: { meaningOrder: 1, meaningVi: 'thử' } },
          ...data,
        },
        select: { id: true },
      })
    ).id;

  /** Inserts a report directly, in any state. */
  const seedReport = (
    userId: number,
    targetId: number,
    data: Partial<Prisma.ContentReportUncheckedCreateInput> = {},
  ) =>
    t.prisma.contentReport.create({
      data: {
        userId,
        targetType: 'word',
        targetId,
        contentVersion: 0,
        targetLabel: 'x',
        category: 'wrong_meaning',
        firstResponseDueAt: vn('2099-01-01T00:00:00'),
        resolveDueAt: vn('2099-01-01T00:00:00'),
        ...data,
      },
    });
  const closed = (closedAt: Date) => ({
    status: 'resolved' as const,
    outcome: 'fixed' as const,
    closedAt,
    handledById: t.adminId,
  });

  async function seedExam(userId: number) {
    const { prisma } = t;
    const live = await prisma.question.create({
      data: {
        content: 'Bản mới của câu hỏi',
        type: 'mcq',
        skill: 'reading',
        levelId,
        version: 5,
        answers: { options: [] },
        correctAnswer: { optionId: 'a' },
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    const test = await prisma.test.create({
      data: { levelId, title: `Report ${t.suffix}`, duration: 30 },
      select: { id: true },
    });
    const payload = {
      schemaVersion: 1,
      test: {
        id: test.id,
        title: 'Đề',
        instruction: null,
        levelCode: 'HSK3',
        durationMinutes: 30,
        passScore: null,
        maxScore: 100,
        scoringVersion: 'v1',
      },
      sections: [
        {
          key: 's1',
          orderIndex: 1,
          skill: 'reading',
          title: 'Đọc',
          instruction: null,
          maxScore: 100,
          groups: [
            {
              key: 's1-g1',
              orderIndex: 1,
              title: null,
              instruction: null,
              content: null,
              audio: null,
              image: null,
              questions: [
                {
                  key: 'q1',
                  orderIndex: 1,
                  questionId: live.id,
                  questionVersion: 3,
                  type: 'mcq',
                  skill: 'reading',
                  content: 'Câu người học đã thấy',
                  answers: { options: [] },
                  audio: null,
                  image: null,
                  correctAnswer: { optionId: 'a' },
                  explanation: null,
                },
              ],
            },
          ],
        },
      ],
    };
    const attempts: Record<string, number> = {};
    for (const status of [
      'submitted',
      'timed_out',
      'invalidated',
      'in_progress',
    ] as const) {
      const attempt = await prisma.examAttempt.create({
        data: {
          userId,
          testId: test.id,
          expiresAt: vn('2099-01-01T00:00:00'),
          remainingSeconds: 60,
          scoringVersion: 'v1',
          idempotencyKey: `${status}-${t.suffix}`,
          snapshot: {
            create: {
              testVersion: 1,
              snapshotVersion: 1,
              contentHash: 'c'.repeat(64),
              payload,
            },
          },
        },
        select: { id: true },
      });
      if (status !== 'in_progress') {
        await prisma.examAttempt.update({
          where: { id: attempt.id },
          data: { status, submittedAt: new Date() },
        });
      }
      attempts[status] = attempt.id;
    }
    return { id: live.id, attempts };
  }

  beforeAll(async () => {
    const { prisma } = t;
    reports = t.app.get(ContentReportService);
    admins = t.app.get(AdminContentReportService);
    levelId = (await t.ensureLevel('HSK3')).id;
    learner = await register();
    other = await register();
    wordId = await newWord();
    const order = 800_000 + Math.floor(Math.random() * 100_000);
    const published = { status: 'published' as const, publishedAt: new Date() };
    lessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: `Bài báo lỗi ${t.suffix}`,
          slug: `report-${t.suffix}`,
          orderIndex: order,
          ...published,
          topics: {
            create: { title: 'T', content: [], orderIndex: 1, ...published },
          },
        },
        select: { id: true },
      })
    ).id;
    videoId = (
      await prisma.video.create({
        data: {
          levelId,
          youtubeVideoId: 'dQw4w9WgXcQ',
          title: `Video báo lỗi ${t.suffix}`,
          orderIndex: order,
          ...published,
        },
        select: { id: true },
      })
    ).id;
    question = await seedExam(learner.id);
  });

  // Shared database: hide what other suites could list.
  afterAll(async () => {
    const gone = { status: 'archived' as const, deletedAt: new Date() };
    await t.prisma.lesson.updateMany({ where: { id: lessonId }, data: gone });
    await t.prisma.video.updateMany({ where: { id: videoId }, data: gone });
    await t.prisma.question.updateMany({
      where: { id: question?.id },
      data: gone,
    });
  });

  it('needs a login, and the queue needs an admin', async () => {
    await http().post('/api/v1/content-reports').send({}).expect(401);
    await http().get('/api/v1/content-reports').expect(401);
    await t.expectGuarded([
      ['get', '/admin/content-reports'],
      ['get', '/admin/content-reports/1'],
      ['patch', '/admin/content-reports/1/status'],
      ['patch', '/admin/content-reports/1/appeal/status'],
    ]);
  });

  describe('sending', () => {
    it('keeps what was reported, its name and the live CMS revision', async () => {
      // Revision 2 is live, 3 is only approved: the audit of the last publish wins.
      for (const [action, revision] of [
        ['word.published', 1],
        ['word.published', 2],
        ['word.reviewed', 3],
      ] as const) {
        await t.prisma.auditLog.create({
          data: {
            actorId: t.adminId,
            action,
            targetType: 'word',
            targetId: String(wordId),
            afterSummary: { revision },
          },
        });
      }
      const response = await send(learner.token, {
        targetType: 'word',
        targetId: wordId,
        category: 'wrong_meaning',
        description: `  ${SECRET}\u0000 `,
      }).expect(201);
      expect(response.headers['cache-control']).toBe('no-store');
      const { hanzi } = await t.prisma.word.findUniqueOrThrow({
        where: { id: wordId },
      });
      expect(response.body.data).toEqual({
        alreadyReported: false,
        report: {
          id: expect.any(Number) as number,
          targetType: 'word',
          targetId: wordId,
          targetLabel: hanzi,
          category: 'wrong_meaning',
          description: SECRET,
          status: 'new',
          outcome: null,
          reply: null,
          createdAt: expect.any(String) as string,
          closedAt: null,
          updatedAt: expect.any(String) as string,
          canAppeal: false,
          appealUntil: null,
          appeal: null,
        },
      });
      const row = await t.prisma.contentReport.findUniqueOrThrow({
        where: { id: response.body.data.report.id as number },
      });
      expect(row).toMatchObject({ userId: learner.id, contentVersion: 2 });
    });

    it('accepts a lesson and a video; version 0 without a CMS publish', async () => {
      for (const [targetType, targetId] of [
        ['lesson', lessonId],
        ['video', videoId],
      ] as const) {
        const body = (
          await send(learner.token, {
            targetType,
            targetId,
            category: 'copyright',
          }).expect(201)
        ).body.data.report as Report;
        expect(body).toMatchObject({ targetType, targetId });
        expect(body.targetLabel).toContain(t.suffix);
        await expect(
          t.prisma.contentReport.findUniqueOrThrow({ where: { id: body.id } }),
        ).resolves.toMatchObject({ contentVersion: 0 });
      }
    });

    it('content that is not public answers one 404', async () => {
      const draft = await newWord({ status: 'draft', publishedAt: null });
      const deleted = await newWord({
        status: 'archived',
        deletedAt: new Date(),
      });
      const softDeleted = await newWord({ deletedAt: new Date() });
      const missing = 2_147_483_000;
      const targets: Array<[ContentEntityType, number]> = [
        ['word', draft],
        ['word', deleted],
        ['word', softDeleted],
        ['word', missing],
        ['lesson', missing],
        ['video', missing],
      ];
      for (const [targetType, targetId] of targets) {
        const response = await send(learner.token, {
          targetType,
          targetId,
          category: 'audio_problem',
        }).expect(404);
        expect(response.body.error).toEqual({
          code: 'CONTENT_REPORT_TARGET_NOT_FOUND',
          message: 'Content was not found.',
        });
      }
    });

    it.each(['lesson', 'video'] as const)(
      'a draft or deleted %s is not public',
      async (targetType) => {
        const id = targetType === 'lesson' ? lessonId : videoId;
        const set = (data: object) =>
          targetType === 'lesson'
            ? t.prisma.lesson.update({ where: { id }, data })
            : t.prisma.video.update({ where: { id }, data });
        const { publishedAt } = await set({});
        const live = { status: 'published', publishedAt, deletedAt: null };
        try {
          for (const hidden of [
            { status: 'draft', publishedAt: null },
            { status: 'archived', deletedAt: new Date() },
          ]) {
            await set({ ...live, ...hidden });
            await send(learner.token, {
              targetType,
              targetId: id,
              category: 'audio_problem',
            }).expect(404);
          }
        } finally {
          await set(live);
        }
      },
    );

    it('a question needs a finished attempt of the caller that holds it', async () => {
      const { attempts } = question;
      const body = (attemptId: number, questionKey = 'q1') => ({
        targetType: 'question',
        attemptId,
        questionKey,
        category: 'wrong_answer',
      });
      const refused = [
        [learner.token, body(attempts.in_progress)],
        [learner.token, body(attempts.invalidated)],
        [learner.token, body(attempts.submitted, 'q2')],
        [learner.token, body(2_147_483_000)],
        [other.token, body(attempts.submitted)],
      ] as const;
      for (const [token, payload] of refused) {
        const response = await send(token, payload).expect(404);
        // Same body as content that does not exist.
        expect(response.body.error).toEqual({
          code: 'CONTENT_REPORT_TARGET_NOT_FOUND',
          message: 'Content was not found.',
        });
      }

      const sent = await send(learner.token, body(attempts.submitted));
      expect(sent.status).toBe(201);
      // The review never gives `questionId`; neither does this.
      expect(sent.body.data.report).toMatchObject({
        targetType: 'question',
        targetId: null,
        targetLabel: 'Câu người học đã thấy',
      });
      await expect(
        t.prisma.contentReport.findUniqueOrThrow({
          where: { id: sent.body.data.report.id as number },
        }),
      ).resolves.toMatchObject({ targetId: question.id, contentVersion: 3 });
      // A timed-out attempt has a review too: same question, same report.
      const again = await send(learner.token, body(attempts.timed_out));
      expect(again.body.data.alreadyReported).toBe(true);
    });

    it('an archived question cannot be reported any more', async () => {
      const where = { id: question.id };
      await t.prisma.question.update({ where, data: { status: 'archived' } });
      try {
        await send(learner.token, {
          targetType: 'question',
          attemptId: question.attempts.submitted,
          questionKey: 'q1',
          category: 'copyright',
        }).expect(404);
      } finally {
        await t.prisma.question.update({
          where,
          data: { status: PUBLIC_CONTENT_WHERE.status },
        });
      }
    });

    it.each([
      ['an unknown category', { category: 'spam' }],
      ['a target type without a button', { targetType: 'story' }],
      ['a missing target', { targetId: undefined }],
      ['a question without its attempt', { targetType: 'question' }],
      ['a description over 1000', { description: 'x'.repeat(1001) }],
      ['a description that is not text', { description: { a: 1 } }],
      ['an unknown field', { ipAddress: '127.0.0.1' }],
    ])('refuses %s', async (_, override) => {
      const response = await send(learner.token, {
        targetType: 'word',
        targetId: wordId,
        category: 'wrong_pinyin',
        ...override,
      }).expect(400);
      expect(response.body.error.code).toBe('REQUEST_VALIDATION_FAILED');
    });

    it('drops half of a split emoji instead of failing', async () => {
      const response = await send(other.token, {
        targetType: 'word',
        targetId: wordId,
        category: 'wrong_pinyin',
        description: 'sai thanh \ud83d',
      }).expect(201);
      expect(response.body.data.report.description).toBe('sai thanh');
    });

    it('takes only the categories that fit the content (Q519)', async () => {
      // Written out from the approved table, not read from the code.
      const all: ContentReportCategory[] = [
        'wrong_meaning',
        'wrong_pinyin',
        'audio_problem',
        'wrong_answer',
        'inappropriate',
        'copyright',
        'other',
      ];
      const refused: Record<string, ContentReportCategory[]> = {
        word: ['wrong_answer'],
        lesson: [],
        question: ['wrong_pinyin'],
        video: ['wrong_meaning', 'wrong_pinyin', 'wrong_answer'],
      };
      const targets = {
        word: { targetId: wordId },
        lesson: { targetId: lessonId },
        video: { targetId: videoId },
        question: { attemptId: question.attempts.submitted, questionKey: 'q1' },
      };
      for (const [targetType, target] of Object.entries(targets)) {
        for (const category of all) {
          // A learner each: 25 accepted reports pass the daily limit of one.
          const { id, token } =
            targetType === 'question' ? learner : await register();
          const response = await send(token, {
            targetType,
            ...target,
            category,
            description: 'x',
          });
          const bad = refused[targetType].includes(category);
          expect([targetType, category, response.status]).toEqual([
            targetType,
            category,
            bad ? 400 : 201,
          ]);
          if (!bad) continue;
          expect(response.body.error).toMatchObject({
            code: 'CONTENT_REPORT_CATEGORY_NOT_ALLOWED',
            details: { field: 'category' },
          });
          if (targetType !== 'question') {
            expect(
              await t.prisma.contentReport.count({ where: { userId: id } }),
            ).toBe(0);
          }
        }
      }
    });

    it('"other" needs a description that is not blank', async () => {
      const body = { targetType: 'word', targetId: wordId, category: 'other' };
      for (const description of [undefined, '  \n ']) {
        const response = await send(other.token, { ...body, description });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe(
          'CONTENT_REPORT_DESCRIPTION_REQUIRED',
        );
      }
      await send(other.token, { ...body, description: 'Thiếu ảnh' }).expect(
        201,
      );
    });
  });

  describe('repeats and the daily limit', () => {
    const word = (targetId: number, category: ContentReportCategory) => ({
      targetType: 'word' as const,
      targetId,
      category,
    });

    it('returns the open report; a closed one does not block a new one', async () => {
      const { id, token } = await register();
      const body = word(wordId, 'audio_problem');
      const first = (await send(token, body).expect(201)).body.data;
      const again = (
        await send(token, { ...body, description: 'lần hai' }).expect(201)
      ).body.data;
      expect(first.alreadyReported).toBe(false);
      expect(again).toMatchObject({
        alreadyReported: true,
        report: { id: first.report.id as number, description: null },
      });
      // Another category, and another learner, are other reports.
      for (const response of [
        await send(token, word(wordId, 'wrong_pinyin')),
        await send((await register()).token, body),
      ]) {
        expect(response.body.data.alreadyReported).toBe(false);
      }

      const where = { id: first.report.id as number };
      await t.prisma.contentReport.update({ where, data: closed(new Date()) });
      const next = (await send(token, body).expect(201)).body.data;
      expect(next.alreadyReported).toBe(false);
      expect(
        await t.prisma.contentReport.count({ where: { userId: id } }),
      ).toBe(3);
    });

    it('an open appeal still counts as open', async () => {
      const { id, token } = await register();
      const report = await seedReport(id, wordId, closed(new Date()));
      await http()
        .post(`/api/v1/content-reports/${report.id}/appeal`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Vẫn sai' })
        .expect(201);
      const again = await send(token, word(wordId, 'wrong_meaning'));
      expect(again.body.data).toMatchObject({
        alreadyReported: true,
        report: { id: report.id },
      });
    });

    it('10 a day of Viet Nam; a repeat does not use the allowance', async () => {
      const { id } = await register();
      const words = [await newWord(), await newWord()];
      const categories: ContentReportCategory[] = [
        'wrong_meaning',
        'wrong_pinyin',
        'audio_problem',
        'inappropriate',
        'copyright',
      ];
      const bodies = words.flatMap((w) => categories.map((c) => word(w, c)));
      // 06:00 in Viet Nam on the 10th is still the 9th in UTC.
      const morning = vn('2026-11-10T06:00:00');
      for (const body of bodies) await reports.create(id, body, morning);
      await expect(
        reports.create(id, bodies[0], morning),
      ).resolves.toMatchObject({ alreadyReported: true });

      const extra = { ...word(words[0], 'other'), description: 'x' };
      // 08:00: another day in UTC, the same day in Viet Nam.
      for (const now of [
        vn('2026-11-10T08:00:00'),
        vn('2026-11-10T23:59:59'),
      ]) {
        await expect(reports.create(id, extra, now)).rejects.toMatchObject({
          status: 429,
          response: { code: 'CONTENT_REPORT_DAILY_LIMIT' },
        });
      }
      await expect(
        reports.create(id, extra, vn('2026-11-11T00:00:00')),
      ).resolves.toMatchObject({ alreadyReported: false });
    });

    it('concurrent sends never pass 10, nor create a duplicate', async () => {
      const { id, token } = await register();
      const words = await Promise.all(
        Array.from({ length: 16 }, () => newWord()),
      );
      const responses = await Promise.all(
        words.map((w) => send(token, word(w, 'wrong_meaning'))),
      );
      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([
        ...Array<number>(10).fill(201),
        ...Array<number>(6).fill(429),
      ]);
      expect(
        await t.prisma.contentReport.count({ where: { userId: id } }),
      ).toBe(10);

      const double = await register();
      const same = await Promise.all(
        Array.from({ length: 8 }, () =>
          send(double.token, word(wordId, 'wrong_meaning')),
        ),
      );
      expect(same.map((response) => response.status)).toEqual(
        Array<number>(8).fill(201),
      );
      expect(
        same.filter((response) => !response.body.data.alreadyReported),
      ).toHaveLength(1);
      expect(
        await t.prisma.contentReport.count({ where: { userId: double.id } }),
      ).toBe(1);
    });
  });

  it('a learner sees only their own reports', async () => {
    const mine = await register();
    const ids: number[] = [];
    for (const category of ['wrong_meaning', 'wrong_pinyin'] as const) {
      ids.push((await seedReport(mine.id, wordId, { category })).id);
    }
    const list = await as(mine.token, '/content-reports?limit=1').expect(200);
    expect(list.body.data.map((row: Report) => row.id)).toEqual([ids[1]]);
    expect(list.body.meta.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    await as(mine.token, `/content-reports/${ids[0]}`).expect(200);
    const foreign = await as(other.token, `/content-reports/${ids[0]}`);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('CONTENT_REPORT_NOT_FOUND');
    await http()
      .post(`/api/v1/content-reports/${ids[0]}/appeal`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ reason: 'không phải của tôi' })
      .expect(404);
  });

  describe('admin queue', () => {
    const rowsOf = async (targetId: number, query = '') =>
      ofTarget(targetId, async (page) => {
        const { body } = await t.admin(
          'get',
          `/admin/content-reports?limit=100&page=${page}${query}`,
        );
        return {
          data: body.data as QueueRow[],
          totalPages: body.meta.pagination.totalPages as number,
        };
      });

    it('one row per content and category, with the number of reporters', async () => {
      const target = await newWord();
      const users = [await register(), await register(), await register()];
      const ids: number[] = [];
      for (const { id } of users) ids.push((await seedReport(id, target)).id);
      await seedReport(users[0].id, target, { category: 'copyright' });

      const rows = await rowsOf(target);
      expect(rows).toHaveLength(2);
      // High priority first.
      expect(rows.map((row) => row.category)).toEqual([
        'copyright',
        'wrong_meaning',
      ]);
      expect(rows[1]).toEqual({
        kind: 'report',
        reportId: ids[2],
        targetType: 'word',
        targetId: target,
        targetLabel: 'x',
        category: 'wrong_meaning',
        priority: 'normal',
        status: 'new',
        reporterCount: 3,
        createdAt: expect.any(String) as string,
        dueAt: vn('2099-01-01T00:00:00').toISOString(),
        overdue: false,
      });
      expect(await rowsOf(target, '&category=copyright')).toHaveLength(1);
      expect(await rowsOf(target, '&status=in_progress')).toEqual([]);
      expect(await rowsOf(target, '&status=resolved')).toEqual([]);
      expect(await rowsOf(target, '&overdue=true')).toEqual([]);
      await t.admin('get', '/admin/content-reports?status=x').expect(400);
      await t.admin('get', '/admin/content-reports?overdue=no').expect(400);
    });

    it('handles the whole row, not a report sent after it was opened', async () => {
      const target = await newWord();
      const [a, b, late] = [
        await register(),
        await register(),
        await register(),
      ];
      const first = await seedReport(a.id, target, { description: SECRET });
      const second = await seedReport(b.id, target);
      const url = `/admin/content-reports/${second.id}`;
      const detail = (await t.admin('get', url).expect(200)).body.data;
      expect(detail).toMatchObject({ reporterCount: 2, priority: 'normal' });
      expect(detail.reports).toMatchObject([
        { id: second.id, description: null },
        { id: first.id, description: SECRET },
      ]);
      // The sender is not shown.
      expect(JSON.stringify(detail)).not.toMatch(/userId|email|reporterId/u);

      const claimed = await t
        .admin('patch', `${url}/status`)
        .send({ status: 'in_progress' })
        .expect(200);
      expect(claimed.body.data.reports).toMatchObject([
        { status: 'in_progress', handledBy: { id: t.adminId } },
        { status: 'in_progress' },
      ]);
      const conflict = await t
        .admin('patch', `${url}/status`)
        .send({ status: 'in_progress' })
        .expect(409);
      expect(conflict.body.error.code).toBe('CONTENT_REPORT_STATE_CONFLICT');

      // A claim is a change the learner sees the time of.
      const inProgress = (
        await as(a.token, `/content-reports/${first.id}`).expect(200)
      ).body.data as { updatedAt: string };
      expect(Date.parse(inProgress.updatedAt)).toBeGreaterThan(
        first.updatedAt.getTime(),
      );

      const third = await seedReport(late.id, target);
      expect(await rowsOf(target, '&status=new')).toMatchObject([
        { reportId: third.id, reporterCount: 3, status: 'new' },
      ]);
      expect(await rowsOf(target, '&status=in_progress')).toEqual([]);
      const reply = 'Đã sửa nghĩa của từ.';
      await t
        .admin('patch', `${url}/status`)
        .send({ status: 'resolved', outcome: 'fixed', reply })
        .expect(200);
      const rows = await t.prisma.contentReport.findMany({
        where: { targetType: 'word', targetId: target },
        orderBy: { id: 'asc' },
      });
      expect(rows).toMatchObject([
        { status: 'resolved', outcome: 'fixed', reply },
        { status: 'resolved', outcome: 'fixed', reply },
        { status: 'new', outcome: null, reply: null, closedAt: null },
      ]);
      // The first response is the claim, not the closing.
      expect(rows[0].firstRespondedAt!.getTime()).toBeLessThan(
        rows[0].closedAt!.getTime(),
      );
      expect(await rowsOf(target, '&status=resolved')).toMatchObject([
        { reportId: second.id, reporterCount: 2, dueAt: null, overdue: false },
      ]);

      const seen = await as(a.token, `/content-reports/${first.id}`);
      expect(seen.body.data).toMatchObject({
        status: 'resolved',
        outcome: 'fixed',
        reply,
        canAppeal: true,
      });
      expect(JSON.stringify(seen.body.data)).not.toContain('handledBy');
      await t
        .admin('patch', `${url}/status`)
        .send({ status: 'rejected', outcome: 'not_an_error', reply: 'x' })
        .expect(409);
    });

    it('a rejection needs a reply, and the outcome must fit', async () => {
      const report = await seedReport(other.id, await newWord());
      for (const body of [
        { status: 'rejected', outcome: 'not_an_error' },
        { status: 'rejected', outcome: 'not_an_error', reply: '   ' },
        { status: 'resolved', outcome: 'not_an_error' },
        { status: 'resolved' },
      ]) {
        const response = await t
          .admin('patch', `/admin/content-reports/${report.id}/status`)
          .send(body);
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe(
          'CONTENT_REPORT_TRANSITION_INVALID',
        );
      }
      await t
        .admin('patch', '/admin/content-reports/2147483000/status')
        .send({ status: 'in_progress' })
        .expect(404);
    });

    it('two admins at once: one transition, one audit row', async () => {
      const report = await seedReport(other.id, await newWord());
      const responses = await Promise.all(
        [1, 2, 3, 4].map(() =>
          t
            .admin('patch', `/admin/content-reports/${report.id}/status`)
            .send({ status: 'resolved', outcome: 'removed' }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 409, 409, 409,
      ]);
      await expect(
        t.prisma.auditLog.count({
          where: { targetType: 'content_report', targetId: String(report.id) },
        }),
      ).resolves.toBe(1);
    });

    it('a demoted admin is refused inside the transaction', async () => {
      const report = await seedReport(other.id, await newWord());
      await expect(
        admins.transition(
          { id: learner.id, role: 'admin' },
          report.id,
          { status: 'in_progress' },
          context(),
        ),
      ).rejects.toMatchObject({ status: 401 });
    });

    it('late is computed when read, and counted on the dashboard', async () => {
      const overdueOnDashboard = async () =>
        (await t.admin('get', '/admin/dashboard').expect(200)).body.data
          .operations.overdueContentReports as number;
      const before = await overdueOnDashboard();
      const target = await newWord();
      const { id } = await register();
      const body = {
        targetType: 'word' as const,
        targetId: target,
        category: 'wrong_meaning' as const,
      };
      const { report } = await reports.create(id, body, MONDAY);
      const overdueAt = async (now: Date) =>
        (
          await queueAt(target, now, {
            overdue: 'true',
            category: 'wrong_meaning',
          })
        ).length;
      // First response: 2 working days after Monday, to the end of Wednesday.
      expect(await overdueAt(vn('2026-11-11T23:59:59'))).toBe(0);
      expect(await overdueAt(vn('2026-11-12T00:00:00'))).toBe(1);
      // Claimed: only the 10-day deadline is left, the end of Monday the 23rd.
      await admins.transition(
        admin(),
        report.id,
        { status: 'in_progress' },
        context(),
        vn('2026-11-11T10:00:00'),
      );
      expect(await overdueAt(vn('2026-11-23T23:59:59'))).toBe(0);
      expect(await overdueAt(vn('2026-11-24T00:00:00'))).toBe(1);

      // A second reporter of the same row does not add to the number.
      await seedReport((await register()).id, target, {
        resolveDueAt: MONDAY,
        firstResponseDueAt: MONDAY,
      });
      // The dashboard uses the real clock, long after both deadlines above.
      expect(await overdueOnDashboard()).toBe(before + 1);
    });
  });

  describe('appeals', () => {
    const appeal = (id: number, reportId: number, now: Date) =>
      reports.appeal(id, reportId, SECRET, context(), now);

    it('once, with a reason, only after the report closed', async () => {
      const { id, token } = await register();
      const open = await seedReport(id, wordId);
      const url = (reportId: number) =>
        `/api/v1/content-reports/${reportId}/appeal`;
      const post = (reportId: number, body: object) =>
        http()
          .post(url(reportId))
          .set('Authorization', `Bearer ${token}`)
          .send(body);
      const early = await post(open.id, { reason: 'x' }).expect(409);
      expect(early.body.error.code).toBe('CONTENT_REPORT_STATE_CONFLICT');

      const done = await seedReport(id, await newWord(), closed(new Date()));
      await post(done.id, {}).expect(400);
      await post(done.id, { reason: '  ' }).expect(400);
      const sent = await post(done.id, { reason: SECRET }).expect(201);
      expect(sent.body.data).toMatchObject({
        status: 'resolved',
        canAppeal: false,
        appeal: { status: 'new', reason: SECRET, reply: null },
      });
      const twice = await post(done.id, { reason: 'lần hai' }).expect(409);
      expect(twice.body.error.code).toBe('CONTENT_REPORT_ALREADY_APPEALED');
    });

    it('two appeals at once create one', async () => {
      const { id, token } = await register();
      const report = await seedReport(id, wordId, closed(new Date()));
      const responses = await Promise.all(
        [1, 2, 3].map(() =>
          http()
            .post(`/api/v1/content-reports/${report.id}/appeal`)
            .set('Authorization', `Bearer ${token}`)
            .send({ reason: 'x' }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([
        201, 409, 409,
      ]);
    });

    it('for 30 days from the closing', async () => {
      const { id } = await register();
      const closedAt = vn('2026-11-01T09:00:00');
      const inTime = await seedReport(id, await newWord(), closed(closedAt));
      const late = await seedReport(id, await newWord(), closed(closedAt));
      await expect(
        appeal(id, late.id, vn('2026-12-01T09:00:01')),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'CONTENT_REPORT_APPEAL_EXPIRED' },
      });
      await expect(
        reports.get(id, late.id, vn('2026-12-01T09:00:01')),
      ).resolves.toMatchObject({ canAppeal: false });
      await expect(
        appeal(id, inTime.id, vn('2026-12-01T09:00:00')),
      ).resolves.toMatchObject({ appeal: { status: 'new' } });
    });

    it('has its own row and deadlines, and records the same reviewer', async () => {
      const { id, token } = await register();
      const target = await newWord();
      const secondAdmin = await t.prisma.user.create({
        data: {
          email: `report-admin-${t.suffix}@example.com`,
          password: 'not-a-real-hash',
          role: 'admin',
          name: 'Admin 2',
        },
      });
      const mine = await seedReport(id, target, closed(MONDAY));
      const theirs = await seedReport(id, target, {
        ...closed(MONDAY),
        category: 'copyright',
        handledById: secondAdmin.id,
      });
      await appeal(id, mine.id, MONDAY);
      await appeal(id, theirs.id, MONDAY);
      await expect(
        queueAt(target, MONDAY, { category: 'wrong_meaning' }),
      ).resolves.toMatchObject([
        {
          kind: 'appeal',
          reportId: mine.id,
          status: 'new',
          reporterCount: 1,
          dueAt: vn('2026-11-12T00:00:00'),
        },
      ]);

      const url = (reportId: number) =>
        `/admin/content-reports/${reportId}/appeal/status`;
      const claimed = await t
        .admin('patch', url(mine.id))
        .send({ status: 'in_progress' })
        .expect(200);
      expect(claimed.body.data.reports[0]).toMatchObject({
        id: mine.id,
        status: 'resolved',
        appeal: {
          reason: SECRET,
          status: 'in_progress',
          sameReviewer: true,
          resolveDueAt: vn('2026-11-17T00:00:00').toISOString(),
        },
      });
      await t
        .admin('patch', url(mine.id))
        .send({ status: 'resolved', outcome: 'fixed', reply: 'Bạn đúng.' })
        .expect(200);
      const foreign = await t
        .admin('patch', url(theirs.id))
        .send({
          status: 'rejected',
          outcome: 'not_an_error',
          reply: 'Giữ nguyên.',
        })
        .expect(200);
      expect(foreign.body.data.reports[0].appeal.sameReviewer).toBe(false);
      await t
        .admin('patch', url(mine.id))
        .send({ status: 'resolved', outcome: 'fixed' })
        .expect(409);

      const seen = await as(token, `/content-reports/${mine.id}`).expect(200);
      expect(seen.body.data.appeal).toMatchObject({
        status: 'resolved',
        outcome: 'fixed',
        reply: 'Bạn đúng.',
      });
      const audit = await t.prisma.auditLog.findMany({
        where: {
          targetType: 'content_report',
          targetId: { in: [String(mine.id), String(theirs.id)] },
          action: {
            in: [
              'content_report.appeal_resolved',
              'content_report.appeal_rejected',
            ],
          },
        },
        orderBy: { id: 'asc' },
      });
      expect(audit.map((row) => row.afterSummary)).toEqual([
        { appealStatus: 'resolved', outcome: 'fixed', sameReviewer: true },
        {
          appealStatus: 'rejected',
          outcome: 'not_an_error',
          sameReviewer: false,
        },
      ]);
    });
  });

  it('the audit holds who, from, to and outcome, never what was written', async () => {
    const { id } = await register();
    const report = await seedReport(id, await newWord(), {
      description: SECRET,
    });
    const reply = 'câu trả lời của admin';
    await admins.transition(
      admin(),
      report.id,
      { status: 'in_progress' },
      context(),
    );
    await admins.transition(
      admin(),
      report.id,
      { status: 'rejected', outcome: 'not_an_error', reply },
      context(),
    );
    await reports.appeal(id, report.id, SECRET, context());
    await admins.transitionAppeal(
      admin(),
      report.id,
      { status: 'resolved', outcome: 'fixed', reply },
      context(),
    );
    const rows = await t.prisma.auditLog.findMany({
      where: { targetType: 'content_report', targetId: String(report.id) },
      orderBy: { id: 'asc' },
    });
    expect(
      rows.map(({ actorId, action, beforeSummary, afterSummary }) => ({
        actorId,
        action,
        beforeSummary,
        afterSummary,
      })),
    ).toEqual([
      {
        actorId: t.adminId,
        action: 'content_report.claimed',
        beforeSummary: { status: 'new' },
        afterSummary: { status: 'in_progress', outcome: null },
      },
      {
        actorId: t.adminId,
        action: 'content_report.rejected',
        beforeSummary: { status: 'in_progress' },
        afterSummary: { status: 'rejected', outcome: 'not_an_error' },
      },
      {
        actorId: id,
        action: 'content_report.appeal_submitted',
        beforeSummary: { status: 'rejected' },
        afterSummary: { status: 'rejected', appealStatus: 'new' },
      },
      {
        actorId: t.adminId,
        action: 'content_report.appeal_resolved',
        beforeSummary: { appealStatus: 'new' },
        afterSummary: {
          appealStatus: 'resolved',
          outcome: 'fixed',
          sameReviewer: true,
        },
      },
    ]);
    const stored = JSON.stringify(rows, (_, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(stored).not.toContain(SECRET);
    expect(stored).not.toContain(reply);
  });

  it('is purged 24 months after it closed, appeal included', async () => {
    const { id } = await register();
    const ago = (months: number, days: number) => {
      const date = new Date();
      date.setUTCMonth(date.getUTCMonth() - months);
      date.setUTCDate(date.getUTCDate() - days);
      return date;
    };
    const old = ago(24, 2);
    const recent = ago(23, 0);
    const report = async (data: Parameters<typeof seedReport>[2]) =>
      (await seedReport(id, await newWord(), data)).id;
    const withAppeal = (closedAt: Date | null) => ({
      ...closed(old),
      appeal: {
        create: {
          reason: 'x',
          firstResponseDueAt: old,
          resolveDueAt: old,
          ...(closedAt
            ? {
                status: 'resolved' as const,
                outcome: 'fixed' as const,
                closedAt,
              }
            : {}),
        },
      },
    });
    const ids = {
      old: await report(closed(old)),
      oldAppeal: await report(withAppeal(old)),
      recent: await report(closed(recent)),
      recentAppeal: await report(withAppeal(recent)),
      openAppeal: await report(withAppeal(null)),
      open: await report({ createdAt: old }),
    };
    await new PurgeClosedContentReportsJob(null, t.prisma).purge();
    const left = await t.prisma.contentReport.findMany({
      where: { userId: id },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    expect(left.map((row) => row.id)).toEqual([
      ids.recent,
      ids.recentAppeal,
      ids.openAppeal,
      ids.open,
    ]);
    await expect(
      t.prisma.contentReportAppeal.count({
        where: { reportId: ids.oldAppeal },
      }),
    ).resolves.toBe(0);
  });
});
