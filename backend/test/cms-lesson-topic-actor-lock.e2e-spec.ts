/// <reference types="jest" />

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { CmsService } from '../src/modules/cms/cms.service';
import { CreateLessonDto } from '../src/modules/cms/dto/create-lesson.dto';
import { CreateTopicDto } from '../src/modules/cms/dto/create-topic.dto';
import { ReviewRevisionDto } from '../src/modules/cms/dto/review-revision.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * GĐ78 Pha S: every Lesson/Topic write re-checks the actor inside its
 * transaction (`lockActiveCmsActor`), like Question/Test/Exercise/Course do.
 * A JWT minted while the user was an active admin must not write once the
 * account is demoted or suspended.
 */
describe('CMS Lesson/Topic writes lock the active admin actor', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cms: CmsService;
  let adminActor: { id: number; role: string };
  let levelId: number;
  let unitId: number;
  let lessonId: number;
  let lessonRevisionId: number;
  let topicId: number;
  let topicRevisionId: number;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const ctx = { correlationId: `gd78-actor-lock-${suffix}` };

  const lessonDto = (n: number) =>
    ({
      levelId,
      title: `Actor lock ${n}`,
      description: 'Actor lock lesson',
      orderIndex: 900 + n,
      slug: `actor-lock-${suffix}-${n}`,
    }) as CreateLessonDto;
  const topicDto = (overrides: Record<string, unknown> = {}) =>
    ({
      lessonId,
      title: 'Actor lock topic',
      type: 'vocabulary',
      content: [{ type: 'text', value: 'Ready.' }],
      orderIndex: 1,
      isPremium: false,
      isLocked: false,
      ...overrides,
    }) as CreateTopicDto;

  async function makeUser(tag: string, role: 'admin' | 'user') {
    const user = await prisma.user.create({
      data: {
        email: `actor-lock-${tag}-${suffix}@example.com`,
        name: `Actor lock ${tag}`,
        password: 'not-a-real-hash',
        role,
      },
      select: { id: true },
    });
    return user.id;
  }

  async function snapshot() {
    const [lessons, topics, revisions, reviews, audits, lesson, topic] =
      await Promise.all([
        prisma.lesson.count(),
        prisma.topic.count(),
        prisma.contentRevision.count(),
        prisma.contentReview.count(),
        prisma.auditLog.count(),
        prisma.lesson.findUniqueOrThrow({
          where: { id: lessonId },
          select: { status: true, deletedAt: true, updatedAt: true },
        }),
        prisma.topic.findUniqueOrThrow({
          where: { id: topicId },
          select: { status: true, deletedAt: true, updatedAt: true },
        }),
      ]);
    return { lessons, topics, revisions, reviews, audits, lesson, topic };
  }

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    cms = app.get(CmsService);

    const level = await prisma.level.upsert({
      where: { code: 'HSK6' },
      update: {},
      create: {
        code: 'HSK6',
        name: 'HSK 6',
        orderIndex: 6,
        minBand: 6,
        maxBand: 6,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    levelId = level.id;
    const course = await prisma.course.create({
      data: {
        code: `ACTOR_LOCK_${suffix.replace(/\D/g, '')}`.slice(0, 40),
        kind: 'specialty',
        title: 'Actor lock course',
        orderIndex: 900_000 + Math.floor(Math.random() * 90_000),
      },
      select: { id: true },
    });
    const unit = await prisma.courseUnit.create({
      data: { courseId: course.id, orderIndex: 1, title: 'Unit 1' },
      select: { id: true },
    });
    unitId = unit.id;

    adminActor = { id: await makeUser('admin', 'admin'), role: 'admin' };
    const lesson = await cms.createLesson(adminActor, lessonDto(1), ctx);
    lessonId = lesson.data.lesson.id;
    lessonRevisionId = lesson.data.revision.id;
    const topic = await cms.createTopic(adminActor, topicDto(), ctx);
    topicId = topic.data.topic.id;
    topicRevisionId = topic.data.revision.id;
  });

  afterAll(async () => {
    await app.close();
  });

  type Mutation = [
    string,
    (actor: { id: number; role: string }) => Promise<unknown>,
  ];
  const approve = { decision: 'approved' } as ReviewRevisionDto;
  const mutations: Mutation[] = [
    ['createLesson', (a) => cms.createLesson(a, lessonDto(2), ctx)],
    [
      'createCourseUnitLesson',
      (a) =>
        cms.createCourseUnitLesson(
          a,
          unitId,
          {
            title: 'Unit lesson',
            orderIndex: 1,
            slug: `actor-lock-unit-${suffix}`,
          },
          ctx,
        ),
    ],
    [
      'createLessonRevision',
      (a) =>
        cms.createLessonRevision(
          a,
          lessonId,
          {
            title: 'Changed',
            orderIndex: 901,
            slug: `actor-lock-${suffix}-1`,
          },
          ctx,
        ),
    ],
    [
      'reviewLessonRevision',
      (a) =>
        cms.reviewLessonRevision(a, lessonId, lessonRevisionId, approve, ctx),
    ],
    [
      'publishLessonRevision',
      (a) => cms.publishLessonRevision(a, lessonId, lessonRevisionId, ctx),
    ],
    ['archiveLesson', (a) => cms.archiveLesson(a, lessonId, ctx)],
    [
      'setLessonImages',
      (a) => cms.setLessonImages(a, lessonId, { coverImageId: null }, ctx),
    ],
    [
      'createTopic',
      (a) => cms.createTopic(a, topicDto({ orderIndex: 2 }), ctx),
    ],
    [
      'createTopicRevision',
      (a) =>
        cms.createTopicRevision(
          a,
          topicId,
          topicDto({ title: 'Changed topic' }),
          ctx,
        ),
    ],
    [
      'reviewTopicRevision',
      (a) => cms.reviewTopicRevision(a, topicId, topicRevisionId, approve, ctx),
    ],
    [
      'publishTopicRevision',
      (a) => cms.publishTopicRevision(a, topicId, topicRevisionId, ctx),
    ],
    ['archiveTopic', (a) => cms.archiveTopic(a, topicId, ctx)],
  ];

  it.each(mutations)(
    '%s rejects an admin demoted after the token was issued (401, no writes)',
    async (_name, run) => {
      const id = await makeUser(`demoted-${_name}`, 'admin');
      await prisma.user.update({ where: { id }, data: { role: 'user' } });
      const before = await snapshot();
      await expect(run({ id, role: 'admin' })).rejects.toMatchObject({
        status: 401,
      });
      await expect(snapshot()).resolves.toEqual(before);
    },
  );

  it.each(mutations)(
    '%s rejects a suspended admin (401, no writes)',
    async (_name, run) => {
      const id = await makeUser(`suspended-${_name}`, 'admin');
      await prisma.user.update({
        where: { id },
        data: { status: 'suspended' },
      });
      const before = await snapshot();
      await expect(run({ id, role: 'admin' })).rejects.toMatchObject({
        status: 401,
      });
      await expect(snapshot()).resolves.toEqual(before);
    },
  );

  it('an active admin can still review and publish (lock does not block the happy path)', async () => {
    await cms.reviewTopicRevision(
      adminActor,
      topicId,
      topicRevisionId,
      approve,
      ctx,
    );
    const published = await cms.publishTopicRevision(
      adminActor,
      topicId,
      topicRevisionId,
      ctx,
    );
    expect(published.data.topic.status).toBe('published');
  });
});
