/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../../src/app.module';
import { createSafeValidationException } from '../../src/common/validation/safe-validation-exception.factory';
import { LevelAuthoringService } from '../../src/modules/cms/level-authoring.service';
import { StoryAuthoringService } from '../../src/modules/cms/story-authoring.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './assert-disposable-database';

/**
 * Three random Han characters, unique per run. From CJK Extension A: a common
 * character could be one that another suite needs without any word
 * (dictionary-characters asserts an empty list for 燚).
 */
export const randomHanzi = () =>
  Array.from({ length: 3 }, () =>
    String.fromCodePoint(0x3400 + Math.floor(Math.random() * 0x19c0)),
  ).join('');

export type LevelCode = 'HSK1' | 'HSK2' | 'HSK3' | 'HSK7_9';
const BANDS: Record<LevelCode, [number, number, number]> = {
  HSK1: [1, 1, 1],
  HSK2: [2, 2, 2],
  HSK3: [3, 3, 3],
  HSK7_9: [7, 7, 9],
};

/**
 * M5.4 (Q458) shared setup for the Level and Story CMS e2e specs: one app,
 * an admin and a learner. Levels are shared by every suite (only
 * HSK1..HSK7_9 pass the DB CHECK), so each test that changes a Level restores
 * it in `finally`. Call `setup()` at describe level: it registers the hooks.
 */
export class CmsAdminE2e {
  app!: INestApplication;
  prisma!: PrismaService;
  adminToken!: string;
  adminId!: number;
  learnerToken!: string;
  readonly createdStoryIds: number[] = [];
  readonly suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  private readonly password = 'StrongPassword123!';
  private seq = 0;

  static setup() {
    const t = new CmsAdminE2e();
    beforeAll(() => t.start());
    afterAll(() => t.stop());
    return t;
  }

  private async start() {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    this.app = moduleFixture.createNestApplication();
    this.app.setGlobalPrefix('api/v1');
    this.app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await this.app.listen(0, '127.0.0.1');
    this.prisma = this.app.get(PrismaService);

    const adminUser = await this.register('admin');
    this.adminId = adminUser.userId;
    await this.prisma.user.update({
      where: { id: this.adminId },
      data: { role: 'admin' },
    });
    this.adminToken = (
      await request(this.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: this.emailOf('admin'), password: this.password })
        .expect(201)
    ).body.data.accessToken as string;
    this.learnerToken = (await this.register('learner')).token;
  }

  private async stop() {
    try {
      if (this.prisma && this.createdStoryIds.length > 0) {
        await this.prisma.story.updateMany({
          where: { id: { in: this.createdStoryIds } },
          data: { status: 'archived', deletedAt: new Date() },
        });
      }
    } finally {
      await this.app?.close();
    }
  }

  /** 401 without login, 403 for a learner, on every listed route. */
  expectGuarded = async (routes: Array<['get' | 'post' | 'patch', string]>) => {
    for (const [method, path] of routes) {
      await request(this.app.getHttpServer())
        [method](`/api/v1${path}`)
        .expect(401);
      await request(this.app.getHttpServer())
        [method](`/api/v1${path}`)
        .set('Authorization', `Bearer ${this.learnerToken}`)
        .expect(403);
    }
  };

  storyPayload = (levelId: number, overrides: Record<string, unknown> = {}) => {
    const seq = ++this.seq;
    return {
      levelId,
      lessonId: null,
      title: `M5.4 story ${seq}`,
      slug: `m54-${this.suffix}-${seq}`,
      orderIndex: seq,
      content: [{ type: 'paragraph', hanzi: '你好。' }],
      ...overrides,
    } as {
      levelId: number;
      lessonId: number | null;
      title: string;
      slug: string;
      orderIndex: number;
      content: Array<Record<string, unknown>>;
    };
  };

  levelCounts = async (levelId: number) => {
    const response = await this.admin('get', '/admin/cms/levels').expect(200);
    return (
      response.body.data as Array<{
        id: number;
        counts: Record<string, number>;
      }>
    ).find((row) => row.id === levelId)?.counts;
  };

  ensureLevel = async (code: LevelCode) => {
    const [orderIndex, minBand, maxBand] = BANDS[code];
    return this.prisma.level.upsert({
      where: { code },
      // The e2e DB is shared: learning.e2e-spec leaves HSK3 deleted.
      update: { status: 'published', deletedAt: null },
      create: {
        code,
        name: code,
        orderIndex,
        minBand,
        maxBand,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
  };

  levelRow = (id: number) =>
    this.prisma.level.findUniqueOrThrow({ where: { id } });

  restoreLevel = async (row: Awaited<ReturnType<CmsAdminE2e['levelRow']>>) => {
    await this.prisma.level.update({
      where: { id: row.id },
      data: {
        name: row.name,
        orderIndex: row.orderIndex,
        status: row.status,
        publishedAt: row.publishedAt,
        publishedById: row.publishedById,
        updatedById: row.updatedById,
        deletedAt: row.deletedAt,
      },
    });
  };

  admin = (method: 'get' | 'post' | 'patch', path: string) =>
    request(this.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${this.adminToken}`);

  private emailOf(label: string) {
    return `m54-${label}-${this.suffix}@example.com`;
  }

  private async register(label: string) {
    const response = await request(this.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: this.emailOf(label),
        password: this.password,
        name: label,
      })
      .expect(201);
    return {
      token: response.body.data.accessToken as string,
      userId: response.body.data.user.id as number,
    };
  }
}

export type ActorRecheckState = {
  levels: LevelAuthoringService;
  stories: StoryAuthoringService;
  levelId: number;
  storyId: number;
  revisionId: number;
  ctx: { correlationId: string };
};
type ActorMutation = [
  string,
  (
    actor: { id: number; role: string },
    s: ActorRecheckState,
  ) => Promise<unknown>,
];

/**
 * Each mutation rejects a demoted or suspended admin (401) and writes
 * nothing. Setup: a draft story on HSK3 created through the service.
 */
export function describeActorRecheck(
  t: CmsAdminE2e,
  mutations: ActorMutation[],
) {
  describe('actor re-check inside the transaction', () => {
    const s = {
      ctx: { correlationId: `m54-actor-${t.suffix}` },
    } as ActorRecheckState;

    beforeAll(async () => {
      s.levels = t.app.get(LevelAuthoringService);
      s.stories = t.app.get(StoryAuthoringService);
      s.levelId = (await t.ensureLevel('HSK3')).id;
      const created = await s.stories.createStory(
        { id: t.adminId, role: 'admin' },
        t.storyPayload(s.levelId),
        s.ctx,
      );
      s.storyId = created.data.story.id;
      s.revisionId = created.data.revision.id;
      t.createdStoryIds.push(s.storyId);
    });

    async function snapshot() {
      const { prisma } = t;
      const [storyCount, revisions, reviews, audits, level, story] =
        await Promise.all([
          prisma.story.count(),
          prisma.contentRevision.count(),
          prisma.contentReview.count(),
          prisma.auditLog.count(),
          t.levelRow(s.levelId),
          prisma.story.findUniqueOrThrow({
            where: { id: s.storyId },
            select: { status: true, deletedAt: true, updatedAt: true },
          }),
        ]);
      return { storyCount, revisions, reviews, audits, level, story };
    }

    it.each(mutations)(
      '%s rejects a demoted or suspended admin (401, no writes)',
      async (name, run) => {
        for (const data of [
          { role: 'user' as const },
          { status: 'suspended' as const },
        ]) {
          const user = await t.prisma.user.create({
            data: {
              email: `m54-${name}-${Object.keys(data)[0]}-${t.suffix}@example.com`,
              name: 'M5.4 actor',
              password: 'not-a-real-hash',
              role: 'admin',
            },
            select: { id: true },
          });
          await t.prisma.user.update({ where: { id: user.id }, data });
          const before = await snapshot();
          await expect(
            run({ id: user.id, role: 'admin' }, s),
          ).rejects.toMatchObject({ status: 401 });
          await expect(snapshot()).resolves.toEqual(before);
        }
      },
    );
  });
}
