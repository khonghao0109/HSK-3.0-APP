/// <reference types="jest" />

import { NestFactory } from '@nestjs/core';
import request from 'supertest';

import { InMemoryJobQueue } from '../src/infrastructure/jobs/in-memory-job-queue.adapter';
import {
  JOB_NAMES,
  JobQueuePort,
} from '../src/infrastructure/jobs/job-queue.port';
import { CmsTransactionCoordinator } from '../src/modules/cms/cms-transaction-coordinator';
import { ScheduledPublishJob } from '../src/modules/cms/scheduled-publish/scheduled-publish.job';
import { ScheduledPublishRunner } from '../src/modules/cms/scheduled-publish/scheduled-publish.runner';
import { ScheduledPublishService } from '../src/modules/cms/scheduled-publish/scheduled-publish.service';
import { StoryAuthoringService } from '../src/modules/cms/story-authoring.service';
import { TestAuthoringService } from '../src/modules/cms/test-authoring.service';
import { WorkerModule } from '../src/worker.module';
import { CmsAdminE2e } from './utils/cms-admin-e2e';

const MINUTE = 60_000;
const BASE = '/admin/cms/scheduled-publishes';

/**
 * M5.4 hẹn giờ xuất bản. JOB_QUEUE_PROVIDER=memory: the job handler
 * (ScheduledPublishRunner) is called directly with a fake clock, no sleep.
 */
describe('CMS scheduled publish (M5.4) E2E', () => {
  const t = CmsAdminE2e.setup();
  let runner: ScheduledPublishRunner;
  let queue: InMemoryJobQueue;
  let levelId: number;
  let original: Awaited<ReturnType<CmsAdminE2e['levelRow']>>;

  beforeAll(async () => {
    runner = t.app.get(ScheduledPublishRunner);
    queue = t.app.get<InMemoryJobQueue>(JobQueuePort);
    levelId = (await t.ensureLevel('HSK3')).id;
    original = await t.levelRow(levelId);
    await t.prisma.level.update({
      where: { id: levelId },
      data: { status: 'published', publishedAt: new Date(), deletedAt: null },
    });
  });
  afterAll(async () => {
    if (original) await t.restoreLevel(original);
  });

  const inMinutes = (minutes: number) =>
    new Date(Date.now() + minutes * MINUTE);
  const after = (iso: string) => new Date(new Date(iso).getTime() + 1000);

  async function draftStory(approve = true) {
    const created = await t
      .admin('post', '/admin/cms/stories')
      .send(t.storyPayload(levelId))
      .expect(201);
    const storyId = created.body.data.story.id as number;
    const revisionId = created.body.data.revision.id as number;
    t.createdStoryIds.push(storyId);
    if (approve) {
      await t
        .admin(
          'post',
          `/admin/cms/stories/${storyId}/revisions/${revisionId}/reviews`,
        )
        .send({ decision: 'approved' })
        .expect(201);
    }
    return { storyId, revisionId };
  }

  const schedule = (body: Record<string, unknown>) =>
    t.admin('post', BASE).send(body);

  const storyStatus = async (storyId: number) =>
    (
      await t.prisma.story.findUniqueOrThrow({
        where: { id: storyId },
        select: { status: true, title: true },
      })
    ).status;

  async function publicHas(storyId: number) {
    const response = await request(t.app.getHttpServer())
      .get(`/api/v1/stories?levelId=${levelId}&limit=100`)
      .expect(200);
    return (response.body.data as Array<{ id: number }>).some(
      (row) => row.id === storyId,
    );
  }

  const row = (id: number) =>
    t.prisma.scheduledPublish.findUniqueOrThrow({ where: { id } });

  it('guards every route: 401 without login, 403 for a learner', async () => {
    await t.expectGuarded([
      ['get', BASE],
      ['post', BASE],
      ['patch', `${BASE}/1`],
      ['post', `${BASE}/1/cancel`],
    ]);
  });

  it('publishes an approved story only when the job runs after publishAt', async () => {
    const { storyId, revisionId } = await draftStory();
    const publishAt = inMinutes(2).toISOString();
    const created = await schedule({
      entityType: 'story',
      entityId: storyId,
      revisionId,
      publishAt,
    }).expect(201);
    const schedule1 = created.body.data;
    expect(schedule1).toMatchObject({
      entityType: 'story',
      entityId: storyId,
      revisionId,
      status: 'pending',
      publishAt,
      requestedById: t.adminId,
    });
    const job = queue
      .getJobsByName(JOB_NAMES.CMS_SCHEDULED_PUBLISH)
      .find((j) => j.data.scheduleId === schedule1.id);
    expect(job?.options?.startAfter).toEqual(new Date(publishAt));
    expect(job?.options?.singletonKey).toMatch(
      new RegExp(`^cms-scheduled-publish:${schedule1.id}:\\d+$`),
    );

    // Before the time: public unchanged, an early job is a no-op.
    expect(await publicHas(storyId)).toBe(false);
    await expect(runner.run(schedule1.id, new Date())).resolves.toBe('noop');
    expect(await storyStatus(storyId)).toBe('draft');
    expect(await publicHas(storyId)).toBe(false);
    expect((await row(schedule1.id)).status).toBe('pending');

    await expect(runner.run(schedule1.id, after(publishAt))).resolves.toBe(
      'done',
    );
    expect(await publicHas(storyId)).toBe(true);
    expect(await row(schedule1.id)).toMatchObject({
      status: 'done',
      completedAt: expect.any(Date),
      lastError: null,
    });
    // Idempotent: running the job again changes nothing.
    await expect(runner.run(schedule1.id, after(publishAt))).resolves.toBe(
      'noop',
    );

    const audits = await t.prisma.auditLog.findMany({
      where: {
        OR: [
          { targetType: 'scheduled_publish', targetId: String(schedule1.id) },
          { targetType: 'story', targetId: String(storyId) },
        ],
      },
      orderBy: { id: 'asc' },
      select: { action: true, actorId: true, correlationId: true },
    });
    expect(audits.map((a) => a.action)).toEqual([
      'story.created',
      'story.reviewed',
      'scheduled_publish.created',
      'story.published',
      'scheduled_publish.done',
    ]);
    const correlation = `scheduled-publish:${schedule1.id}`;
    expect(audits.slice(3).every((a) => a.correlationId === correlation)).toBe(
      true,
    );
    expect(audits.every((a) => a.actorId === t.adminId)).toBe(true);

    const listed = await t
      .admin('get', `${BASE}?entityType=story&entityId=${storyId}&status=done`)
      .expect(200);
    expect(listed.body.data).toEqual([
      expect.objectContaining({ id: schedule1.id, status: 'done' }),
    ]);
  });

  it('publishes an approved topic through the topic publish path', async () => {
    const orderIndex = 900_000 + Math.floor(Math.random() * 90_000);
    const lesson = await t
      .admin('post', '/admin/cms/lessons')
      .send({
        levelId,
        title: `Scheduled ${orderIndex}`,
        description: 'M5.4',
        orderIndex,
        slug: `m54-scheduled-${orderIndex}-${t.suffix}`,
      })
      .expect(201);
    const lessonId = lesson.body.data.lesson.id as number;
    try {
      const topic = await t
        .admin('post', '/admin/cms/topics')
        .send({
          lessonId,
          title: 'Hẹn giờ',
          subtitle: null,
          type: 'vocabulary',
          content: [{ type: 'text', value: 'Ready.' }],
          orderIndex: 1,
          isPremium: false,
          isLocked: false,
        })
        .expect(201);
      const topicId = topic.body.data.topic.id as number;
      const revisionId = topic.body.data.revision.id as number;
      await t
        .admin(
          'post',
          `/admin/cms/topics/${topicId}/revisions/${revisionId}/reviews`,
        )
        .send({ decision: 'approved' })
        .expect(201);
      const publishAt = inMinutes(5).toISOString();
      const created = await schedule({
        entityType: 'topic',
        entityId: topicId,
        revisionId,
        publishAt,
      }).expect(201);
      await expect(runner.run(created.body.data.id, new Date())).resolves.toBe(
        'noop',
      );
      await expect(
        runner.run(created.body.data.id, after(publishAt)),
      ).resolves.toBe('done');
      await expect(
        t.prisma.topic.findUniqueOrThrow({ where: { id: topicId } }),
      ).resolves.toMatchObject({ status: 'published' });
    } finally {
      await t.prisma.lesson.update({
        where: { id: lessonId },
        data: { status: 'archived', deletedAt: new Date() },
      });
    }
  });

  it('rejects unapproved, stale, duplicate and out-of-range schedules', async () => {
    const draft = await draftStory(false);
    const notApproved = await schedule({
      entityType: 'story',
      entityId: draft.storyId,
      revisionId: draft.revisionId,
      publishAt: inMinutes(5).toISOString(),
    }).expect(409);
    expect(notApproved.body.error.code).toBe('REVIEW_NOT_APPROVED');

    const { storyId, revisionId } = await draftStory();
    const valid = {
      entityType: 'story',
      entityId: storyId,
      revisionId,
      publishAt: inMinutes(5).toISOString(),
    };
    for (const publishAt of [
      new Date(Date.now() + 30_000).toISOString(),
      inMinutes(367 * 24 * 60).toISOString(),
    ]) {
      await schedule({ ...valid, publishAt }).expect(400);
    }
    await schedule({ ...valid, revisionId: undefined }).expect(400);
    await schedule({ ...valid, revisionId: 2147483647 }).expect(404);

    const auditsBefore = await t.prisma.auditLog.count();
    await schedule(valid).expect(201);
    const duplicate = await schedule(valid).expect(409);
    expect(duplicate.body.error.code).toBe('SCHEDULE_ALREADY_PENDING');
    expect(await t.prisma.auditLog.count()).toBe(auditsBefore + 1);

    // A newer revision makes the scheduled one stale.
    const revision2 = await t
      .admin('post', `/admin/cms/stories/${storyId}/revisions`)
      .send(t.storyPayload(levelId, { title: 'Newer' }))
      .expect(201);
    expect(revision2.body.data.revision.id).not.toBe(revisionId);
    const other = await draftStory();
    await t
      .admin('post', `/admin/cms/stories/${other.storyId}/revisions`)
      .send(t.storyPayload(levelId, { title: 'Newer' }))
      .expect(201);
    const stale = await schedule({
      ...valid,
      entityId: other.storyId,
      revisionId: other.revisionId,
    }).expect(409);
    expect(stale.body.error.code).toBe('REVISION_NOT_LATEST');
  });

  it('cancel and reschedule turn the old job into a no-op', async () => {
    const a = await draftStory();
    const publishAt = inMinutes(3).toISOString();
    const created = await schedule({
      entityType: 'story',
      entityId: a.storyId,
      revisionId: a.revisionId,
      publishAt,
    }).expect(201);
    const id = created.body.data.id as number;
    const cancelled = await t.admin('post', `${BASE}/${id}/cancel`).expect(201);
    expect(cancelled.body.data).toMatchObject({
      status: 'cancelled',
      cancelledAt: expect.any(String),
    });
    await expect(runner.run(id, after(publishAt))).resolves.toBe('noop');
    expect(await storyStatus(a.storyId)).toBe('draft');
    const again = await t.admin('post', `${BASE}/${id}/cancel`).expect(409);
    expect(again.body.error.code).toBe('SCHEDULE_NOT_PENDING');
    await t
      .admin('patch', `${BASE}/${id}`)
      .send({ publishAt: inMinutes(10).toISOString() })
      .expect(409);

    const b = await draftStory();
    const first = await schedule({
      entityType: 'story',
      entityId: b.storyId,
      revisionId: b.revisionId,
      publishAt,
    }).expect(201);
    const bId = first.body.data.id as number;
    const later = inMinutes(30).toISOString();
    const moved = await t
      .admin('patch', `${BASE}/${bId}`)
      .send({ publishAt: later })
      .expect(200);
    expect(moved.body.data).toMatchObject({
      status: 'pending',
      publishAt: later,
    });
    const keys = queue
      .getJobsByName(JOB_NAMES.CMS_SCHEDULED_PUBLISH)
      .filter((j) => j.data.scheduleId === bId)
      .map((j) => j.options?.singletonKey);
    expect(new Set(keys).size).toBe(2);
    // The job of the old time is a no-op; the new one publishes.
    await expect(runner.run(bId, after(publishAt))).resolves.toBe('noop');
    expect(await storyStatus(b.storyId)).toBe('draft');
    await expect(runner.run(bId, after(later))).resolves.toBe('done');
    expect(await storyStatus(b.storyId)).toBe('published');

    const actions = await t.prisma.auditLog.findMany({
      where: {
        targetType: 'scheduled_publish',
        targetId: { in: [String(id), String(bId)] },
      },
      orderBy: { id: 'asc' },
      select: { action: true },
    });
    expect(actions.map((x) => x.action)).toEqual([
      'scheduled_publish.created',
      'scheduled_publish.cancelled',
      'scheduled_publish.created',
      'scheduled_publish.rescheduled',
      'scheduled_publish.done',
    ]);
  });

  it('fails without publishing when a newer revision exists at run time', async () => {
    const { storyId, revisionId } = await draftStory();
    const publishAt = inMinutes(2).toISOString();
    const created = await schedule({
      entityType: 'story',
      entityId: storyId,
      revisionId,
      publishAt,
    }).expect(201);
    const id = created.body.data.id as number;
    // Edited after scheduling: the new revision is not reviewed yet.
    await t
      .admin('post', `/admin/cms/stories/${storyId}/revisions`)
      .send(t.storyPayload(levelId, { title: 'Chưa duyệt' }))
      .expect(201);
    await expect(runner.run(id, after(publishAt))).resolves.toBe('failed');
    expect(await row(id)).toMatchObject({
      status: 'failed',
      lastError: { status: 409, code: 'REVISION_NOT_LATEST' },
    });
    expect(await storyStatus(storyId)).toBe('draft');
    expect(await publicHas(storyId)).toBe(false);
    await expect(
      t.prisma.auditLog.findFirst({
        where: { targetType: 'scheduled_publish', targetId: String(id) },
        orderBy: { id: 'desc' },
        select: { action: true },
      }),
    ).resolves.toEqual({ action: 'scheduled_publish.failed' });
    // A failed job is not retried.
    await expect(runner.run(id, after(publishAt))).resolves.toBe('noop');
  });

  it('fails with 401 when the requester lost the admin role', async () => {
    const service = t.app.get(ScheduledPublishService);
    const user = await t.prisma.user.create({
      data: {
        email: `m54-sched-${t.suffix}@example.com`,
        name: 'Scheduler',
        password: 'not-a-real-hash',
        role: 'admin',
      },
      select: { id: true },
    });
    const { storyId, revisionId } = await draftStory();
    const publishAt = inMinutes(2).toISOString();
    const created = (await service.create(
      { id: user.id, role: 'admin' },
      { entityType: 'story', entityId: storyId, revisionId, publishAt },
      { correlationId: 'm54-sched' },
    )) as { data: { id: number } };
    await t.prisma.user.update({
      where: { id: user.id },
      data: { role: 'user' },
    });
    await expect(runner.run(created.data.id, after(publishAt))).resolves.toBe(
      'failed',
    );
    expect(await row(created.data.id)).toMatchObject({
      status: 'failed',
      lastError: { status: 401 },
    });
    expect(await storyStatus(storyId)).toBe('draft');
  });

  it('re-checks the actor inside the transaction (401, no writes)', async () => {
    const service = t.app.get(ScheduledPublishService);
    const { storyId, revisionId } = await draftStory();
    const pending = (await service.create(
      { id: t.adminId, role: 'admin' },
      {
        entityType: 'story',
        entityId: storyId,
        revisionId,
        publishAt: inMinutes(9).toISOString(),
      },
      { correlationId: 'm54-actor' },
    )) as { data: { id: number } };
    const other = await draftStory();
    for (const data of [
      { role: 'user' as const },
      { status: 'suspended' as const },
    ]) {
      const user = await t.prisma.user.create({
        data: {
          email: `m54-sched-${Object.keys(data)[0]}-${t.suffix}@example.com`,
          name: 'Demoted',
          password: 'not-a-real-hash',
          role: 'admin',
        },
        select: { id: true },
      });
      await t.prisma.user.update({ where: { id: user.id }, data });
      const actor = { id: user.id, role: 'admin' };
      const snapshot = () =>
        Promise.all([
          t.prisma.scheduledPublish.findMany({ orderBy: { id: 'asc' } }),
          t.prisma.auditLog.count(),
        ]);
      const before = await snapshot();
      const ctx = { correlationId: 'm54-actor' };
      for (const run of [
        () =>
          service.create(
            actor,
            {
              entityType: 'story',
              entityId: other.storyId,
              revisionId: other.revisionId,
              publishAt: inMinutes(9).toISOString(),
            },
            ctx,
          ),
        () =>
          service.reschedule(
            actor,
            pending.data.id,
            { publishAt: inMinutes(20).toISOString() },
            ctx,
          ),
        () => service.cancel(actor, pending.data.id, ctx),
      ]) {
        await expect(run()).rejects.toMatchObject({ status: 401 });
      }
      await expect(snapshot()).resolves.toEqual(before);
    }
  });

  it('fails a test schedule when the test changed after scheduling', async () => {
    const test = await t.prisma.test.create({
      data: {
        levelId,
        title: `M5.4 test ${t.suffix}`,
        duration: 30,
      },
      select: { id: true, updatedAt: true },
    });
    try {
      const base = {
        entityType: 'test',
        entityId: test.id,
        publishAt: inMinutes(2).toISOString(),
      };
      await schedule(base).expect(400);
      const stale = await schedule({
        ...base,
        expectedUpdatedAt: new Date(0).toISOString(),
      }).expect(409);
      expect(stale.body.error.code).toBe('TEST_CONCURRENT_UPDATE');
      const created = await schedule({
        ...base,
        expectedUpdatedAt: test.updatedAt.toISOString(),
      }).expect(201);
      await t.prisma.test.update({
        where: { id: test.id },
        data: { title: `M5.4 test changed ${t.suffix}` },
      });
      await expect(
        runner.run(created.body.data.id, after(base.publishAt)),
      ).resolves.toBe('failed');
      expect(await row(created.body.data.id)).toMatchObject({
        status: 'failed',
        lastError: { status: 409, code: 'TEST_CONCURRENT_UPDATE' },
      });
      await expect(
        t.prisma.test.findUniqueOrThrow({ where: { id: test.id } }),
      ).resolves.toMatchObject({ status: 'draft' });
    } finally {
      await t.prisma.test.update({
        where: { id: test.id },
        data: { status: 'archived', deletedAt: new Date() },
      });
    }
  });

  it.each(['40P01', '40001'])(
    'keeps a question and a test schedule pending when the publish loses a race (%s)',
    async (sqlState) => {
      const question = await t
        .admin('post', '/admin/cms/questions')
        .send({
          type: 'mcq',
          skill: 'reading',
          levelId,
          content: `M5.4 race ${sqlState} ${t.suffix}`,
          answers: {
            options: [
              { id: 'a', text: 'Xin chào' },
              { id: 'b', text: 'Tạm biệt' },
            ],
          },
          correctAnswer: { optionId: 'a' },
          explanation: '你好 là lời chào.',
        })
        .expect(201);
      const questionId = question.body.data.question.id as number;
      const revisionId = question.body.data.revision.id as number;
      await t
        .admin(
          'post',
          `/admin/cms/questions/${questionId}/revisions/${revisionId}/reviews`,
        )
        .send({ decision: 'approved' })
        .expect(201);
      const test = await t.prisma.test.create({
        data: { levelId, title: `M5.4 race ${t.suffix}`, duration: 30 },
        select: { id: true, updatedAt: true },
      });
      const publishAt = inMinutes(2).toISOString();
      try {
        const create = async (target: Record<string, unknown>) =>
          (await schedule({ ...target, publishAt }).expect(201)).body.data
            .id as number;
        const questionSchedule = await create({
          entityType: 'question',
          entityId: questionId,
          revisionId,
        });
        const testSchedule = await create({
          entityType: 'test',
          entityId: test.id,
          expectedUpdatedAt: test.updatedAt.toISOString(),
        });
        // PostgreSQL itself raises the error inside the real publish transaction.
        const spy = jest
          .spyOn(t.app.get(CmsTransactionCoordinator), 'checkpoint')
          .mockImplementation(async ({ transaction }) => {
            await transaction.$executeRawUnsafe(
              `DO $$ BEGIN RAISE EXCEPTION 'race' USING ERRCODE = '${sqlState}'; END $$`,
            );
          });
        try {
          for (const id of [questionSchedule, testSchedule]) {
            await expect(
              runner.run(id, after(publishAt)),
            ).rejects.toMatchObject({
              response: { code: 'CONTENT_CONCURRENT_UPDATE' },
            });
            expect(await row(id)).toMatchObject({
              status: 'pending',
              attempts: 1,
              lastError: null,
            });
          }
        } finally {
          spy.mockRestore();
        }
        // The sweeper sends both again, and the retry publishes the question.
        queue.clear();
        await runner.sweep(inMinutes(5));
        expect(
          queue
            .getJobsByName(JOB_NAMES.CMS_SCHEDULED_PUBLISH)
            .map((j) => j.data.scheduleId),
        ).toEqual(expect.arrayContaining([questionSchedule, testSchedule]));
        await expect(
          runner.run(questionSchedule, after(publishAt)),
        ).resolves.toBe('done');
      } finally {
        await t.prisma.scheduledPublish.updateMany({
          where: {
            status: 'pending',
            OR: [
              { entityType: 'question', entityId: questionId },
              { entityType: 'test', entityId: test.id },
            ],
          },
          data: { status: 'cancelled', cancelledAt: new Date() },
        });
        await t.prisma.test.update({
          where: { id: test.id },
          data: { status: 'archived', deletedAt: new Date() },
        });
        await t.prisma.question.update({
          where: { id: questionId },
          data: { status: 'archived', deletedAt: new Date() },
        });
      }
    },
  );

  it('sweeps only overdue pending schedules back onto the queue', async () => {
    const make = async (publishAt: string) => {
      const { storyId, revisionId } = await draftStory();
      const created = await schedule({
        entityType: 'story',
        entityId: storyId,
        revisionId,
        publishAt,
      }).expect(201);
      return created.body.data.id as number;
    };
    // Clear other specs' leftovers so the count below is exact.
    await t.prisma.scheduledPublish.updateMany({
      where: { status: 'pending' },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
    const overdue = await make(inMinutes(2).toISOString());
    const notYet = await make(inMinutes(4).toISOString());
    const cancelled = await make(inMinutes(2).toISOString());
    await t.admin('post', `${BASE}/${cancelled}/cancel`).expect(201);
    const done = await make(inMinutes(2).toISOString());
    const failed = await make(inMinutes(2).toISOString());
    await t.prisma.scheduledPublish.update({
      where: { id: done },
      data: { status: 'done', completedAt: new Date() },
    });
    await t.prisma.scheduledPublish.update({
      where: { id: failed },
      data: { status: 'failed' },
    });
    queue.clear();
    await expect(runner.sweep(new Date())).resolves.toBe(0);
    // 5 min later: `overdue` is 3 min past due, `notYet` only 1 min (< grace).
    await expect(runner.sweep(inMinutes(5))).resolves.toBe(1);
    expect(
      queue
        .getJobsByName(JOB_NAMES.CMS_SCHEDULED_PUBLISH)
        .map((j) => j.data.scheduleId),
    ).toEqual([overdue]);
    for (const id of [overdue, notYet]) {
      await t.admin('post', `${BASE}/${id}/cancel`).expect(201);
    }
  });

  it('marks a schedule failed after repeated infrastructure errors', async () => {
    const { storyId, revisionId } = await draftStory();
    const publishAt = inMinutes(2).toISOString();
    const created = await schedule({
      entityType: 'story',
      entityId: storyId,
      revisionId,
      publishAt,
    }).expect(201);
    const id = created.body.data.id as number;
    const spy = jest
      .spyOn(t.app.get(StoryAuthoringService), 'publishStoryRevision')
      .mockRejectedValue(new TypeError('snapshot broken'));
    try {
      for (let attempt = 1; attempt < 5; attempt += 1) {
        await expect(runner.run(id, after(publishAt))).rejects.toThrow(
          'snapshot broken',
        );
        expect(await row(id)).toMatchObject({
          status: 'pending',
          attempts: attempt,
        });
      }
      await expect(runner.run(id, after(publishAt))).resolves.toBe('failed');
    } finally {
      spy.mockRestore();
    }
    expect(await row(id)).toMatchObject({
      status: 'failed',
      attempts: 5,
      lastError: { status: 500, code: 'SCHEDULE_PUBLISH_ERROR' },
    });
    await expect(
      t.prisma.auditLog.findFirst({
        where: { targetType: 'scheduled_publish', targetId: String(id) },
        orderBy: { id: 'desc' },
        select: { action: true, correlationId: true },
      }),
    ).resolves.toEqual({
      action: 'scheduled_publish.failed',
      correlationId: `scheduled-publish:${id}`,
    });
    expect(await storyStatus(storyId)).toBe('draft');
    queue.clear();
    await runner.sweep(inMinutes(10));
    expect(
      queue
        .getJobsByName(JOB_NAMES.CMS_SCHEDULED_PUBLISH)
        .filter((j) => j.data.scheduleId === id),
    ).toHaveLength(0);
  });

  it('a re-run after a committed test publish ends done, not failed', async () => {
    const test = await t.prisma.test.create({
      data: { levelId, title: `M5.4 rerun ${t.suffix}`, duration: 30 },
      select: { id: true, updatedAt: true },
    });
    try {
      const publishAt = inMinutes(2).toISOString();
      const created = await schedule({
        entityType: 'test',
        entityId: test.id,
        expectedUpdatedAt: test.updatedAt.toISOString(),
        publishAt,
      }).expect(201);
      const id = created.body.data.id as number;
      // The publish transaction commits, then the job dies before `done`.
      const spy = jest
        .spyOn(t.app.get(TestAuthoringService), 'publishTest')
        .mockImplementationOnce(async (actor, testId, _dto, context) => {
          await t.prisma.$transaction([
            t.prisma.test.update({
              where: { id: testId },
              data: { status: 'published', publishedAt: new Date() },
            }),
            t.prisma.auditLog.create({
              data: {
                actorId: actor.id,
                action: 'test.published',
                targetType: 'test',
                targetId: String(testId),
                correlationId: context.correlationId,
              },
            }),
          ]);
          throw new Error('connection lost');
        });
      try {
        await expect(runner.run(id, after(publishAt))).rejects.toThrow(
          'connection lost',
        );
        await expect(runner.run(id, after(publishAt))).resolves.toBe('done');
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
      }
      expect(await row(id)).toMatchObject({ status: 'done', lastError: null });
    } finally {
      await t.prisma.test.update({
        where: { id: test.id },
        data: { status: 'archived', deletedAt: new Date() },
      });
    }
  });

  it('lists pending schedules first, then the most recent finished ones (cap 200)', async () => {
    const old = new Date('2026-01-01T00:00:00.000Z');
    await t.prisma.scheduledPublish.createMany({
      data: Array.from({ length: 201 }, (_, i) => ({
        entityType: 'story' as const,
        entityId: 900_000 + i,
        publishAt: new Date(old.getTime() + i * MINUTE),
        status: 'done' as const,
        requestedById: t.adminId,
      })),
    });
    const { storyId, revisionId } = await draftStory();
    const pending = await t
      .admin('post', BASE)
      .send({
        entityType: 'story',
        entityId: storyId,
        revisionId,
        publishAt: inMinutes(30).toISOString(),
      })
      .expect(201);
    const list = await t.admin('get', BASE).expect(200);
    const rows = list.body.data as Array<{
      id: number;
      status: string;
      publishAt: string;
    }>;
    expect(rows).toHaveLength(200);
    expect(rows[0]).toMatchObject({
      id: pending.body.data.id,
      status: 'pending',
    });
    // Finished rows come newest first, so the oldest one drops off the cap.
    const finished = rows
      .slice(1)
      .map((row) => new Date(row.publishAt).getTime());
    expect(finished).toEqual([...finished].sort((a, b) => b - a));
    expect(finished).not.toContain(old.getTime());
    await t
      .admin('post', `${BASE}/${pending.body.data.id as number}/cancel`)
      .expect(201);
    await t.prisma.scheduledPublish.deleteMany({
      where: { entityId: { gte: 900_000, lt: 900_201 } },
    });
  });

  it('boots WorkerModule with the scheduled publish job (DI)', async () => {
    const worker = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    try {
      expect(worker.get(ScheduledPublishJob)).toBeInstanceOf(
        ScheduledPublishJob,
      );
      expect(worker.get(ScheduledPublishRunner)).toBeInstanceOf(
        ScheduledPublishRunner,
      );
    } finally {
      await worker.close();
    }
  });
});
