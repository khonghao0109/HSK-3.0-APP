/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { normalizePinyin } from '../src/common/utils/normalize-pinyin';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  OBJECT_STORAGE,
  ObjectStoragePort,
} from '../src/infrastructure/storage/object-storage.port';
import { ReviewService } from '../src/modules/learning/review/review.service';
import { AnonymizeAccountJob } from '../src/modules/user/jobs/anonymize-account.job';
import { DataExportJob } from '../src/modules/user/jobs/data-export.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const MIN = 60_000;
const DAY = 86_400_000;
type Grade = 'again' | 'hard' | 'good' | 'easy';

/**
 * M3.5 (C-05): scheduler correctness at the DB and API seams, the timezone of
 * the daily limit, and retention of `ReviewEvent` (ADR-001: never deleted).
 */
describe('Review scheduler E2E (M3.5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reviews: ReviewService;
  const tag = `m35${Date.now()}`;
  let seq = 0;
  const password = 'StrongPassword123!';

  interface Learner {
    id: number;
    token: string;
    cards: { cardId: number; wordId: number }[];
  }

  const api = () => request(app.getHttpServer());
  const key = (label: string) => `${tag}-${label}-${(seq += 1)}`;
  const auth = (who: Learner) => `Bearer ${who.token}`;

  /** A learner with `count` cards of saved public words, due `dueAt(i)`. */
  async function learner(
    name: string,
    count: number,
    dueAt: (i: number) => Date = (i) =>
      new Date(Date.now() - (count - i) * DAY),
  ): Promise<Learner> {
    const email = `${tag}-${name}@example.com`;
    const registered = await api()
      .post('/api/v1/auth/register')
      .send({ email, password, name })
      .expect(201);
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    const cards: Learner['cards'] = [];
    for (let i = 0; i < count; i += 1) {
      const pinyin = `${tag}${name}${i}`;
      const word = await prisma.word.create({
        data: {
          hanzi: '复习',
          pinyin,
          pinyinNormalized: normalizePinyin(pinyin),
          status: 'published',
          meanings: { create: [{ meaningOrder: 1, meaningEn: `${name}${i}` }] },
        },
        select: { id: true },
      });
      await prisma.userWord.create({
        data: { userId: user.id, wordId: word.id },
      });
      const created = await prisma.reviewCard.create({
        data: {
          userId: user.id,
          wordId: word.id,
          dueAt: dueAt(i),
          schedulerVersion: 'sm2-v1',
        },
        select: { id: true },
      });
      cards.push({ cardId: created.id, wordId: word.id });
    }
    return {
      id: user.id,
      token: registered.body.data.accessToken as string,
      cards,
    };
  }

  /** An event written straight to the DB, graded at `reviewedAt`. */
  const event = (
    cardId: number,
    reviewedAt: Date,
    label = 'ev',
  ): Prisma.ReviewEventCreateManyInput => ({
    cardId,
    grade: 'good',
    previousState: 'new',
    nextState: 'learning',
    previousDueAt: reviewedAt,
    nextDueAt: new Date(reviewedAt.getTime() + 10 * MIN),
    previousIntervalDays: 0,
    nextIntervalDays: 0,
    previousEaseFactor: 2.5,
    nextEaseFactor: 2.5,
    idempotencyKey: key(label),
    reviewedAt,
  });

  const setTimezone = (userId: number, timezone: string) =>
    prisma.userProfile.upsert({
      where: { userId },
      update: { timezone },
      create: { userId, timezone },
    });

  const eventsOf = (userId: number) =>
    prisma.reviewEvent.findMany({
      where: { card: { userId } },
      orderBy: { id: 'asc' },
    });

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
    reviews = app.get(ReviewService);
  });

  afterAll(async () => {
    jest.useRealTimers();
    await prisma?.rateLimitCounter.deleteMany();
    if (app) await app.close();
  });

  describe('UTC instants through Prisma and the due filter', () => {
    it('reads back dueAt and lastReviewedAt to the millisecond, also on a DST day', async () => {
      const who = await learner('roundtrip', 1);
      const dueAt = new Date('2026-03-29T01:30:00.123Z'); // London springs forward
      const lastReviewedAt = new Date('2026-03-08T07:00:00.999Z'); // New York too
      await prisma.reviewCard.update({
        where: { id: who.cards[0].cardId },
        data: { dueAt, lastReviewedAt },
      });
      const back = await prisma.reviewCard.findUniqueOrThrow({
        where: { id: who.cards[0].cardId },
      });
      expect(back.dueAt.toISOString()).toBe('2026-03-29T01:30:00.123Z');
      expect(back.lastReviewedAt?.toISOString()).toBe(
        '2026-03-08T07:00:00.999Z',
      );
      // The raw column holds the UTC wall clock, not a local one.
      const [raw] = await prisma.$queryRaw<Array<{ wall: string }>>(
        Prisma.sql`SELECT to_char("dueAt", 'YYYY-MM-DD HH24:MI:SS.MS') AS wall FROM "ReviewCard" WHERE id = ${who.cards[0].cardId}`,
      );
      expect(raw.wall).toBe('2026-03-29 01:30:00.123');
    });

    it('queues a card due exactly at now and leaves one due 1 ms later', async () => {
      const now = new Date(Date.now() - 1000);
      const who = await learner('boundary', 2, (i) =>
        i === 0 ? now : new Date(now.getTime() + 1),
      );
      const { data } = await reviews.getQueue(who.id, 50, now);
      expect(data.dueCount).toBe(1);
      expect(data.items.map((item) => item.cardId)).toEqual([
        who.cards[0].cardId,
      ]);
      const later = await reviews.getQueue(
        who.id,
        50,
        new Date(now.getTime() + 1),
      );
      expect(later.data.dueCount).toBe(2);
    });
  });

  describe('R4: the queue preview is what grading writes at the same now', () => {
    afterEach(() => jest.useRealTimers());

    it('stores, for every grade, exactly the previewed state, due date and interval', async () => {
      const who = await learner('preview', 4);
      // A review card that is overdue by 3 days, so elapsed time matters.
      const reviewed = new Date(Date.now() - 13 * DAY);
      await prisma.reviewCard.updateMany({
        where: { id: { in: who.cards.slice(2).map((c) => c.cardId) } },
        data: {
          state: 'review',
          intervalDays: 10,
          repetitions: 3,
          easeFactor: 2.36,
          lastReviewedAt: reviewed,
          dueAt: new Date(reviewed.getTime() + 10 * DAY),
        },
      });
      // Freeze only Date so the server and the test share one instant;
      // timers and I/O keep running.
      jest.useFakeTimers({
        doNotFake: [
          'hrtime',
          'nextTick',
          'performance',
          'queueMicrotask',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'requestIdleCallback',
          'cancelIdleCallback',
          'setImmediate',
          'clearImmediate',
          'setInterval',
          'clearInterval',
          'setTimeout',
          'clearTimeout',
        ],
        now: Date.now(),
      });

      const queue = await api()
        .get('/api/v1/review/queue')
        .set('Authorization', auth(who))
        .expect(200);
      type Preview = { state: string; dueAt: string; intervalDays: number };
      const items = queue.body.data.items as {
        cardId: number;
        preview: Record<Grade, Preview>;
      }[];
      const session = await api()
        .post('/api/v1/review/sessions')
        .set('Authorization', auth(who))
        .set('Idempotency-Key', key('session'))
        .send({})
        .expect(201);
      const sessionId = session.body.data.session.sessionId as number;

      // New cards get again/hard, overdue review cards get good/easy.
      const plan: Array<[number, Grade]> = [
        [who.cards[0].cardId, 'again'],
        [who.cards[1].cardId, 'hard'],
        [who.cards[2].cardId, 'good'],
        [who.cards[3].cardId, 'easy'],
      ];
      for (const [cardId, grade] of plan) {
        const preview = items.find((item) => item.cardId === cardId)!.preview[
          grade
        ];
        const graded = await api()
          .post(`/api/v1/review/sessions/${sessionId}/reviews`)
          .set('Authorization', auth(who))
          .set('Idempotency-Key', key('grade'))
          .send({ cardId, grade })
          .expect(201);
        expect(graded.body.data.next).toEqual(preview);
        const stored = await prisma.reviewCard.findUniqueOrThrow({
          where: { id: cardId },
        });
        expect({
          state: stored.state,
          dueAt: stored.dueAt.toISOString(),
          intervalDays: stored.intervalDays,
        }).toEqual(preview);
      }
      // Sanity: the review previews used the 13 elapsed days, not intervalDays 10.
      expect(
        items.find((item) => item.cardId === who.cards[2].cardId)!.preview.good
          .intervalDays,
      ).toBe(31);
    });
  });

  describe('Q282: the daily limit follows the timezone of each request', () => {
    // 2026-11-12 12:00 UTC is 19:00 on 12/11 in Hồ Chí Minh and 02:00 on 13/11 in Kiritimati.
    const now = new Date('2026-11-12T12:00:00.000Z');
    const hcmStart = new Date('2026-11-11T17:00:00.000Z');
    const kiriStart = new Date('2026-11-12T10:00:00.000Z');

    async function limited(name: string) {
      const who = await learner(
        name,
        12,
        () => new Date('2026-11-01T00:00:00.000Z'),
      );
      await prisma.reviewPreference.create({
        data: { userId: who.id, dailyCardLimit: 10, levelCodes: [] },
      });
      // One grade inside both local days, one only inside Hồ Chí Minh's,
      // one at 23:59 the day before in both.
      await prisma.reviewEvent.createMany({
        data: [
          event(who.cards[0].cardId, new Date(kiriStart.getTime() + MIN)),
          event(who.cards[1].cardId, new Date(kiriStart.getTime() - MIN)),
          event(who.cards[2].cardId, new Date(hcmStart.getTime() - MIN)),
          event(who.cards[3].cardId, hcmStart), // exactly 00:00 counts as today
        ],
      });
      return who;
    }

    it('counts grades of the local day after the learner moves timezone mid-day', async () => {
      const who = await limited('tzmove');
      await setTimezone(who.id, 'Asia/Ho_Chi_Minh');
      expect((await reviews.getQueue(who.id, 50, now)).data.items).toHaveLength(
        10 - 3,
      );

      await setTimezone(who.id, 'Pacific/Kiritimati');
      expect((await reviews.getQueue(who.id, 50, now)).data.items).toHaveLength(
        10 - 1,
      );
      expect((await reviews.getOverview(who.id, now)).data.timezone).toBe(
        'Pacific/Kiritimati',
      );

      // 12/11 01:00 in Pago Pago: its day began at 11:00 UTC, after all four grades.
      await setTimezone(who.id, 'Pacific/Pago_Pago');
      expect((await reviews.getQueue(who.id, 50, now)).data.items).toHaveLength(
        10,
      );
    });

    it.each(['', 'Mars/Base', 'UTC+7'])(
      'falls back to Asia/Ho_Chi_Minh for a stored timezone %p',
      async (stored) => {
        const who = await limited(`tzbad${(seq += 1)}`);
        await setTimezone(who.id, stored);
        expect((await reviews.getOverview(who.id, now)).data.timezone).toBe(
          'Asia/Ho_Chi_Minh',
        );
        expect(
          (await reviews.getQueue(who.id, 50, now)).data.items,
        ).toHaveLength(10 - 3);
      },
    );
  });

  describe('ADR-001: ReviewEvent is an immutable fact', () => {
    const snapshot = (rows: Awaited<ReturnType<typeof eventsOf>>) =>
      JSON.stringify(rows, (_k, v: unknown) =>
        typeof v === 'bigint' ? v.toString() : v,
      );

    it('keeps cards and events when the learner unsaves the word', async () => {
      const who = await learner('unsave', 1);
      await prisma.reviewEvent.createMany({
        data: [
          event(who.cards[0].cardId, new Date(Date.now() - 2 * DAY)),
          event(who.cards[0].cardId, new Date(Date.now() - DAY)),
        ],
      });
      const before = snapshot(await eventsOf(who.id));

      await api()
        .delete(`/api/v1/dictionary/words/${who.cards[0].wordId}/save`)
        .set('Authorization', auth(who))
        .expect(200);

      expect(await prisma.userWord.count({ where: { userId: who.id } })).toBe(
        0,
      );
      expect(
        await prisma.reviewCard.count({ where: { id: who.cards[0].cardId } }),
      ).toBe(1);
      expect(snapshot(await eventsOf(who.id))).toBe(before);
    });

    it('keeps every card and event through account anonymization', async () => {
      const who = await learner('anon', 2);
      await prisma.reviewEvent.createMany({
        data: who.cards.map((card) =>
          event(card.cardId, new Date(Date.now() - DAY)),
        ),
      });
      const before = snapshot(await eventsOf(who.id));

      const deletion = await api()
        .post('/api/v1/users/me/deletion-request')
        .set('Authorization', auth(who))
        .send({ password })
        .expect(202);
      const requestId = deletion.body.data.requestId as number;
      await prisma.$executeRaw(
        Prisma.sql`UPDATE "AccountDeletionRequest" SET "scheduledAt" = CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE id = ${requestId}`,
      );
      const job = new AnonymizeAccountJob(null, prisma, app.get(ConfigService));
      expect(await job.process({ requestId })).toBe(true);

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: who.id },
      });
      expect(user.email).toBe(`deleted+${who.id}@anonymized.invalid`);
      expect(await prisma.reviewCard.count({ where: { userId: who.id } })).toBe(
        2,
      );
      expect(snapshot(await eventsOf(who.id))).toBe(before);
    });

    it('rejects UPDATE and DELETE of a ReviewEvent row in the DB (trigger ReviewEvent_immutable)', async () => {
      const who = await learner('trigger', 1);
      await prisma.reviewEvent.createMany({
        data: [event(who.cards[0].cardId, new Date(Date.now() - DAY))],
      });
      const [row] = await eventsOf(who.id);
      const before = snapshot([row]);
      await expect(
        prisma.reviewEvent.update({
          where: { id: row.id },
          data: { grade: 'again' },
        }),
      ).rejects.toThrow('ReviewEvent rows are immutable');
      await expect(
        prisma.reviewEvent.delete({ where: { id: row.id } }),
      ).rejects.toThrow('ReviewEvent rows are immutable');
      expect(snapshot(await eventsOf(who.id))).toBe(before);
    });

    it('refuses to delete a card that has events (FK Restrict)', async () => {
      const who = await learner('restrict', 1);
      await prisma.reviewEvent.createMany({
        data: [event(who.cards[0].cardId, new Date())],
      });
      await expect(
        prisma.reviewCard.delete({ where: { id: who.cards[0].cardId } }),
      ).rejects.toMatchObject({ code: 'P2003' });
      expect(await eventsOf(who.id)).toHaveLength(1);
    });

    it('exports every event of every card, past one keyset batch of 1000', async () => {
      const who = await learner('export', 2);
      const base = Date.now() - 30 * DAY;
      await prisma.reviewEvent.createMany({
        data: Array.from({ length: 1003 }, (_v, i) =>
          event(who.cards[i % 2].cardId, new Date(base + i * MIN), 'bulk'),
        ),
      });
      const ids = (await eventsOf(who.id)).map((row) => row.id.toString());
      expect(ids).toHaveLength(1003);

      const created = await api()
        .post('/api/v1/users/me/data-exports')
        .set('Authorization', auth(who))
        .expect(202);
      const exportId = created.body.data.exportId as number;
      const storage = app.get<ObjectStoragePort>(OBJECT_STORAGE);
      await new DataExportJob(null, prisma, storage).process({ exportId });
      const download = await api()
        .get(`/api/v1/users/me/data-exports/${exportId}/download`)
        .set('Authorization', auth(who))
        .expect(200);
      const content = JSON.parse(download.text) as {
        reviewCards: Array<{ id: number; events: Array<{ id: string }> }>;
      };
      const exported = content.reviewCards.flatMap((card) =>
        card.events.map((row) => row.id),
      );
      expect(exported.sort()).toEqual([...ids].sort());
    });
  });
});
