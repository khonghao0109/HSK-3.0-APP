/// <reference types="jest" />

import { randomBytes, randomUUID } from 'node:crypto';

import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getStorageToken, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { CustomThrottlerGuard } from '../src/common/guards/custom-throttler.guard';
import { configureTrustProxy } from '../src/config/runtime-security';
import { PostgresThrottlerStorage } from '../src/infrastructure/rate-limit/postgres-throttler.storage';
import { RateLimitModule } from '../src/infrastructure/rate-limit/rate-limit.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const TTL_MS = 60_000;
const LIMIT = 20;
const CONCURRENT_HITS = 50;
/**
 * GĐ5-TAIL B2: each replica's pool. Prisma's default (2 × CPUs + 1, 21 here)
 * made 50 concurrent requests open up to 42 connections to a PostgreSQL that
 * other sessions share (max_connections 100); when they did not fit, the
 * storage threw P2037 and the request was a 500, not a 429. Five per replica
 * still races two pools on one counter.
 */
const REPLICA_POOL_SIZE = 5;

function replicaDatabaseUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.searchParams.set('connection_limit', String(REPLICA_POOL_SIZE));
  return url.toString();
}

@Controller()
class ProbeController {
  @Get('probe')
  probe() {
    return { ok: true };
  }
}

/** One backend replica: its own Nest app and Prisma pool, shared database. */
async function createReplica(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        load: [
          () => ({
            app: { trustProxyHops: 1 },
            jwt: { secrets: {}, activeKid: 'none' },
          }),
        ],
      }),
      PrismaModule,
      ThrottlerModule.forRootAsync({
        imports: [RateLimitModule],
        inject: [PostgresThrottlerStorage],
        useFactory: (storage: PostgresThrottlerStorage) => ({
          throttlers: [{ ttl: TTL_MS, limit: LIMIT }],
          storage,
        }),
      }),
    ],
    controllers: [ProbeController],
    providers: [{ provide: APP_GUARD, useClass: CustomThrottlerGuard }],
  })
    .overrideProvider(PrismaService)
    .useFactory({
      factory: () =>
        new PrismaService({
          datasources: { db: { url: replicaDatabaseUrl() } },
        }),
    })
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureTrustProxy(app, app.get(ConfigService));
  await app.listen(0, '127.0.0.1');
  return app;
}

describe('PostgreSQL rate limit storage (e2e)', () => {
  let replicas: INestApplication[];
  let storage: PostgresThrottlerStorage;
  let prisma: PrismaService;
  const keyPrefix = `h4b-e2e-${randomUUID()}`;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    replicas = [await createReplica(), await createReplica()];
    storage = replicas[0].get(PostgresThrottlerStorage);
    prisma = replicas[0].get(PrismaService);
  });

  afterAll(async () => {
    await prisma?.rateLimitCounter.deleteMany({
      where: { key: { startsWith: keyPrefix } },
    });
    await Promise.all((replicas ?? []).map((replica) => replica.close()));
  });

  const counter = (key: string) =>
    prisma.rateLimitCounter.findUniqueOrThrow({ where: { key } });

  it('never admits more than the limit under concurrent increments', async () => {
    const key = `${keyPrefix}-concurrent`;

    const records = await Promise.all(
      Array.from({ length: CONCURRENT_HITS }, () =>
        storage.increment(key, TTL_MS, LIMIT, TTL_MS),
      ),
    );

    const admitted = records.filter((record) => !record.isBlocked);
    expect(admitted).toHaveLength(LIMIT);
    expect(new Set(admitted.map((record) => record.totalHits))).toEqual(
      new Set(Array.from({ length: LIMIT }, (_, index) => index + 1)),
    );
    expect(records.filter((record) => record.isBlocked)).toHaveLength(
      CONCURRENT_HITS - LIMIT,
    );
    await expect(counter(key)).resolves.toMatchObject({ points: LIMIT + 1 });
  });

  it('enforces one limit across replicas for concurrent HTTP requests', async () => {
    const clientIp = `2001:db8::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;

    const responses = await Promise.all(
      Array.from({ length: CONCURRENT_HITS }, (_, index) =>
        request(replicas[index % replicas.length].getHttpServer())
          .get('/probe')
          .set('X-Forwarded-For', clientIp),
      ),
    );

    const statuses = responses.map((response) => response.status);
    // A storage or connection failure is a 500, never counted as a 429.
    expect(
      statuses.filter((status) => status !== 200 && status !== 429),
    ).toEqual([]);
    expect(statuses.filter((status) => status === 200)).toHaveLength(LIMIT);
    expect(statuses.filter((status) => status === 429)).toHaveLength(
      CONCURRENT_HITS - LIMIT,
    );
  });

  it('keeps blocked hits uncounted and restarts the window after expiry', async () => {
    const key = `${keyPrefix}-window`;
    for (let hit = 1; hit <= 2; hit += 1) {
      await expect(
        storage.increment(key, TTL_MS, 2, 5_000),
      ).resolves.toMatchObject({ totalHits: hit, isBlocked: false });
    }

    const blocked = await storage.increment(key, TTL_MS, 2, 5_000);
    expect(blocked).toMatchObject({ totalHits: 3, isBlocked: true });
    expect(blocked.timeToBlockExpire).toBeGreaterThan(0);
    expect(blocked.timeToBlockExpire).toBeLessThanOrEqual(5);
    const blockedRow = await counter(key);

    await storage.increment(key, TTL_MS, 2, 5_000);
    await expect(counter(key)).resolves.toEqual(blockedRow);

    await prisma.$executeRaw`
      UPDATE "RateLimitCounter"
      SET "expireAt" = CURRENT_TIMESTAMP - INTERVAL '1 second'
      WHERE "key" = ${key}
    `;
    await expect(
      storage.increment(key, TTL_MS, 2, 5_000),
    ).resolves.toMatchObject({ totalHits: 1, isBlocked: false });
  });

  it('purges expired counters and keeps live ones', async () => {
    const expired = `${keyPrefix}-expired`;
    const live = `${keyPrefix}-live`;
    await prisma.$executeRaw`
      INSERT INTO "RateLimitCounter" ("key", "points", "expireAt") VALUES
        (${expired}, 3, CURRENT_TIMESTAMP - INTERVAL '1 second'),
        (${live}, 3, CURRENT_TIMESTAMP + INTERVAL '60 seconds')
    `;

    // Do not assert how many rows this call deleted: another purge path (the
    // app instance's interval cleanup, or SKIP LOCKED on a parallel purger) may
    // remove the expired row first (CI run 41396952364). Only the end state is
    // deterministic: the expired counter is gone and the live one survives.
    await storage.purgeExpired();

    await expect(
      prisma.rateLimitCounter.findMany({
        where: { key: { in: [expired, live] } },
        select: { key: true },
      }),
    ).resolves.toEqual([{ key: live }]);
  });

  it('wires the application throttler to PostgreSQL storage', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    try {
      expect(moduleRef.get(getStorageToken())).toBeInstanceOf(
        PostgresThrottlerStorage,
      );
    } finally {
      await moduleRef.close();
    }
  });

  it('gives the application routes the Q539 default and keeps a route limit', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    const nodeEnv = process.env.NODE_ENV;
    try {
      await app.listen(0, '127.0.0.1');
      const config = app.get(ConfigService);
      const kid = config.getOrThrow<string>('jwt.activeKid');
      const secrets = config.getOrThrow<Record<string, string>>('jwt.secrets');
      const bearer = `Bearer ${new JwtService().sign(
        { sub: 2_000_000_000 },
        { secret: secrets[kid], expiresIn: 60, header: { kid, alg: 'HS256' } },
      )}`;
      const server = app.getHttpServer();
      // Limits are resolved per request; NODE_ENV=test would answer 1000.
      process.env.NODE_ENV = 'production';

      const guest = await request(server).get('/learning/levels').expect(200);
      const user = await request(server)
        .get('/learning/levels')
        .set('Authorization', bearer)
        .expect(200);
      const login = await request(server)
        .post('/auth/login')
        .set('Authorization', bearer)
        .send({
          email: `${keyPrefix}@example.test`,
          password: 'not-a-real-password',
        })
        .expect(401);

      expect(guest.headers['x-ratelimit-limit']).toBe('60');
      expect(user.headers['x-ratelimit-limit']).toBe('120');
      expect(login.headers['x-ratelimit-limit']).toBe('10');
    } finally {
      process.env.NODE_ENV = nodeEnv;
      await app.close();
    }
  });
});
