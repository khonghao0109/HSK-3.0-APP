/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import {
  buildAnyLessonReadyWhere,
  buildLessonReadyWhere,
} from '../src/common/policies/lesson-readiness.policy';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { OBJECT_STORAGE } from '../src/infrastructure/storage/object-storage.port';
import { InMemoryObjectStorageAdapter } from '../src/infrastructure/storage/in-memory-object-storage.adapter';
import { DataExportJob } from '../src/modules/user/jobs/data-export.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * ADR-009 C3b-1: a ready lesson without a Level lives only in its course.
 * Routes that predate courses never show it. Fixtures are new courses, units
 * and lessons of this suite only (no Level is created or changed except the
 * HSK4 status flip in [N6], restored at once), archived in `afterAll`.
 */
/**
 * Lesson ids a learner route shows: entries of a `lessons` array, any
 * `lessonId` field (`nextLesson`, home entries) and the entries of a `data`
 * list (`/lessons`, `/learning/lessons`). GĐ5-TAIL B5: never a bare `id`
 * elsewhere, which may be a Level's (HSK7_9 has id 2).
 */
function lessonIdsIn(body: unknown): unknown[] {
  const ids: unknown[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'lessonId') ids.push(child);
      if (key === 'lessons' && Array.isArray(child)) {
        for (const lesson of child) ids.push((lesson as { id?: unknown }).id);
      }
      walk(child);
    }
  };
  const data = (body as { data?: unknown } | null)?.data;
  if (Array.isArray(data)) {
    for (const lesson of data) ids.push((lesson as { id?: unknown }).id);
  }
  walk(body);
  return ids;
}

function expectLessonAbsent(body: unknown, lessonId: number) {
  expect(lessonIdsIn(body)).not.toContain(lessonId);
}

describe('Course lesson without a Level (ADR-009 C3b-1) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let lessonId: number;
  let draftUnitLessonId: number;
  let draftCourseLessonId: number;
  const createdLessonIds: number[] = [];
  const createdCourseIds: number[] = [];

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const code = `C3B1_TB_${suffix}`.replace(/-/g, '_');
  const password = 'StrongPassword123!';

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
    await app.init();
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);

    const course = await createCourse(code, 'published');
    const unit = await createUnit(course, 1, 'published');
    const draftUnit = await createUnit(course, 2, 'draft');
    const draftCourse = await createCourse(`${code}_DRAFT`, 'draft');
    const draftCourseUnit = await createUnit(draftCourse, 1, 'published');
    lessonId = await createLesson(unit, 'ready');
    draftUnitLessonId = await createLesson(draftUnit, 'draft-unit');
    draftCourseLessonId = await createLesson(draftCourseUnit, 'draft-course');
  });

  afterAll(async () => {
    // A failed beforeAll leaves prisma unset; the app must still close or Jest hangs.
    try {
      if (prisma) {
        await prisma.lesson.updateMany({
          where: { id: { in: createdLessonIds } },
          data: { status: 'archived', deletedAt: new Date() },
        });
        await prisma.course.updateMany({
          where: { id: { in: createdCourseIds } },
          data: { status: 'archived', deletedAt: new Date() },
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('[N1] shows the lesson in its course only', async () => {
    const learner = await register('n1');
    const course = await get(learner.token, `/learning/courses/${code}`).expect(
      200,
    );
    const ids = (
      course.body.data.units as Array<{ lessons: Array<{ id: number }> }>
    ).flatMap((unit) => unit.lessons.map((lesson) => lesson.id));
    expect(ids).toEqual([lessonId]);
    expect(course.body.data.progress).toEqual({
      completedLessons: 0,
      totalLessons: 1,
    });
  });

  // C3b-3: activity, /learning/lessons/:id and /progress/lessons* now serve
  // the lesson (course-lesson-activity.e2e-spec.ts); the rest still hide it.
  it('[N2] keeps the lesson off the routes that predate courses', async () => {
    const learner = await register('n2');
    await prisma.progress.create({
      data: { userId: learner.userId, lessonId, status: 'learning' },
    });
    const absent = (body: unknown) => expectLessonAbsent(body, lessonId);

    absent((await get(learner.token, '/learning/path').expect(200)).body);
    absent((await get(learner.token, '/learning/home').expect(200)).body);
    // Both lists take a required levelId; scan them for every Level.
    for (const level of await prisma.level.findMany({ select: { id: true } })) {
      for (const path of ['/lessons', '/learning/lessons']) {
        for (const page of await allPages(
          learner.token,
          `${path}?levelId=${level.id}`,
        )) {
          absent(page);
        }
      }
    }
    await get(learner.token, `/lessons/${lessonId}`).expect(404);
  });

  it('[N2b] finds the lesson only where lessons are, never in a Level with the same id (GĐ5-TAIL B5)', () => {
    const levelOnly = {
      success: true,
      data: {
        levels: [{ id: 2, code: 'HSK7_9', lessonCount: 0, lessons: [] }],
        nextLesson: null,
      },
    };
    expect(() => expectLessonAbsent(levelOnly, 2)).not.toThrow();
    // Still red wherever a lesson does show.
    for (const shown of [
      { data: { levels: [{ id: 9, lessons: [{ id: 2, title: 'x' }] }] } },
      { data: { nextLesson: { lessonId: 2, title: 'x' } } },
      { data: [{ id: 2, title: 'x' }], meta: { page: 1 } },
    ]) {
      expect(() => expectLessonAbsent(shown, 2)).toThrow();
    }
  });

  it('[N3] starts the lesson through its course (C3b-3)', async () => {
    const learner = await register('n3');
    const response = await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/start`)
      .set('Authorization', `Bearer ${learner.token}`)
      .set('Idempotency-Key', `n3-${suffix}`)
      .send({})
      .expect(201);
    expect(response.body.data).toMatchObject({ lessonId, status: 'learning' });
    await expect(
      prisma.progress.count({ where: { userId: learner.userId } }),
    ).resolves.toBe(1);
  });

  it('[N4] lets the CMS list and read the lesson', async () => {
    const admin = await register('n4');
    await prisma.user.update({
      where: { id: admin.userId },
      data: { role: 'admin' },
    });
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailOf('n4'), password })
      .expect(201);
    const token = login.body.data.accessToken as string;

    const pages = await allPages(token, '/admin/cms/lessons');
    const listed = pages
      .flatMap((page) => (page as { data: Array<{ id: number }> }).data)
      .find((lesson) => lesson.id === lessonId);
    expect(listed).toMatchObject({ id: lessonId, levelId: null });

    const detail = await get(token, `/admin/cms/lessons/${lessonId}`).expect(
      200,
    );
    expect(detail.body.data.lesson).toMatchObject({
      id: lessonId,
      levelId: null,
    });
  });

  it('[N5] exports a learner with Progress on the lesson', async () => {
    const learner = await register('n5');
    await prisma.progress.create({
      data: { userId: learner.userId, lessonId, status: 'learning' },
    });
    const requested = await request(app.getHttpServer())
      .post('/api/v1/users/me/data-exports')
      .set('Authorization', `Bearer ${learner.token}`)
      .expect(202);
    const exportId = requested.body.data.exportId as number;
    const storage = app.get<InMemoryObjectStorageAdapter>(OBJECT_STORAGE);
    await expect(
      new DataExportJob(null, prisma, storage).process({ exportId }),
    ).resolves.toBe(true);
    await expect(
      prisma.dataExportJob.findUniqueOrThrow({
        where: { id: exportId },
        select: { status: true },
      }),
    ).resolves.toEqual({ status: 'completed' });

    const download = await get(
      learner.token,
      `/users/me/data-exports/${exportId}/download`,
    ).expect(200);
    const payload = JSON.parse(download.text) as {
      progresses: Array<{ lessonId: number }>;
    };
    expect(payload.progresses.map((row) => row.lessonId)).toEqual([lessonId]);
  });

  it('[N6] applies the four readiness cases on the database', async () => {
    const hsk4 = await prisma.level.findUnique({
      where: { code: 'HSK4' },
      select: { id: true, status: true, publishedAt: true, deletedAt: true },
    });
    const withoutLevel = [lessonId, draftUnitLessonId, draftCourseLessonId];
    const ready = async (ids: number[]) =>
      (
        await prisma.lesson.findMany({
          where: buildAnyLessonReadyWhere({ id: { in: ids } }),
          select: { id: true },
        })
      ).map((row) => row.id);

    // No Level: only the lesson whose unit and course are both public.
    await expect(ready(withoutLevel)).resolves.toEqual([lessonId]);
    // Routes that predate courses see none of them.
    await expect(
      prisma.lesson.count({
        where: buildLessonReadyWhere({ id: { in: withoutLevel } }),
      }),
    ).resolves.toBe(0);

    // With a Level: public Level ready, hidden Level not.
    const level =
      hsk4 ??
      (await prisma.level.create({
        data: {
          code: 'HSK4',
          name: 'HSK4',
          orderIndex: 4,
          minBand: 4,
          maxBand: 4,
        },
        select: { id: true, status: true, publishedAt: true, deletedAt: true },
      }));
    const levelLesson = await createLesson(null, 'with-level', level.id);
    try {
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'published', publishedAt: new Date(), deletedAt: null },
      });
      await expect(ready([levelLesson])).resolves.toEqual([levelLesson]);
      await prisma.level.update({
        where: { id: level.id },
        data: { status: 'draft' },
      });
      await expect(ready([levelLesson])).resolves.toEqual([]);
    } finally {
      await prisma.level.update({
        where: { id: level.id },
        data: {
          status: level.status,
          publishedAt: level.publishedAt,
          deletedAt: level.deletedAt,
        },
      });
    }
  });

  it('[N7] hides a lesson whose only topic is key text when its course turns keyTextVisible off (Q363)', async () => {
    const keyCode = `${code}_KEYOFF`;
    const course = await createCourse(keyCode, 'published');
    const unit = await createUnit(course, 1, 'published');
    const keyOnly = await createLesson(unit, 'key-only', null, 'key_text');
    const learner = await register('n7');
    const courseLessons = async () =>
      (
        (await get(learner.token, `/learning/courses/${keyCode}`).expect(200))
          .body.data.units as Array<{ lessons: Array<{ id: number }> }>
      ).flatMap((row) => row.lessons.map((lesson) => lesson.id));
    const ready = async () =>
      (
        await prisma.lesson.findMany({
          where: buildAnyLessonReadyWhere({ id: keyOnly }),
          select: { id: true },
        })
      ).map((row) => row.id);

    await expect(courseLessons()).resolves.toEqual([keyOnly]);
    await expect(ready()).resolves.toEqual([keyOnly]);

    await prisma.course.update({
      where: { id: course },
      data: { keyTextVisible: false },
    });
    await get(learner.token, `/learning/lessons/${keyOnly}`).expect(404);
    await get(learner.token, `/learning/lessons/${keyOnly}/activity`).expect(
      404,
    );
    await expect(courseLessons()).resolves.toEqual([]);
    await expect(ready()).resolves.toEqual([]);

    await prisma.course.update({
      where: { id: course },
      data: { keyTextVisible: true },
    });
    await get(learner.token, `/learning/lessons/${keyOnly}`).expect(200);
    await expect(courseLessons()).resolves.toEqual([keyOnly]);
  });

  async function createCourse(
    courseCode: string,
    status: 'published' | 'draft',
  ) {
    const course = await prisma.course.create({
      data: {
        code: courseCode,
        kind: 'textbook',
        curriculumVersion: 'HSK_2_0',
        title: courseCode,
        orderIndex: 800_000 + Math.floor(Math.random() * 90_000),
        status,
      },
      select: { id: true },
    });
    createdCourseIds.push(course.id);
    return course.id;
  }

  async function createUnit(
    courseId: number,
    orderIndex: number,
    status: 'published' | 'draft',
  ) {
    const unit = await prisma.courseUnit.create({
      data: { courseId, orderIndex, title: `Unit ${orderIndex}`, status },
      select: { id: true },
    });
    return unit.id;
  }

  async function createLesson(
    courseUnitId: number | null,
    slug: string,
    levelId: number | null = null,
    topicType: 'key_text' | null = null,
  ) {
    const lesson = await prisma.lesson.create({
      data: {
        // ADR-009 C4: no unit means the HSK3_TOPIC unit of the Level (trigger).
        courseUnitId: courseUnitId ?? undefined,
        levelId,
        title: `No-level lesson ${slug}`,
        orderIndex: levelId === null ? 1 : 950,
        slug: `c3b1-${slug}-${suffix}`,
        status: 'published',
        publishedAt: new Date(),
        topics: {
          create: {
            title: `Topic ${slug}`,
            ...(topicType ? { type: topicType } : {}),
            content: [{ type: 'text', value: 'C3b-1' }],
            orderIndex: 1,
            status: 'published',
            publishedAt: new Date(),
          },
        },
      },
      select: { id: true },
    });
    createdLessonIds.push(lesson.id);
    return lesson.id;
  }

  async function allPages(token: string, path: string): Promise<unknown[]> {
    const pages: unknown[] = [];
    for (let page = 1; ; page += 1) {
      const response = await get(
        token,
        `${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=100`,
      ).expect(200);
      pages.push(response.body);
      const total = (
        response.body.meta as { pagination?: { totalPages: number } }
      ).pagination?.totalPages;
      if (total === undefined) throw new Error(`${path} is not paginated`);
      if (page >= total) return pages;
    }
  }

  function get(token: string, path: string) {
    return request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  function emailOf(label: string) {
    return `c3b1-${label}-${suffix}@example.com`;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: emailOf(label), password, name: label })
      .expect(201);
    return {
      token: response.body.data.accessToken as string,
      userId: response.body.data.user.id as number,
    };
  }
});
