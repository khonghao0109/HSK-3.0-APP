/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { ContentStatus } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.8a A2: video lifecycle on the CMS revision workflow — create, PATCH while
 * no revision, "Gửi duyệt" (idempotent), review, publish, archive — plus the
 * admin list filters and counts.
 */
describe('CMS video lifecycle E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let learnerToken: string;
  let levelId: number;
  // HSK2 is shared with other suites: put back whatever state it had.
  let levelBefore: { status: ContentStatus; deletedAt: Date | null } | null;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const base = '/api/v1/admin/cms/videos';

  const send = (
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    token = adminToken,
  ) => {
    const call = request(app.getHttpServer())
      [method](`${base}${path}`)
      .set('Authorization', `Bearer ${token}`);
    return body ? call.send(body) : call;
  };
  const metadata = (overrides: Record<string, unknown> = {}) => ({
    youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    title: `Đặt phòng khách sạn ${suffix}`,
    channel: 'Hán Lộ Studio',
    levelId,
    orderIndex: 1,
    ...overrides,
  });
  const lines = [
    {
      startMs: 4000,
      endMs: 8000,
      hanzi: '您好',
      pinyin: 'nín hǎo',
      meaningVi: 'Xin chào',
    },
    { startMs: 9000, endMs: 14000, hanzi: '好的' },
  ];
  const create = async (overrides: Record<string, unknown> = {}) =>
    (await send('post', '', metadata(overrides)).expect(201)).body.data.video
      .id as number;
  const submit = (id: number, body: object = { ...metadata(), lines }) =>
    send('post', `/${id}/revisions`, body);
  const review = (id: number, revisionId: number, decision = 'approved') =>
    send('post', `/${id}/revisions/${revisionId}/reviews`, { decision }).expect(
      201,
    );
  const publish = (id: number, revisionId: number) =>
    send('post', `/${id}/revisions/${revisionId}/publish`);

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
    levelBefore = await prisma.level.findUnique({
      where: { code: 'HSK2' },
      select: { status: true, deletedAt: true },
    });
    levelId = (
      await prisma.level.upsert({
        where: { code: 'HSK2' },
        update: { status: 'published', deletedAt: null },
        create: {
          code: 'HSK2',
          name: `HSK 2 ${suffix}`,
          orderIndex: 2,
          minBand: 2,
          maxBand: 2,
          curriculumVersion: 'HSK_3_0',
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;
    const register = async (role: 'admin' | 'user') => {
      const email = `video-lifecycle-${role}-${suffix}@example.com`;
      const created = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email, password, name: `Video ${role}` })
        .expect(201);
      if (role === 'admin') {
        await prisma.user.update({
          where: { id: created.body.data.user.id as number },
          data: { role: 'admin' },
        });
      }
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(201);
      return login.body.data.accessToken as string;
    };
    adminToken = await register('admin');
    learnerToken = await register('user');
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      if (levelBefore) {
        await prisma.level.update({
          where: { id: levelId },
          data: levelBefore,
        });
        await prisma.video.updateMany({
          where: { title: { contains: suffix }, status: { not: 'archived' } },
          data: { status: 'archived', deletedAt: new Date() },
        });
      } else {
        // Other suites create HSK2 with level.create: drop the one made here and its videos.
        await prisma.video.deleteMany({
          where: { title: { contains: suffix } },
        });
        await prisma.level.delete({ where: { id: levelId } });
      }
    } finally {
      await app.close();
    }
  });

  it('1. creates a draft from a YouTube URL, keeping only the id, without a revision', async () => {
    const created = await send(
      'post',
      '',
      metadata({
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
      }),
    ).expect(201);
    expect(created.body.data.video).toMatchObject({
      youtubeVideoId: 'dQw4w9WgXcQ',
      status: 'draft',
      channel: 'Hán Lộ Studio',
      description: null,
    });
    const detail = await send('get', `/${created.body.data.video.id}`).expect(
      200,
    );
    expect(detail.body.data).toMatchObject({
      video: { reviewState: 'draft', lineCount: 0, subtitleDurationMs: null },
      lines: [],
      words: [],
      revisions: [],
    });
    const audit = await prisma.auditLog.findMany({
      where: {
        targetType: 'video',
        targetId: String(created.body.data.video.id),
      },
      select: { action: true },
    });
    expect(audit).toEqual([{ action: 'video.created' }]);
  });

  it('2. rejects a non-YouTube URL and a level outside the Level table with 422', async () => {
    const url = await send(
      'post',
      '',
      metadata({
        youtubeUrl: 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      }),
    ).expect(422);
    expect(url.body.error.code).toBe('VIDEO_URL_INVALID');
    const level = await send(
      'post',
      '',
      metadata({ levelId: 2_000_000_000 }),
    ).expect(422);
    expect(level.body.error.code).toBe('VIDEO_LEVEL_INVALID');
  });

  it('3. allows PATCH only before the first revision', async () => {
    const id = await create();
    const patched = await send('patch', `/${id}`, {
      title: `Đã sửa ${suffix}`,
      channel: null,
    }).expect(200);
    expect(patched.body.data.video).toMatchObject({
      title: `Đã sửa ${suffix}`,
      channel: null,
    });
    await submit(id).expect(201);
    const conflict = await send('patch', `/${id}`, { orderIndex: 2 }).expect(
      409,
    );
    expect(conflict.body.error.code).toBe('VIDEO_HAS_REVISION');
  });

  it('4. needs a line with hanzi and Vietnamese meaning, and treats an identical resubmission as idempotent', async () => {
    const id = await create();
    const noMeaning = await submit(id, {
      ...metadata(),
      lines: [{ startMs: 0, endMs: 1000, hanzi: '好的' }],
    }).expect(422);
    expect(noMeaning.body.error.code).toBe('VIDEO_SUBMIT_REQUIREMENTS');
    const overlap = await submit(id, {
      ...metadata(),
      lines: [lines[0], { ...lines[1], startMs: 7000 }],
    }).expect(422);
    expect(overlap.body.error.details.errors).toEqual([
      { line: 2, code: 'LINE_OVERLAP' },
    ]);

    const first = await submit(id).expect(201);
    expect(first.body.data).toMatchObject({
      idempotent: false,
      revision: { revision: 1 },
    });
    const again = await submit(id).expect(201);
    expect(again.body.data.idempotent).toBe(true);
    expect(again.body.data.revision.id).toBe(first.body.data.revision.id);
    expect(
      await prisma.contentRevision.count({
        where: { entityType: 'video', entityId: id },
      }),
    ).toBe(1);

    // A draft shows the submitted lines live (x/y of the list).
    const detail = await send('get', `/${id}`).expect(200);
    expect(detail.body.data.video).toMatchObject({
      reviewState: 'pending',
      lineCount: 2,
      completeLineCount: 1,
      subtitleDurationMs: 14000,
    });
    expect(
      detail.body.data.lines.map((l: { hanzi: string }) => l.hanzi),
    ).toEqual(['您好', '好的']);
  });

  it('5. publishes only the latest approved revision, then a repeat is idempotent', async () => {
    const id = await create();
    const revisionId = (await submit(id).expect(201)).body.data.revision
      .id as number;
    const unapproved = await publish(id, revisionId).expect(409);
    expect(unapproved.body.error.code).toBe('REVIEW_NOT_APPROVED');
    await review(id, revisionId, 'changes_requested');
    expect((await publish(id, revisionId).expect(409)).body.error.code).toBe(
      'REVIEW_NOT_APPROVED',
    );
    await review(id, revisionId);
    const published = await publish(id, revisionId).expect(201);
    expect(published.body.data).toMatchObject({
      idempotent: false,
      video: { status: 'published' },
    });
    expect(published.body.data.video.publishedAt).toEqual(expect.any(String));
    expect(
      (await publish(id, revisionId).expect(201)).body.data.idempotent,
    ).toBe(true);

    // A newer revision of a published video does not touch the live lines until published.
    const next = await submit(id, { ...metadata(), lines: [lines[0]] }).expect(
      201,
    );
    expect(
      await prisma.videoSubtitleLine.count({ where: { videoId: id } }),
    ).toBe(2);
    expect((await publish(id, revisionId).expect(409)).body.error.code).toBe(
      'REVISION_NOT_LATEST',
    );
    await review(id, next.body.data.revision.id as number);
    await publish(id, next.body.data.revision.id as number).expect(201);
    expect(
      await prisma.videoSubtitleLine.count({ where: { videoId: id } }),
    ).toBe(1);
    const actions = await prisma.auditLog.findMany({
      where: { targetType: 'video', targetId: String(id) },
      orderBy: { id: 'asc' },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual([
      'video.created',
      'video.revision_created',
      'video.reviewed',
      'video.reviewed',
      'video.published',
      'video.revision_created',
      'video.reviewed',
      'video.published',
    ]);
  });

  it('6. refuses to publish when the Level is not published', async () => {
    const id = await create();
    const revisionId = (await submit(id).expect(201)).body.data.revision
      .id as number;
    await review(id, revisionId);
    await prisma.level.update({
      where: { id: levelId },
      data: { status: 'draft' },
    });
    try {
      const response = await publish(id, revisionId).expect(409);
      expect(response.body.error.code).toBe('VIDEO_LEVEL_NOT_PUBLISHED');
    } finally {
      await prisma.level.update({
        where: { id: levelId },
        data: { status: 'published' },
      });
    }
  });

  it('7. refuses to publish an approved revision without any Vietnamese meaning', async () => {
    const id = await create();
    // Written directly: the API never stores such a revision.
    const revision = await prisma.contentRevision.create({
      data: {
        entityType: 'video',
        entityId: id,
        revision: 1,
        contentHash: 'a'.repeat(64),
        snapshot: {
          youtubeVideoId: 'dQw4w9WgXcQ',
          title: `Không nghĩa ${suffix}`,
          channel: null,
          description: null,
          levelId,
          orderIndex: 1,
          lines: [
            {
              startMs: 0,
              endMs: 1000,
              hanzi: '好的',
              pinyin: null,
              meaningVi: null,
            },
          ],
          words: [],
        },
      },
      select: { id: true },
    });
    await review(id, revision.id);
    const response = await publish(id, revision.id).expect(409);
    expect(response.body.error.code).toBe('CONTENT_REVISION_INVALID');
    expect(
      (await prisma.video.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('draft');
  });

  it('8. archives, then rejects changes; lists by review state, status and search', async () => {
    const draftId = await create({ title: `Lọc nháp ${suffix}` });
    const pendingId = await create({ title: `Lọc chờ ${suffix}` });
    await submit(pendingId, {
      ...metadata({ title: `Lọc chờ ${suffix}` }),
      lines,
    }).expect(201);
    const archivedId = await create({ title: `Lọc lưu trữ ${suffix}` });
    expect(
      (await send('post', `/${archivedId}/archive`).expect(201)).body.data.video
        .status,
    ).toBe('archived');
    expect(
      (await send('post', `/${archivedId}/archive`).expect(201)).body.data
        .idempotent,
    ).toBe(true);
    expect((await submit(archivedId).expect(409)).body.error.code).toBe(
      'CONTENT_ARCHIVED',
    );

    const ids = async (query: string) =>
      (
        (
          await send(
            'get',
            `?search=${encodeURIComponent(suffix)}&limit=100&${query}`,
          ).expect(200)
        ).body.data as Array<{ id: number }>
      )
        .map((v) => v.id)
        .filter((id) => [draftId, pendingId, archivedId].includes(id));
    expect(await ids('reviewState=draft')).toEqual([draftId, archivedId]);
    expect(await ids('reviewState=pending')).toEqual([pendingId]);
    expect(await ids('status=archived')).toEqual([archivedId]);
    const list = await send(
      'get',
      `?search=${encodeURIComponent(`Lọc chờ ${suffix}`)}`,
    ).expect(200);
    expect(list.body.meta.pagination.total).toBe(1);
    expect(list.body.data[0]).toMatchObject({
      lineCount: 2,
      completeLineCount: 1,
      reviewState: 'pending',
    });
  });

  it('9. keeps every route admin-only', async () => {
    const id = await create();
    const calls: Array<['get' | 'post' | 'patch', string, object?]> = [
      ['get', ''],
      ['get', `/${id}`],
      ['post', '', metadata()],
      ['patch', `/${id}`, { orderIndex: 3 }],
      ['post', `/${id}/revisions`, { ...metadata(), lines }],
      ['post', `/${id}/revisions/1/reviews`, { decision: 'approved' }],
      ['post', `/${id}/revisions/1/publish`],
      ['post', `/${id}/archive`],
    ];
    for (const [method, path, body] of calls) {
      await send(method, path, body, learnerToken).expect(403);
    }
    await request(app.getHttpServer())
      .post(`${base}/${id}/archive`)
      .expect(401);
  });
});
