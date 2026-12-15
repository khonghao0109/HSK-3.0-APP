/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M3.8b V3: learner video reads and `/levels` have their own read limit of
 * 60 per minute, so browsing the video list does not hit the global 20 per
 * minute. Only NODE_ENV=test raises it (UI-UP 3b), and the limit is resolved
 * per request, so the cases below read as production. Own file: counters are per handler and tracker.
 * 61 requests per case in a row: each case gets 30 s, not jest's 5 s.
 */
describe('Learner video read limits E2E', () => {
  let app: INestApplication;
  let token: string;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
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
    const email = `learner-videos-limit-${suffix}@example.com`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Videos limit' })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);
    token = login.body.data.accessToken as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  const nodeEnv = process.env.NODE_ENV;
  beforeEach(() => {
    process.env.NODE_ENV = 'production';
  });
  afterEach(() => {
    process.env.NODE_ENV = nodeEnv;
  });

  it('1. lets a learner read the video list 60 times a minute, then answers 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) {
      const response = await request(app.getHttpServer())
        .get('/api/v1/learning/videos?limit=24')
        .set('Authorization', `Bearer ${token}`);
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  }, 30_000);

  it('2. lets a signed-in learner read /levels 60 times a minute, then answers 429', async () => {
    // A bearer token makes the tracker this learner (CustomThrottlerGuard), not the shared loopback IP.
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) {
      const response = await request(app.getHttpServer())
        .get('/api/v1/levels')
        .set('Authorization', `Bearer ${token}`);
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  }, 30_000);
});
