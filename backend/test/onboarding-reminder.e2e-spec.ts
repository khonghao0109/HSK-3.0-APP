/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * GĐ5-CLOSE F3 (Q468): the study reminder switch and time change on the
 * active goal in place. No new goal, and the learning plan (id, items) stays
 * exactly as it was: unlike POST /onboarding/goals, which re-plans.
 */
describe('Study reminder settings on the current goal (F3) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let levelId: number;
  let lessonId: number | undefined;
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  let seq = 0;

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

    levelId = (
      await prisma.level.upsert({
        where: { code: 'HSK4' },
        update: {
          status: 'published',
          publishedAt: new Date(),
          deletedAt: null,
        },
        create: {
          code: 'HSK4',
          name: 'HSK 4',
          orderIndex: 4,
          minBand: 4,
          maxBand: 4,
          status: 'published',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;
    lessonId = (
      await prisma.lesson.create({
        data: {
          levelId,
          title: 'F3 reminder lesson',
          orderIndex: 980_000 + Math.floor(Math.random() * 10_000),
          slug: `f3-reminder-${suffix}`,
          status: 'published',
          publishedAt: new Date(),
          topics: {
            create: {
              title: 'F3 topic',
              content: [{ type: 'text', value: 'F3' }],
              orderIndex: 1,
              status: 'published',
              publishedAt: new Date(),
            },
          },
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    try {
      // Other suites count the ready lessons of HSK4: this one leaves none.
      if (prisma && lessonId !== undefined) {
        await prisma.lesson.update({
          where: { id: lessonId },
          data: { status: 'archived', deletedAt: new Date() },
        });
      }
    } finally {
      await app?.close();
    }
  });

  const api = () => request(app.getHttpServer());

  async function learnerWithPlan() {
    seq += 1;
    const registered = await api()
      .post('/api/v1/auth/register')
      .send({ email: `f3-${seq}-${suffix}@example.com`, password })
      .expect(201);
    const token = registered.body.data.accessToken as string;
    await api()
      .post('/api/v1/onboarding/goals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        targetLevelId: levelId,
        targetBand: 4,
        dailyMinutes: 15,
        learningPurpose: 'hsk_exam',
        reminderEnabled: true,
        reminderTime: '19:00',
        startDate: '2026-12-11',
      })
      .expect(201);
    await api()
      .post('/api/v1/learning-plans')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    return token;
  }

  async function snapshot(token: string) {
    const goal = await api()
      .get('/api/v1/onboarding/goals/current')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const plan = await api()
      .get('/api/v1/learning-plans/current')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return { goal: goal.body.data, plan: plan.body.data };
  }

  function putReminder(token: string, body: Record<string, unknown>) {
    return api()
      .put('/api/v1/onboarding/goals/current/reminder')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  it('[R1] turns the reminder off and on again without touching the goal row or the plan', async () => {
    const token = await learnerWithPlan();
    const before = await snapshot(token);

    const off = await putReminder(token, { reminderEnabled: false }).expect(
      200,
    );
    expect(off.body.data).toMatchObject({
      id: before.goal.id,
      reminderEnabled: false,
      reminderTime: null,
    });
    const on = await putReminder(token, {
      reminderEnabled: true,
      reminderTime: '07:30',
    }).expect(200);
    expect(on.body.data).toMatchObject({
      id: before.goal.id,
      reminderEnabled: true,
      reminderTime: '07:30',
    });

    const after = await snapshot(token);
    expect(after.goal).toEqual({
      ...before.goal,
      reminderTime: '07:30',
      updatedAt: expect.any(String),
    });
    expect(after.plan).toEqual(before.plan);
    const status = await api()
      .get('/api/v1/onboarding/status')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(status.body.data.nextStep).toBe('ready');
  });

  it('[R2] validates like the plan screen and needs an active goal and a login', async () => {
    const token = await learnerWithPlan();
    for (const body of [
      { reminderEnabled: true },
      { reminderEnabled: false, reminderTime: '07:00' },
      { reminderEnabled: true, reminderTime: '25:00' },
      { reminderEnabled: 'true', reminderTime: '07:00' },
      { reminderEnabled: true, reminderTime: '07:00', dailyMinutes: 30 },
    ]) {
      await putReminder(token, body).expect(400);
    }
    const bare = await api()
      .post('/api/v1/auth/register')
      .send({ email: `f3-nogoal-${suffix}@example.com`, password })
      .expect(201);
    await putReminder(bare.body.data.accessToken as string, {
      reminderEnabled: false,
    }).expect(404);
    await api()
      .put('/api/v1/onboarding/goals/current/reminder')
      .send({ reminderEnabled: false })
      .expect(401);
  });
});
