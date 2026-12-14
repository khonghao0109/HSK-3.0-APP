/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  archivePlaceholderLessons,
  findTemporaryContent,
  TEMP_LESSON_DESCRIPTION_PREFIX,
} from '../src/modules/content-release/placeholder-content';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * GĐ4-CLOSE M1.3: script lưu trữ placeholder của `seed:learning` qua API CMS
 * và lệnh kiểm "còn nội dung Temporary đã xuất bản".
 */
describe('placeholder archive (M1.3) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let deps: { apiBaseUrl: string; adminToken: string };
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const lessonIds: number[] = [];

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
    const credentials = {
      email: `m13-admin-${suffix}@example.com`,
      password: 'StrongPassword123!',
    };
    const registered = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(credentials)
      .expect(201);
    await prisma.user.update({
      where: { id: registered.body.data.user.id as number },
      data: { role: 'admin' },
    });
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send(credentials)
      .expect(201);
    deps = {
      apiBaseUrl: `${await app.getUrl()}/api/v1`,
      adminToken: login.body.data.accessToken as string,
    };
  });

  afterAll(async () => {
    try {
      const archived = { status: 'archived' as const, deletedAt: new Date() };
      const ids = { in: lessonIds };
      await prisma?.topic.updateMany({
        where: { lessonId: ids },
        data: archived,
      });
      // The slugs are the real seed's; give them back for other suites.
      for (const id of lessonIds) {
        await prisma?.lesson.update({
          where: { id },
          data: { ...archived, slug: `m13-done-${suffix}-${id}` },
        });
      }
    } finally {
      await app?.close();
    }
  });

  async function level(code: string, orderIndex: number) {
    return prisma.level.upsert({
      where: { code },
      update: {},
      create: {
        name: code,
        code,
        orderIndex,
        minBand: orderIndex,
        maxBand: orderIndex,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
  }

  async function lesson(
    levelId: number,
    slug: string,
    description: string,
    topicTitles: string[],
  ) {
    const created = await prisma.lesson.create({
      data: {
        levelId,
        slug,
        title: slug,
        description,
        orderIndex: 900_000 + lessonIds.length,
        status: 'published',
        publishedAt: new Date(),
        topics: {
          create: topicTitles.map((title, index) => ({
            title,
            orderIndex: index + 1,
            content: [{ type: 'text', value: 'Practice reading.' }],
            status: 'published' as const,
          })),
        },
      },
      select: { id: true },
    });
    lessonIds.push(created.id);
    return created.id;
  }

  const state = (id: number) =>
    prisma.lesson.findUniqueOrThrow({
      where: { id },
      select: { status: true, topics: { select: { status: true } } },
    });

  it('archives only the placeholders of the requested levels, twice without change, and the check then passes them', async () => {
    const hsk1 = await level('HSK1', 1);
    const hsk2 = await level('HSK2', 2);
    const temporary = `${TEMP_LESSON_DESCRIPTION_PREFIX} HSK1 learning flow.`;
    const seedTopics = ['Vocabulary Overview', 'Practice Notes'];
    const placeholder = await lesson(
      hsk1.id,
      'hsk1-lesson-1',
      temporary,
      seedTopics,
    );
    // Same slug shape, but someone wrote a real lesson into it: never touched.
    const rewritten = await lesson(hsk1.id, 'hsk1-lesson-2', 'Bài thật', [
      'Chào hỏi',
    ]);
    // Still described as temporary, but an editor added a real topic.
    const mixed = await lesson(hsk1.id, 'hsk1-lesson-4', temporary, [
      ...seedTopics,
      'Chào hỏi',
    ]);
    const otherLevel = await lesson(
      hsk2.id,
      'hsk2-lesson-1',
      temporary,
      seedTopics,
    );

    const found = async () =>
      (await findTemporaryContent(prisma))
        .filter(
          (row) => row.lessonId !== null && lessonIds.includes(row.lessonId),
        )
        .map((row) => `${row.kind}:${row.lessonId}`)
        .sort();
    const all = [placeholder, otherLevel, mixed]
      .flatMap((id) => [`lesson:${id}`, `topic:${id}`, `topic:${id}`])
      .concat(`topic:${mixed}`);
    expect(await found()).toEqual([...all].sort());

    const dry = await archivePlaceholderLessons(deps, {
      levels: ['HSK1'],
      dryRun: true,
    });
    expect(dry).toMatchObject({ lessons: 1, topics: 2 });
    expect((await state(placeholder)).status).toBe('published');

    const first = await archivePlaceholderLessons(deps, { levels: ['HSK1'] });
    expect(first).toMatchObject({
      lessons: 1,
      topics: 2,
      skipped: [{ slug: 'hsk1-lesson-2' }, { slug: 'hsk1-lesson-4' }],
    });
    expect(await state(placeholder)).toEqual({
      status: 'archived',
      topics: [{ status: 'archived' }, { status: 'archived' }],
    });
    expect((await state(rewritten)).status).toBe('published');
    expect(await state(mixed)).toEqual({
      status: 'published',
      topics: Array(3).fill({ status: 'published' }),
    });
    expect((await state(otherLevel)).status).toBe('published');
    // Archived through the CMS, so there is an audit row per item.
    expect(
      await prisma.auditLog.count({
        where: { action: 'lesson.archived', targetId: String(placeholder) },
      }),
    ).toBe(1);

    const again = await archivePlaceholderLessons(deps, { levels: ['HSK1'] });
    expect(again).toMatchObject({ lessons: 0, topics: 0 });
    expect(await found()).toEqual(
      all.filter((row) => !row.endsWith(`:${placeholder}`)).sort(),
    );
  });

  it('reports a published topic left under an archived placeholder, and a Temporary story', async () => {
    const hsk1 = await level('HSK1', 1);
    const id = await lesson(
      hsk1.id,
      'hsk1-lesson-3',
      `${TEMP_LESSON_DESCRIPTION_PREFIX} HSK1 learning flow.`,
      ['Practice Notes'],
    );
    await prisma.lesson.update({
      where: { id },
      data: { status: 'archived', deletedAt: new Date() },
    });
    const story = await prisma.story.create({
      data: {
        levelId: hsk1.id,
        title: `HSK1 Story ${suffix}`,
        slug: `m13-story-${suffix}`,
        content: [{ type: 'text', value: 'Temporary short story for HSK1.' }],
        status: 'published',
      },
    });
    try {
      const rows = await findTemporaryContent(prisma);
      expect(rows.filter((row) => row.lessonId === id)).toMatchObject([
        { kind: 'topic' },
      ]);
      expect(rows.filter((row) => row.kind === 'story')).toContainEqual(
        expect.objectContaining({ id: story.id, label: story.slug }),
      );
    } finally {
      await prisma.story.delete({ where: { id: story.id } });
    }
  });
});
