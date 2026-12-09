/// <reference types="jest" />

import { createHash, randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, type AccountStatus } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { AiAccessService } from '../src/modules/ai/ai-access.service';
import { AI_CHAT_CONFIG } from '../src/modules/ai/ai-chat-config';
import { aiQuotaDay } from '../src/modules/ai/ai-quota-day';
import { AiService } from '../src/modules/ai/ai.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  keepAiRuntimeState,
  type KeptAiRuntimeState,
} from './utils/ai-runtime-state';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M7.4c3 stage a: every AI route except `POST /ai/chat` (docs/ai/chat-spec.md
 * §1, §5, §6, §8). Real HTTP against the Nest app on the disposable database.
 * Conversations are seeded straight into the tables because the chat route
 * that writes them comes with stage b. Every assertion reads rows of users
 * this suite registered; the single `AiRuntimeState` row is put back.
 */

type Body = {
  success: boolean;
  data: Record<string, unknown>;
  error: { code: string; message: string };
};
type Page<T> = { items: T[]; nextCursor: number | null };
type Method = 'get' | 'post' | 'put' | 'delete';

const NOT_AVAILABLE = 'AI_CHAT_NOT_AVAILABLE';
const DAILY_TURNS = 7;

async function createApp(enabled: boolean): Promise<INestApplication> {
  process.env.AI_CHAT_ENABLED = enabled ? 'true' : 'false';
  process.env.AI_DAILY_TURNS = String(DAILY_TURNS);
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleFixture.createNestApplication();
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
  return app;
}

describe('AI gateway without the chat route (M7.4c3a) E2E', () => {
  let app: INestApplication;
  let appOff: INestApplication;
  let prisma: PrismaService;
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const mark = (name: string) => `AIG${run}-${name}`;
  const users = new Map<string, { id: number; token: string }>();
  let runtime: KeptAiRuntimeState | undefined;

  const user = (label: string) => {
    const found = users.get(label);
    if (found === undefined) throw new Error(`Missing user ${label}`);
    return found;
  };

  /** One call; `label` null sends no token. Every answer must be `no-store`. */
  async function call(
    target: INestApplication,
    method: Method,
    path: string,
    label: string | null,
    body?: object,
    requestId?: string,
  ) {
    let pending = request(target.getHttpServer())[method](`/api/v1${path}`);
    if (label !== null)
      pending = pending.set('Authorization', `Bearer ${user(label).token}`);
    if (requestId !== undefined)
      pending = pending.set('x-request-id', requestId);
    const response = await (body === undefined ? pending : pending.send(body));
    expect([path, response.headers['cache-control']]).toEqual([
      path,
      'no-store',
    ]);
    return { status: response.status, body: response.body as Body };
  }

  const on = (
    method: Method,
    path: string,
    label: string | null,
    body?: object,
    requestId?: string,
  ) => call(app, method, path, label, body, requestId);

  async function expectError(
    pending: ReturnType<typeof call>,
    status: number,
    code: string,
  ) {
    const response = await pending;
    expect([response.status, response.body.error?.code]).toEqual([
      status,
      code,
    ]);
    return response;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `aig${run}-${label}@example.com`,
        password: 'StrongPassword123!',
        name: mark(label),
      })
      .expect(201);
    users.set(label, {
      id: response.body.data.user.id as number,
      token: response.body.data.accessToken as string,
    });
  }

  /** Seeds `turns` question/answer pairs; returns ids in creation order. */
  async function seedConversation(label: string, name: string, turns = 1) {
    const conversation = await prisma.aiConversation.create({
      data: { userId: user(label).id, kind: 'assistant' },
      select: { id: true },
    });
    const messageIds: number[] = [];
    for (let turn = 1; turn <= turns; turn += 1) {
      for (const role of ['user', 'model'] as const) {
        const message = await prisma.aiMessage.create({
          data: {
            conversationId: conversation.id,
            role,
            text: mark(`${name}-${role}-${turn}`),
            citations:
              role === 'model'
                ? [{ type: 'word', label: '把 bǎ', wordId: 1 }]
                : undefined,
            outOfCurriculum: role === 'model' && turn === 2,
          },
          select: { id: true },
        });
        messageIds.push(message.id);
      }
    }
    return { id: conversation.id, messageIds };
  }

  const grant = (label: string, revoked = false) =>
    prisma.aiChatAccess.create({
      data: {
        userId: user(label).id,
        kind: 'internal_test',
        grantedById: user('admin').id,
        revokedAt: revoked ? new Date() : null,
      },
    });

  const auditRows = (action: string, targetId: string) =>
    prisma.auditLog.findMany({
      where: { action, targetId, actorId: user('admin').id },
      orderBy: { id: 'asc' },
    });

  beforeAll(async () => {
    assertDisposableTestDatabase();
    appOff = await createApp(false);
    app = await createApp(true);
    prisma = app.get(PrismaService);
    runtime = await keepAiRuntimeState(prisma);

    for (const label of [
      'admin',
      'granted',
      'peer',
      'none',
      'revoked',
      'suspended',
      'fresh',
    ]) {
      await register(label);
    }
    await prisma.user.update({
      where: { id: user('admin').id },
      data: { role: 'admin' },
    });
    await grant('granted');
    await grant('peer');
    await grant('revoked', true);
    await grant('suspended');
  });

  // Every test starts without the row and leaves the database as it found it.
  beforeEach(async () => {
    await runtime?.clear();
  });

  afterEach(async () => {
    await runtime?.restore();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const userIds = [...users.values()].map((entry) => entry.id);
        await runtime?.restore();
        await prisma.aiChatAccess.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiConversation.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiTurn.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.aiUsageDay.deleteMany({
          where: { userId: { in: userIds } },
        });
        // The admin keeps its audit rows (never hard-deleted), so it stays.
        for (const id of userIds)
          await prisma.user.delete({ where: { id } }).catch(() => undefined);
      }
    } finally {
      await app?.close();
      await appOff?.close();
      delete process.env.AI_CHAT_ENABLED;
      delete process.env.AI_DAILY_TURNS;
    }
  });

  describe('flag off (chat-spec §1.2 row 1 and its exception)', () => {
    const off = (
      method: Method,
      path: string,
      label: string | null,
      body?: object,
    ) => call(appOff, method, path, label, body);

    it('answers 404 on the gated routes before authentication', async () => {
      for (const label of [null, 'granted']) {
        await expectError(
          off('post', '/ai/messages/1/feedback', label, { rating: 'helpful' }),
          404,
          NOT_AVAILABLE,
        );
        await expectError(
          off('put', '/ai/settings', label, { tutorEnabled: false }),
          404,
          NOT_AVAILABLE,
        );
      }
    });

    it('still needs a token for status and history', async () => {
      for (const [method, path] of [
        ['get', '/ai/status'],
        ['get', '/ai/conversations'],
        ['get', '/ai/conversations/1/messages'],
        ['delete', '/ai/conversations/1'],
        ['delete', '/ai/conversations'],
      ] as const) {
        await expectError(off(method, path, null), 401, 'UNAUTHORIZED');
      }
    });

    it('hides the chat in status but keeps history readable and deletable', async () => {
      const kept = await seedConversation('granted', 'off-kept');
      const dropped = await seedConversation('granted', 'off-dropped');

      const status = await off('get', '/ai/status', 'granted');
      expect(status.body.data).toEqual({ available: false, hasHistory: true });
      // Never granted, never chatted: nothing to show at all.
      expect((await off('get', '/ai/status', 'none')).body.data).toEqual({
        available: false,
      });

      const list = await off('get', '/ai/conversations', 'granted');
      expect(list.status).toBe(200);
      const ids = (list.body.data as Page<{ id: number }>).items.map(
        (item) => item.id,
      );
      expect(ids).toEqual(expect.arrayContaining([kept.id, dropped.id]));
      const messages = await off(
        'get',
        `/ai/conversations/${kept.id}/messages`,
        'granted',
      );
      expect((messages.body.data as Page<unknown>).items).toHaveLength(2);

      const removed = await off(
        'delete',
        `/ai/conversations/${dropped.id}`,
        'granted',
      );
      expect(removed.status).toBe(200);
      expect(
        await prisma.aiConversation.count({ where: { id: dropped.id } }),
      ).toBe(0);
      expect(
        await prisma.aiConversation.count({ where: { id: kept.id } }),
      ).toBe(1);
      await prisma.aiConversation.delete({ where: { id: kept.id } });
    });

    it('leaves the admin routes available', async () => {
      const access = await off(
        'get',
        `/admin/users/${user('granted').id}/ai-access`,
        'admin',
      );
      expect(access.status).toBe(200);
      expect(access.body.data).toMatchObject({ granted: true });
    });
  });

  describe('guard order with the flag on (chat-spec §1.2 rows 2 and 3)', () => {
    it('answers 401 without a token on every learner and admin route', async () => {
      for (const [method, path] of [
        ['get', '/ai/status'],
        ['get', '/ai/conversations'],
        ['get', '/ai/conversations/1/messages'],
        ['delete', '/ai/conversations/1'],
        ['delete', '/ai/conversations'],
        ['post', '/ai/messages/1/feedback'],
        ['put', '/ai/settings'],
        ['get', '/admin/users/1/ai-access'],
        ['put', '/admin/users/1/ai-access'],
        ['put', '/admin/ai/runtime'],
        ['get', '/admin/ai/feedback'],
      ] as const) {
        await expectError(on(method, path, null), 401, 'UNAUTHORIZED');
      }
    });

    it('answers 404 to an account without access, before the body is validated', async () => {
      const foreign = await seedConversation('granted', 'no-access-foreign');
      for (const label of ['none', 'revoked']) {
        // A valid body, then an invalid one: the answer never changes.
        for (const body of [{ rating: 'helpful' }, { rating: 'nonsense' }]) {
          await expectError(
            on(
              'post',
              `/ai/messages/${foreign.messageIds[1]}/feedback`,
              label,
              body,
            ),
            404,
            NOT_AVAILABLE,
          );
        }
        for (const body of [{ tutorEnabled: false }, { tutorEnabled: 'x' }]) {
          await expectError(
            on('put', '/ai/settings', label, body),
            404,
            NOT_AVAILABLE,
          );
        }
      }
      expect(
        await prisma.aiFeedback.count({
          where: { messageId: foreign.messageIds[1] },
        }),
      ).toBe(0);
      // The revoked row was not touched by the refused settings call.
      expect(
        await prisma.aiChatAccess.findUniqueOrThrow({
          where: { userId: user('revoked').id },
          select: { tutorEnabled: true },
        }),
      ).toEqual({ tutorEnabled: true });
      await prisma.aiConversation.delete({ where: { id: foreign.id } });
    });

    it('treats a revoked account as not available, with its history still its own', async () => {
      const old = await seedConversation('revoked', 'revoked-history', 2);

      expect((await on('get', '/ai/status', 'revoked')).body.data).toEqual({
        available: false,
        hasHistory: true,
      });
      const messages = await on(
        'get',
        `/ai/conversations/${old.id}/messages`,
        'revoked',
      );
      expect((messages.body.data as Page<unknown>).items).toHaveLength(4);

      expect((await on('delete', '/ai/conversations', 'revoked')).status).toBe(
        200,
      );
      expect(
        await prisma.aiConversation.count({
          where: { userId: user('revoked').id },
        }),
      ).toBe(0);
      expect((await on('get', '/ai/status', 'revoked')).body.data).toEqual({
        available: false,
      });
    });

    it('refuses a suspended account at the JWT step', async () => {
      await prisma.user.update({
        where: { id: user('suspended').id },
        data: { status: 'suspended' },
      });
      for (const [method, path] of [
        ['get', '/ai/status'],
        ['put', '/ai/settings'],
        ['get', '/ai/conversations'],
      ] as const) {
        await expectError(on(method, path, 'suspended'), 401, 'UNAUTHORIZED');
      }
    });

    it('gives no access to an account that is not active, whatever its grant row says', async () => {
      const access = app.get(AiAccessService);
      const userId = user('suspended').id;
      const grantRow = { userId, revokedAt: null };
      const set = (status: AccountStatus, deletedAt: Date | null) =>
        prisma.user.update({
          where: { id: userId },
          data: { status, deletedAt },
        });
      try {
        await set('active', null);
        expect(await access.findAccess(userId)).toEqual({ tutorEnabled: true });
        for (const [status, deletedAt] of [
          ['suspended', null],
          ['deletion_pending', new Date()],
          ['anonymized', new Date()],
          ['active', new Date()],
        ] as const) {
          await set(status, deletedAt);
          expect([status, await access.findAccess(userId)]).toEqual([
            status,
            null,
          ]);
          expect(await prisma.aiChatAccess.count({ where: grantRow })).toBe(1);
        }
        // The flag wins over a perfectly good grant.
        expect(
          await appOff.get(AiAccessService).findAccess(user('granted').id),
        ).toBeNull();
      } finally {
        await set('suspended', null);
      }
    });
  });

  describe('GET /ai/status', () => {
    const TZ = 'Pacific/Kiritimati';

    it('reports the usage of the local day in the profile timezone', async () => {
      const userId = user('granted').id;
      await prisma.userProfile.upsert({
        where: { userId },
        create: { userId, timezone: TZ },
        update: { timezone: TZ },
      });
      const empty = await on('get', '/ai/status', 'granted');
      expect(empty.status).toBe(200);
      const data = empty.body.data;
      expect(Object.keys(data).sort()).toEqual([
        'available',
        'limit',
        'remaining',
        'resetsAt',
        'tutorEnabled',
        'used',
      ]);
      expect(data).toMatchObject({
        available: true,
        tutorEnabled: true,
        used: 0,
        limit: DAILY_TURNS,
        remaining: DAILY_TURNS,
      });
      // Over HTTP only the format; Kiritimati is a whole number of hours off.
      expect(data.resetsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/u);
      // 10:30 UTC is 00:30 the next day at UTC+14: the day ends 23.5 hours on.
      const fixed = await app
        .get(AiService)
        .status(userId, new Date('2026-12-07T10:30:00.000Z'));
      expect('resetsAt' in fixed ? fixed.resetsAt : null).toEqual(
        new Date('2026-12-08T10:00:00.000Z'),
      );
      const after = aiQuotaDay(new Date(), TZ);

      // Today's row counts; yesterday's (local) does not.
      const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
      const yesterday = new Date(day(after.day).getTime() - 86_400_000);
      await prisma.aiUsageDay.createMany({
        data: [
          { userId, day: day(after.day), used: 3 },
          { userId, day: yesterday, used: 6 },
        ],
      });
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).toMatchObject({
        used: 3,
        limit: DAILY_TURNS,
        remaining: DAILY_TURNS - 3,
      });

      // A lowered limit never shows a negative remainder.
      await prisma.aiUsageDay.update({
        where: { userId_day: { userId, day: day(after.day) } },
        data: { used: DAILY_TURNS + 2 },
      });
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).toMatchObject({ used: DAILY_TURNS + 2, remaining: 0 });
      await prisma.aiUsageDay.deleteMany({ where: { userId } });
    });

    it('adds pausedUntil only while the provider pause is in the future', async () => {
      const future = new Date(Date.now() + 3_600_000);
      await prisma.aiRuntimeState.create({
        data: { id: 1, blockedUntil: future },
      });
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).toMatchObject({ available: true, pausedUntil: future.toISOString() });

      await prisma.aiRuntimeState.update({
        where: { id: 1 },
        data: { blockedUntil: new Date(Date.now() - 1000) },
      });
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).not.toHaveProperty('pausedUntil');
    });

    it('answers like the flag being off while the kill switch is off in the database', async () => {
      await prisma.aiRuntimeState.create({
        data: { enabled: false, blockedUntil: new Date(Date.now() + 60_000) },
      });
      expect((await on('get', '/ai/status', 'granted')).body.data).toEqual({
        available: false,
      });

      const conversation = await seedConversation('granted', 'killed');
      expect((await on('get', '/ai/status', 'granted')).body.data).toEqual({
        available: false,
        hasHistory: true,
      });
      await prisma.aiConversation.delete({ where: { id: conversation.id } });

      // Switched on again, the provider pause is reported as before.
      await prisma.aiRuntimeState.update({
        where: { id: 1 },
        data: { enabled: true },
      });
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).toMatchObject({
        available: true,
        pausedUntil: expect.any(String) as unknown,
      });
    });
  });

  describe('consent (api.md A.3b): deleting the own history never waits for it', () => {
    // Versions owned by this suite only, like consent-enforcement.e2e-spec.ts.
    const VERSION_PREFIX = 'e2e-aig-';
    const versions = () =>
      prisma.legalDocumentVersion.deleteMany({
        where: { version: { startsWith: VERSION_PREFIX } },
      });

    beforeAll(async () => {
      await versions();
      await prisma.legalDocumentVersion.createMany({
        data: (['terms', 'privacy'] as const).map((type) => ({
          type,
          version: `${VERSION_PREFIX}${run}-${type}`,
          sha256: createHash('sha256')
            .update(`aig-${type}-${run}`)
            .digest('hex'),
          effectiveAt: new Date(Date.now() - 86_400_000),
        })),
      });
    });

    afterAll(async () => {
      if (prisma) await versions();
    });

    it('lets a learner who has not accepted the current documents delete, and nothing else', async () => {
      const one = await seedConversation('granted', 'consent-one');
      const rest = await seedConversation('granted', 'consent-rest');
      const peer = await seedConversation('peer', 'consent-peer');
      const count = (ids: number[]) =>
        prisma.aiConversation.count({ where: { id: { in: ids } } });

      for (const [method, path, body] of [
        ['get', '/ai/status', undefined],
        ['get', '/ai/conversations', undefined],
        ['get', `/ai/conversations/${one.id}/messages`, undefined],
        ['post', '/ai/chat', { clientEventId: randomUUID(), message: 'hi' }],
        [
          'post',
          `/ai/messages/${one.messageIds[1]}/feedback`,
          { rating: 'helpful' },
        ],
        ['put', '/ai/settings', { tutorEnabled: false }],
      ] as const) {
        const response = await request(app.getHttpServer())
          [method](`/api/v1${path}`)
          .set('Authorization', `Bearer ${user('granted').token}`)
          .send(body);
        expect([path, response.status, response.body.error?.code]).toEqual([
          path,
          403,
          'CONSENT_REQUIRED',
        ]);
      }
      expect(await count([one.id, rest.id])).toBe(2);

      const removed = await on(
        'delete',
        `/ai/conversations/${one.id}`,
        'granted',
      );
      expect(removed.status).toBe(200);
      expect(await count([one.id, rest.id])).toBe(1);
      const all = await on('delete', '/ai/conversations', 'granted');
      expect(all.status).toBe(200);
      expect(await count([one.id, rest.id])).toBe(0);
      // Still only the caller's own.
      expect(await count([peer.id])).toBe(1);
      await prisma.aiConversation.delete({ where: { id: peer.id } });
    });
  });

  describe('history: JWT and ownership only', () => {
    it('pages conversations newest first and never shows another account', async () => {
      const mine = [];
      for (const name of ['list-1', 'list-2', 'list-3'])
        mine.push((await seedConversation('granted', name)).id);
      const foreign = await seedConversation('peer', 'list-foreign');
      // Q397: the stored scenario is not part of any response.
      await prisma.aiConversation.update({
        where: { id: mine[2] },
        data: { kind: 'roleplay', scenario: mark('scenario') },
      });

      const first = await on('get', '/ai/conversations?limit=2', 'granted');
      expect(first.status).toBe(200);
      const pageOne = first.body.data as Page<Record<string, unknown>>;
      expect(pageOne.items.map((item) => item.id)).toEqual([mine[2], mine[1]]);
      expect(pageOne.nextCursor).toBe(mine[1]);
      expect(pageOne.items[0]).toEqual({
        id: mine[2],
        kind: 'roleplay',
        title: mark('list-3-user-1'),
        preview: mark('list-3-model-1'),
        createdAt: expect.any(String) as unknown,
      });
      expect(JSON.stringify(first.body)).not.toContain(mark('scenario'));

      const second = await on(
        'get',
        `/ai/conversations?limit=2&cursor=${String(pageOne.nextCursor)}`,
        'granted',
      );
      expect(second.body.data).toMatchObject({
        items: [{ id: mine[0] }],
        nextCursor: null,
      });

      const all = await on('get', '/ai/conversations', 'granted');
      expect(
        (all.body.data as Page<{ id: number }>).items.map((item) => item.id),
      ).not.toContain(foreign.id);

      for (const query of ['limit=0', 'limit=101', 'cursor=0', 'cursor=x']) {
        await expectError(
          on('get', `/ai/conversations?${query}`, 'granted'),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
      await prisma.aiConversation.deleteMany({
        where: { id: { in: [...mine, foreign.id] } },
      });
    });

    it('gives each conversation the one-line title and preview of its first question and first answer (M7.4c6)', async () => {
      const setFirst = (
        seeded: { messageIds: number[] },
        index: number,
        data: { text: string; refused?: boolean; incomplete?: boolean },
      ) =>
        prisma.aiMessage.update({
          where: { id: seeded.messageIds[index] },
          data,
        });
      // Two turns each: only the FIRST question and the FIRST answer count.
      const spaced = await seedConversation('granted', 'title-spaced', 2);
      await setFirst(spaced, 0, {
        text: `  ${mark('t')}\n\nXin \t chào\u3000你好\u00a0吗 \r\n `,
      });
      // A refused answer is still the first answer.
      await setFirst(spaced, 1, {
        text: `${mark('p')}\nkhông  thể`,
        refused: true,
      });
      const long = await seedConversation('granted', 'title-long', 2);
      // 79 + a surrogate pair: the pair would straddle the 80th UTF-16 unit.
      await setFirst(long, 0, { text: `${'a'.repeat(79)}😀tail` });
      // An answer cut short is still the first answer.
      await setFirst(long, 1, { text: 'b'.repeat(130), incomplete: true });
      const empty = await prisma.aiConversation.create({
        data: { userId: user('granted').id, kind: 'assistant' },
        select: { id: true },
      });
      const asked = await prisma.aiConversation.create({
        data: {
          userId: user('granted').id,
          kind: 'assistant',
          messages: { create: { role: 'user', text: mark('asked-only') } },
        },
        select: { id: true },
      });
      // The cut lands right after a space: no trailing space is left.
      const edge = await seedConversation('granted', 'title-edge');
      await setFirst(edge, 0, { text: `${'c'.repeat(79)} tail` });
      await setFirst(edge, 1, { text: `${'d'.repeat(119)} tail` });
      const foreign = await seedConversation('peer', 'title-foreign');

      try {
        const mine = await on('get', '/ai/conversations', 'granted');
        const byId = new Map(
          (mine.body.data as Page<Record<string, unknown>>).items.map(
            (item) => [item.id, [item.title, item.preview]],
          ),
        );
        expect(byId.get(spaced.id)).toEqual([
          `${mark('t')} Xin chào 你好 吗`,
          `${mark('p')} không thể`,
        ]);
        expect(byId.get(long.id)).toEqual(['a'.repeat(79), 'b'.repeat(120)]);
        expect(byId.get(edge.id)).toEqual(['c'.repeat(79), 'd'.repeat(119)]);
        expect(byId.get(empty.id)).toEqual([null, null]);
        expect(byId.get(asked.id)).toEqual([mark('asked-only'), null]);
        expect(byId.has(foreign.id)).toBe(false);
        expect(JSON.stringify(mine.body)).not.toContain(mark('title-foreign'));

        // The other learner sees only its own, and nothing of the first one.
        const theirs = await on('get', '/ai/conversations', 'peer');
        expect((theirs.body.data as Page<unknown>).items).toEqual([
          {
            id: foreign.id,
            kind: 'assistant',
            title: mark('title-foreign-user-1'),
            preview: mark('title-foreign-model-1'),
            createdAt: expect.any(String) as unknown,
          },
        ]);
        const leaked = JSON.stringify(theirs.body);
        for (const text of [
          'Xin chào',
          'không thể',
          mark('asked-only'),
          'aaaa',
        ])
          expect(leaked).not.toContain(text);
      } finally {
        await prisma.aiConversation.deleteMany({
          where: {
            id: {
              in: [spaced.id, long.id, edge.id, empty.id, asked.id, foreign.id],
            },
          },
        });
      }
    });

    it('reads a page of conversations with two statements, however many rows it has (M7.4c6)', async () => {
      const ids = [];
      for (const name of ['count-1', 'count-2', 'count-3'])
        ids.push((await seedConversation('granted', name, 2)).id);
      const counting = new PrismaClient({
        log: [{ emit: 'event', level: 'query' }],
      });
      const statements: string[] = [];
      counting.$on('query', (event) => statements.push(event.query));
      try {
        await counting.$connect();
        const service = new AiService(
          counting as PrismaService,
          app.get(AiAccessService),
          app.get(AI_CHAT_CONFIG),
        );
        const page = await service.listConversations(user('granted').id, {
          limit: 3,
        });
        expect(page.items).toMatchObject([
          { id: ids[2], title: mark('count-3-user-1') },
          { id: ids[1], title: mark('count-2-user-1') },
          { id: ids[0], title: mark('count-1-user-1') },
        ]);
        expect(statements).toHaveLength(2);
        // A learner without any conversation: no second statement.
        statements.length = 0;
        expect(
          await service.listConversations(user('peer').id, { limit: 3 }),
        ).toEqual({ items: [], nextCursor: null });
        expect(statements).toHaveLength(1);
      } finally {
        await counting.$disconnect();
        await prisma.aiConversation.deleteMany({ where: { id: { in: ids } } });
      }
    });

    it('pages messages newest first with order=desc, each exactly once while messages arrive (M7.4c6)', async () => {
      const conversation = await seedConversation('granted', 'order', 3);
      const ids = conversation.messageIds;
      const word = await prisma.word.create({
        data: {
          hanzi: mark('desc-cited'),
          pinyin: 'bǎ',
          pinyinNormalized: 'ba',
          status: 'published',
          meanings: { create: { meaningOrder: 1, meaningVi: 'đem' } },
        },
        select: { id: true },
      });
      await prisma.aiMessage.update({
        where: { id: ids[5] },
        data: { citations: [{ type: 'word', wordId: word.id }] },
      });
      try {
        const path = `/ai/conversations/${conversation.id}/messages`;
        const page = async (query: string) =>
          (await on('get', `${path}?${query}`, 'granted')).body.data as Page<{
            id: number;
            citations: unknown[];
          }>;
        const arrive = async (name: string) =>
          (
            await prisma.aiMessage.create({
              data: {
                conversationId: conversation.id,
                role: 'user',
                text: mark(name),
              },
              select: { id: true },
            })
          ).id;

        const newest = await page('order=desc&limit=4');
        expect(newest.items.map((item) => item.id)).toEqual([
          ids[5],
          ids[4],
          ids[3],
          ids[2],
        ]);
        expect(newest.nextCursor).toBe(ids[2]);
        expect(newest.items[0].citations).toEqual([
          { type: 'word', wordId: word.id, label: `${mark('desc-cited')} bǎ` },
        ]);
        // A message that arrives between two pages never shows on a later
        // page, and no older one is skipped.
        const lateDesc = await arrive('late-desc');
        const older = await page(
          `order=desc&limit=4&cursor=${String(newest.nextCursor)}`,
        );
        expect(older.items.map((item) => item.id)).toEqual([ids[1], ids[0]]);
        expect(older.nextCursor).toBeNull();

        // Oldest first (the default): the newcomer comes last, once.
        const oldest = await page('order=asc&limit=4');
        expect(oldest.items.map((item) => item.id)).toEqual(ids.slice(0, 4));
        expect(oldest.nextCursor).toBe(ids[3]);
        const lateAsc = await arrive('late-asc');
        const rest = await page(
          `order=asc&limit=4&cursor=${String(oldest.nextCursor)}`,
        );
        expect(rest.items.map((item) => item.id)).toEqual([
          ids[4],
          ids[5],
          lateDesc,
          lateAsc,
        ]);
        expect(rest.nextCursor).toBeNull();
        expect((await page('limit=2')).items.map((item) => item.id)).toEqual(
          ids.slice(0, 2),
        );

        for (const query of ['order=newest', 'order=DESC', 'order=']) {
          await expectError(
            on('get', `${path}?${query}`, 'granted'),
            400,
            'REQUEST_VALIDATION_FAILED',
          );
        }
        await expectError(
          on('get', `${path}?order=desc`, 'peer'),
          404,
          'AI_CONVERSATION_NOT_FOUND',
        );
        // The list of conversations takes no order.
        await expectError(
          on('get', '/ai/conversations?order=desc', 'granted'),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      } finally {
        await prisma.aiConversation.delete({
          where: { id: conversation.id },
        });
        await prisma.word.delete({ where: { id: word.id } });
      }
    });

    it('pages messages oldest first with flags, citations and the own rating', async () => {
      const conversation = await seedConversation('granted', 'messages', 2);
      const [question, answer, , secondAnswer] = conversation.messageIds;
      await prisma.aiFeedback.create({
        data: {
          messageId: answer,
          rating: 'unclear',
          questionText: mark('q'),
          answerText: mark('a'),
        },
      });
      // Stored with a label of its own and beside a word no row has: what
      // comes back is the public word, labelled from its row (chat-spec §3.2).
      const word = await prisma.word.create({
        data: {
          hanzi: mark('cited'),
          pinyin: 'bǎ',
          pinyinNormalized: 'ba',
          status: 'published',
          meanings: { create: { meaningOrder: 1, meaningVi: 'đem' } },
        },
        select: { id: true },
      });
      await prisma.aiMessage.update({
        where: { id: answer },
        data: {
          citations: [
            { type: 'word', wordId: 2_147_483_000 },
            { type: 'word', label: 'nhãn cũ', wordId: word.id },
          ],
        },
      });
      const path = `/ai/conversations/${conversation.id}/messages`;

      const first = await on('get', `${path}?limit=3`, 'granted');
      expect(first.status).toBe(200);
      const pageOne = first.body.data as Page<Record<string, unknown>>;
      expect(pageOne.items.map((item) => item.id)).toEqual(
        conversation.messageIds.slice(0, 3),
      );
      expect(pageOne.nextCursor).toBe(conversation.messageIds[2]);
      expect(pageOne.items[0]).toEqual({
        id: question,
        role: 'user',
        text: mark('messages-user-1'),
        citations: [],
        incomplete: false,
        refused: false,
        outOfCurriculum: false,
        createdAt: expect.any(String) as unknown,
        feedbackRating: null,
      });
      expect(pageOne.items[1]).toMatchObject({
        id: answer,
        role: 'model',
        text: mark('messages-model-1'),
        citations: [
          { type: 'word', wordId: word.id, label: `${mark('cited')} bǎ` },
        ],
        feedbackRating: 'unclear',
      });

      const second = await on(
        'get',
        `${path}?limit=3&cursor=${String(pageOne.nextCursor)}`,
        'granted',
      );
      expect(second.body.data).toMatchObject({
        items: [{ id: secondAnswer, outOfCurriculum: true }],
        nextCursor: null,
      });
      await prisma.aiConversation.delete({ where: { id: conversation.id } });
      await prisma.word.delete({ where: { id: word.id } });
    });

    it('answers the same 404 for a foreign and a missing conversation', async () => {
      const foreign = await seedConversation('peer', 'read-foreign');
      const bodies = [];
      for (const id of [foreign.id, 2_147_483_647]) {
        const response = await expectError(
          on('get', `/ai/conversations/${String(id)}/messages`, 'granted'),
          404,
          'AI_CONVERSATION_NOT_FOUND',
        );
        bodies.push(response.body.error);
      }
      expect(bodies[0]).toEqual(bodies[1]);
      await expectError(
        on('get', '/ai/conversations/abc/messages', 'granted'),
        400,
        'BAD_REQUEST',
      );
      await prisma.aiConversation.delete({ where: { id: foreign.id } });
    });

    it('deletes one conversation with its messages and feedback, idempotently', async () => {
      const mine = await seedConversation('granted', 'delete-mine');
      const answerId = mine.messageIds[1];
      await prisma.aiFeedback.create({
        data: {
          messageId: answerId,
          rating: 'helpful',
          questionText: mark('q'),
          answerText: mark('a'),
        },
      });
      const turn = await prisma.aiTurn.create({
        data: {
          userId: user('granted').id,
          clientEventId: mark('delete-event'),
          requestHash: 'a'.repeat(64),
          messageId: answerId,
          status: 'answered',
          day: new Date('2026-12-07T00:00:00.000Z'),
        },
      });
      const foreign = await seedConversation('peer', 'delete-foreign');

      const first = await on(
        'delete',
        `/ai/conversations/${mine.id}`,
        'granted',
      );
      expect([first.status, first.body.data]).toEqual([200, null]);
      expect(
        await prisma.aiMessage.count({ where: { conversationId: mine.id } }),
      ).toBe(0);
      expect(
        await prisma.aiFeedback.count({ where: { messageId: answerId } }),
      ).toBe(0);
      // The quota ledger stays: deleting history hands no turn back.
      expect(
        await prisma.aiTurn.findUniqueOrThrow({
          where: { id: turn.id },
          select: { messageId: true, status: true },
        }),
      ).toEqual({ messageId: null, status: 'answered' });

      // Again, a foreign one and a missing one: the same answer, nothing lost.
      for (const id of [mine.id, foreign.id, 2_147_483_647]) {
        const again = await on(
          'delete',
          `/ai/conversations/${String(id)}`,
          'granted',
        );
        expect([again.status, again.body.data]).toEqual([200, null]);
      }
      expect(
        await prisma.aiMessage.count({ where: { conversationId: foreign.id } }),
      ).toBe(2);
      await prisma.aiTurn.delete({ where: { id: turn.id } });
      await prisma.aiConversation.delete({ where: { id: foreign.id } });
    });

    it('deletes the whole history of the caller only', async () => {
      await seedConversation('granted', 'all-1');
      await seedConversation('granted', 'all-2');
      const foreign = await seedConversation('peer', 'all-foreign');

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await on('delete', '/ai/conversations', 'granted');
        expect([response.status, response.body.data]).toEqual([200, null]);
      }
      expect(
        await prisma.aiConversation.count({
          where: { userId: user('granted').id },
        }),
      ).toBe(0);
      expect(
        await prisma.aiConversation.count({ where: { id: foreign.id } }),
      ).toBe(1);
      await prisma.aiConversation.delete({ where: { id: foreign.id } });
    });
  });

  describe('POST /ai/messages/:id/feedback', () => {
    it('stores one feedback per answer with the question and answer, replaced on resend', async () => {
      const conversation = await seedConversation('granted', 'feedback', 2);
      const secondAnswer = conversation.messageIds[3];
      const path = `/ai/messages/${secondAnswer}/feedback`;

      const first = await on('post', path, 'granted', {
        rating: 'report',
        reason: 'wrong_information',
        note: mark('note'),
      });
      expect(first.status).toBe(201);
      expect(first.body.data).toEqual({
        messageId: secondAnswer,
        rating: 'report',
        reason: 'wrong_information',
        note: mark('note'),
      });
      const stored = await prisma.aiFeedback.findUniqueOrThrow({
        where: { messageId: secondAnswer },
      });
      // The question is the learner message right before this answer.
      expect(stored).toMatchObject({
        rating: 'report',
        reason: 'wrong_information',
        note: mark('note'),
        questionText: mark('feedback-user-2'),
        answerText: mark('feedback-model-2'),
      });

      const second = await on('post', path, 'granted', { rating: 'helpful' });
      expect(second.status).toBe(201);
      const rows = await prisma.aiFeedback.findMany({
        where: { messageId: secondAnswer },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: stored.id,
        rating: 'helpful',
        reason: null,
        note: null,
        questionText: mark('feedback-user-2'),
      });
      await prisma.aiConversation.delete({ where: { id: conversation.id } });
    });

    it('answers the same 404 for a learner message, a foreign answer and a missing one', async () => {
      const mine = await seedConversation('granted', 'feedback-mine');
      const foreign = await seedConversation('peer', 'feedback-foreign');
      const bodies = [];
      for (const id of [
        mine.messageIds[0],
        foreign.messageIds[1],
        2_147_483_647,
      ]) {
        const response = await on(
          'post',
          `/ai/messages/${String(id)}/feedback`,
          'granted',
          { rating: 'report' },
        );
        expect(response.status).toBe(404);
        bodies.push(response.body.error);
      }
      expect(bodies[0]).toEqual(bodies[1]);
      expect(bodies[1]).toEqual(bodies[2]);
      expect(
        await prisma.aiFeedback.count({
          where: {
            messageId: { in: [mine.messageIds[0], foreign.messageIds[1]] },
          },
        }),
      ).toBe(0);
      await prisma.aiConversation.deleteMany({
        where: { id: { in: [mine.id, foreign.id] } },
      });
    });

    it('validates the body', async () => {
      const conversation = await seedConversation('granted', 'feedback-body');
      const path = `/ai/messages/${conversation.messageIds[1]}/feedback`;
      for (const body of [
        {},
        { rating: 'great' },
        { rating: 'report', note: 'x'.repeat(501) },
        { rating: 'report', reason: 'x'.repeat(101) },
        { rating: 'report', extra: true },
      ]) {
        await expectError(
          on('post', path, 'granted', body),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
      const longest = await on('post', path, 'granted', {
        rating: 'unclear',
        note: 'x'.repeat(500),
      });
      expect(longest.status).toBe(201);
      await prisma.aiConversation.delete({ where: { id: conversation.id } });
    });
  });

  describe('PUT /ai/settings', () => {
    it('switches the AI tutor of the caller only', async () => {
      const response = await on('put', '/ai/settings', 'granted', {
        tutorEnabled: false,
      });
      expect([response.status, response.body.data]).toEqual([
        200,
        { tutorEnabled: false },
      ]);
      expect(
        (await on('get', '/ai/status', 'granted')).body.data,
      ).toMatchObject({ available: true, tutorEnabled: false });
      expect((await on('get', '/ai/status', 'peer')).body.data).toMatchObject({
        tutorEnabled: true,
      });

      for (const body of [{}, { tutorEnabled: 'false' }, { tutorEnabled: 0 }]) {
        await expectError(
          on('put', '/ai/settings', 'granted', body),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
      await on('put', '/ai/settings', 'granted', { tutorEnabled: true });
    });
  });

  describe('admin routes', () => {
    it('refuse a learner on every route', async () => {
      const target = user('fresh').id;
      for (const [method, path, body] of [
        ['get', `/admin/users/${target}/ai-access`, undefined],
        [
          'put',
          `/admin/users/${target}/ai-access`,
          {
            granted: true,
            kind: 'internal_test',
            confirmAdultTestAccount: true,
          },
        ],
        ['put', '/admin/ai/runtime', { enabled: false }],
        ['get', '/admin/ai/feedback', undefined],
      ] as const) {
        await expectError(on(method, path, 'granted', body), 403, 'FORBIDDEN');
      }
      expect(
        await prisma.aiChatAccess.count({ where: { userId: target } }),
      ).toBe(0);
      expect(
        await prisma.aiRuntimeState.findUnique({ where: { id: 1 } }),
      ).toBeNull();
    });

    it('grants, revokes and grants again, one audit row per change', async () => {
      const target = user('fresh').id;
      const path = `/admin/users/${target}/ai-access`;
      const granting = {
        granted: true,
        kind: 'committee_demo',
        confirmAdultTestAccount: true,
      };

      const none = await on('get', path, 'admin');
      expect([none.status, none.body.data]).toEqual([
        200,
        {
          userId: target,
          granted: false,
          kind: null,
          grantedAt: null,
          revokedAt: null,
        },
      ]);

      // Granting needs the kind and the adult-test-account confirmation.
      for (const body of [
        { granted: true },
        { granted: true, kind: 'committee_demo' },
        { granted: true, confirmAdultTestAccount: true },
        { ...granting, confirmAdultTestAccount: false },
        { ...granting, kind: 'everyone' },
        { ...granting, granted: 'yes' },
        {},
      ]) {
        await expectError(
          on('put', path, 'admin', body),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
      expect(
        await prisma.aiChatAccess.count({ where: { userId: target } }),
      ).toBe(0);
      expect((await on('get', '/ai/status', 'fresh')).body.data).toEqual({
        available: false,
      });

      const grantId = randomUUID();
      const granted = await on('put', path, 'admin', granting, grantId);
      expect(granted.status).toBe(200);
      expect(granted.body.data).toEqual({
        userId: target,
        granted: true,
        kind: 'committee_demo',
        grantedAt: expect.any(String) as unknown,
        revokedAt: null,
      });
      expect((await on('get', path, 'admin')).body.data).toEqual(
        granted.body.data,
      );
      expect((await on('get', '/ai/status', 'fresh')).body.data).toMatchObject({
        available: true,
        tutorEnabled: true,
      });
      const grantAudit = await auditRows('ai.access_granted', String(target));
      expect(grantAudit).toHaveLength(1);
      expect(grantAudit[0]).toMatchObject({
        targetType: 'user',
        correlationId: grantId,
        beforeSummary: { granted: false },
        afterSummary: { granted: true, kind: 'committee_demo' },
      });

      // The same grant again changes nothing and writes no audit row.
      expect((await on('put', path, 'admin', granting)).status).toBe(200);
      expect(await auditRows('ai.access_granted', String(target))).toHaveLength(
        1,
      );

      await on('put', '/ai/settings', 'fresh', { tutorEnabled: false });
      const revoked = await on('put', path, 'admin', { granted: false });
      expect(revoked.status).toBe(200);
      expect(revoked.body.data).toMatchObject({
        granted: false,
        kind: 'committee_demo',
        revokedAt: expect.any(String) as unknown,
      });
      expect((await on('get', '/ai/status', 'fresh')).body.data).toEqual({
        available: false,
      });
      expect((await on('put', path, 'admin', { granted: false })).status).toBe(
        200,
      );
      const revokeAudit = await auditRows('ai.access_revoked', String(target));
      expect(revokeAudit).toHaveLength(1);
      expect(revokeAudit[0]).toMatchObject({
        beforeSummary: { granted: true, kind: 'committee_demo' },
        afterSummary: { granted: false },
      });

      // Granting again reuses the row and keeps the learner's tutor switch.
      const again = await on('put', path, 'admin', {
        ...granting,
        kind: 'internal_test',
      });
      expect(again.body.data).toMatchObject({
        granted: true,
        kind: 'internal_test',
        revokedAt: null,
      });
      expect(
        await prisma.aiChatAccess.findMany({
          where: { userId: target },
          select: { tutorEnabled: true, grantedById: true },
        }),
      ).toEqual([{ tutorEnabled: false, grantedById: user('admin').id }]);
      expect(await auditRows('ai.access_granted', String(target))).toHaveLength(
        2,
      );
    });

    it('never grants to an account that is not active, but still revokes it', async () => {
      const target = user('suspended').id;
      const path = `/admin/users/${target}/ai-access`;
      await prisma.user.update({
        where: { id: target },
        data: { status: 'suspended' },
      });
      await on('put', path, 'admin', { granted: false });
      expect((await on('get', path, 'admin')).body.data).toMatchObject({
        granted: false,
      });

      await expectError(
        on('put', path, 'admin', {
          granted: true,
          kind: 'internal_test',
          confirmAdultTestAccount: true,
        }),
        409,
        'USER_NOT_ACTIVE',
      );
      expect(
        await prisma.aiChatAccess.count({
          where: { userId: target, revokedAt: null },
        }),
      ).toBe(0);
      expect(await auditRows('ai.access_granted', String(target))).toHaveLength(
        0,
      );

      for (const method of ['get', 'put'] as const) {
        await expectError(
          on(method, '/admin/users/2147483647/ai-access', 'admin', {
            granted: false,
          }),
          404,
          'USER_NOT_FOUND',
        );
      }
    });

    it('writes the single kill-switch row and an audit row; a provider pause outlives the switch', async () => {
      const offId = randomUUID();
      const off = await on(
        'put',
        '/admin/ai/runtime',
        'admin',
        { enabled: false, reason: mark('maintenance') },
        offId,
      );
      expect(off.status).toBe(200);
      expect(off.body.data).toEqual({
        enabled: false,
        reason: mark('maintenance'),
        blockedUntil: null,
        updatedAt: expect.any(String) as unknown,
      });
      expect(
        await prisma.aiRuntimeState.findUnique({ where: { id: 1 } }),
      ).toMatchObject({ enabled: false, updatedById: user('admin').id });
      expect(
        await prisma.auditLog.findMany({
          where: { action: 'ai.runtime_disabled', correlationId: offId },
        }),
      ).toMatchObject([
        {
          actorId: user('admin').id,
          targetType: 'ai_runtime',
          beforeSummary: { enabled: true },
          afterSummary: { enabled: false, reason: mark('maintenance') },
        },
      ]);

      // ADR-010 §5: only the next Pacific midnight ends a provider pause.
      const pause = new Date(Date.now() + 3_600_000);
      await prisma.aiRuntimeState.update({
        where: { id: 1 },
        data: { blockedUntil: pause },
      });
      const still = await on('put', '/admin/ai/runtime', 'admin', {
        enabled: false,
      });
      expect(still.body.data).toMatchObject({
        enabled: false,
        reason: null,
        blockedUntil: pause.toISOString(),
      });

      const onId = randomUUID();
      const enabled = await on(
        'put',
        '/admin/ai/runtime',
        'admin',
        { enabled: true },
        onId,
      );
      expect(enabled.body.data).toMatchObject({
        enabled: true,
        reason: null,
        blockedUntil: pause.toISOString(),
      });
      expect(
        (await prisma.aiRuntimeState.findUniqueOrThrow({ where: { id: 1 } }))
          .blockedUntil,
      ).toEqual(pause);
      expect(
        await prisma.auditLog.count({
          where: { action: 'ai.runtime_enabled', correlationId: onId },
        }),
      ).toBe(1);
      // The table can never hold a second row.
      await expect(
        prisma.$executeRaw`INSERT INTO "AiRuntimeState" ("id") VALUES (2)`,
      ).rejects.toThrow();

      for (const body of [
        {},
        { enabled: 'no' },
        { enabled: false, reason: 'x'.repeat(501) },
      ]) {
        await expectError(
          on('put', '/admin/ai/runtime', 'admin', body),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
    });

    it('GET /admin/ai/runtime reads the kill switch (admin only) and writes no audit row', async () => {
      await expectError(
        on('get', '/admin/ai/runtime', null),
        401,
        'UNAUTHORIZED',
      );
      await expectError(
        on('get', '/admin/ai/runtime', 'granted'),
        403,
        'FORBIDDEN',
      );
      const read = async () => {
        const response = await on('get', '/admin/ai/runtime', 'admin');
        expect(response.status).toBe(200);
        return response.body.data;
      };

      // No row means the chat is on.
      expect(await read()).toEqual({
        enabled: true,
        reason: null,
        blockedUntil: null,
        updatedAt: null,
      });
      expect(
        await prisma.aiRuntimeState.findUnique({ where: { id: 1 } }),
      ).toBeNull();

      const off = await on('put', '/admin/ai/runtime', 'admin', {
        enabled: false,
        reason: mark('read-off'),
      });
      const audited = await prisma.auditLog.count();
      expect(await read()).toEqual({
        enabled: false,
        reason: mark('read-off'),
        blockedUntil: null,
        updatedAt: (off.body.data as { updatedAt: string }).updatedAt,
      });

      // A provider pause is the row's own; the test sets it directly.
      const pause = new Date(Date.now() + 3_600_000);
      await prisma.aiRuntimeState.update({
        where: { id: 1 },
        data: { blockedUntil: pause },
      });
      expect(await read()).toMatchObject({
        enabled: false,
        blockedUntil: pause.toISOString(),
      });
      expect(await prisma.auditLog.count()).toBe(audited);

      await on('put', '/admin/ai/runtime', 'admin', { enabled: true });
      expect(await read()).toEqual({
        enabled: true,
        reason: null,
        blockedUntil: pause.toISOString(),
        updatedAt: expect.any(String) as unknown,
      });
      expect(await prisma.auditLog.count()).toBe(audited + 1);
    });

    it('lists feedback by rating with a cursor and without any identity', async () => {
      const conversation = await seedConversation('granted', 'report', 3);
      const answers = [1, 3, 5].map((index) => conversation.messageIds[index]);
      const ratings = ['report', 'helpful', 'report'] as const;
      for (const [index, messageId] of answers.entries()) {
        await on('post', `/ai/messages/${messageId}/feedback`, 'granted', {
          rating: ratings[index],
          note: mark(`report-note-${index}`),
        });
      }

      // Other suites may hold feedback too: walk every page, keep our rows.
      const seen: Array<Record<string, unknown>> = [];
      let cursor: number | null = null;
      for (let page = 0; page < 500; page += 1) {
        const query: string =
          cursor === null ? '' : `&cursor=${String(cursor)}`;
        const response = await on(
          'get',
          `/admin/ai/feedback?rating=report&limit=1${query}`,
          'admin',
        );
        expect(response.status).toBe(200);
        const data = response.body.data as Page<Record<string, unknown>>;
        expect(data.items.length).toBeLessThanOrEqual(1);
        seen.push(...data.items);
        cursor = data.nextCursor;
        if (cursor === null) break;
      }
      expect(cursor).toBeNull();
      expect(seen.every((item) => item.rating === 'report')).toBe(true);
      const ids = seen.map((item) => Number(item.id));
      expect(ids).toEqual([...ids].sort((a, b) => b - a));
      const ours = seen.filter((item) =>
        String(item.note).startsWith(mark('report-note-')),
      );
      expect(ours).toEqual([
        {
          id: expect.any(Number) as unknown,
          rating: 'report',
          reason: null,
          note: mark('report-note-2'),
          questionText: mark('report-user-3'),
          answerText: mark('report-model-3'),
          createdAt: expect.any(String) as unknown,
        },
        expect.objectContaining({
          note: mark('report-note-0'),
          questionText: mark('report-user-1'),
        }) as unknown,
      ]);
      // Q392: the page shows the exchange, never who wrote it.
      expect(JSON.stringify(seen)).not.toContain(`aig${run}-granted`);
      expect(JSON.stringify(seen)).not.toContain(mark('granted'));

      const every = await on('get', '/admin/ai/feedback?limit=100', 'admin');
      expect(
        (every.body.data as Page<{ note: string | null }>).items.filter(
          (item) => String(item.note).startsWith(mark('report-note-')),
        ),
      ).toHaveLength(3);
      for (const query of ['rating=bad', 'limit=0', 'cursor=-1']) {
        await expectError(
          on('get', `/admin/ai/feedback?${query}`, 'admin'),
          400,
          'REQUEST_VALIDATION_FAILED',
        );
      }
      await prisma.aiConversation.delete({ where: { id: conversation.id } });
    });
  });
});
