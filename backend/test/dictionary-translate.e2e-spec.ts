/// <reference types="jest" />

import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { normalizeMeaning } from '../src/common/utils/normalize-meaning';
import { normalizePinyin } from '../src/common/utils/normalize-pinyin';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { DICTIONARY_TRANSLATE_LIMIT_PER_MINUTE } from '../src/modules/dictionary/dictionary.controller';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

type FakeCall = { url: URL; headers: IncomingHttpHeaders };
/** `hang`: never answers, so the backend's 3 s timeout fires. */
type FakeAnswer = { status?: number; body: string } | 'hang';

/** Stands in for translate.googleapis.com; no test may call Google. */
class FakeGoogleTranslate {
  readonly calls: FakeCall[] = [];
  readonly answers: FakeAnswer[] = [];
  private server?: Server;
  private readonly open = new Set<ServerResponse>();

  get url(): string {
    const address = this.server?.address() as AddressInfo;
    return `http://127.0.0.1:${String(address.port)}/translate_a/single`;
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      this.calls.push({
        url: new URL(req.url ?? '/', 'http://fake'),
        headers: req.headers,
      });
      const answer = this.answers.shift() ?? {
        status: 500,
        body: '{}',
      };
      if (answer === 'hang') {
        this.open.add(res);
        return;
      }
      res.writeHead(answer.status ?? 200, {
        'content-type': 'application/json',
      });
      res.end(answer.body);
    });
    await new Promise<void>((resolve) =>
      this.server?.listen(0, '127.0.0.1', resolve),
    );
  }

  async stop(): Promise<void> {
    for (const res of this.open) res.destroy();
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }
}

const google = (text: string, detected = 'en') => ({
  body: JSON.stringify([[[text, 'source', null, null, 10]], null, detected]),
});

/** Q569: `GET /dictionary/translate`, the "Bản dịch máy" card. */
describe('Dictionary translate E2E (Q569)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  const fake = new FakeGoogleTranslate();
  const wordIds: number[] = [];
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const previousUrl = process.env.DICTIONARY_TRANSLATE_URL;

  const api = () => request(app.getHttpServer());
  const translate = (query: string, bearer: string | null = token) => {
    const call = api().get('/api/v1/dictionary/translate').query({ query });
    return bearer ? call.set('Authorization', `Bearer ${bearer}`) : call;
  };
  const register = async (name: string) =>
    (
      await api()
        .post('/api/v1/auth/register')
        .send({
          email: `translate-${name}-${suffix}@example.com`,
          password: 'StrongPassword123!',
          name: `Translate ${name}`,
        })
        .expect(201)
    ).body.data.accessToken as string;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    await fake.start();
    process.env.DICTIONARY_TRANSLATE_URL = fake.url;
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

    // Made-up headwords (rare characters) so other suites' words never match.
    for (const [hanzi, pinyin, status] of [
      ['鸘鸙', 'shuāng yù', 'published'],
      ['鸘', 'shuāng', 'published'],
      ['鸙', 'yù', 'draft'],
    ] as const) {
      wordIds.push(
        (
          await prisma.word.create({
            data: {
              hanzi,
              pinyin,
              pinyinNormalized: normalizePinyin(pinyin),
              status,
              isPure: true,
              meanings: {
                create: [
                  {
                    meaningOrder: 1,
                    meaningEn: `translate e2e ${hanzi}`,
                    meaningEnNormalized: normalizeMeaning(
                      `translate e2e ${hanzi}`,
                    ),
                  },
                ],
              },
            },
            select: { id: true },
          })
        ).id,
      );
    }
    token = await register('learner');
  });

  afterAll(async () => {
    if (previousUrl === undefined) delete process.env.DICTIONARY_TRANSLATE_URL;
    else process.env.DICTIONARY_TRANSLATE_URL = previousUrl;
    if (prisma) {
      await prisma.word.deleteMany({ where: { id: { in: wordIds } } });
      await prisma.rateLimitCounter.deleteMany();
    }
    if (app) await app.close();
    await fake.stop();
  });

  beforeEach(() => {
    fake.calls.length = 0;
    fake.answers.length = 0;
  });

  it('requires a signed-in learner', async () => {
    await translate('Binance', null).expect(401);
    expect(fake.calls).toHaveLength(0);
  });

  it('translates a Latin query to Chinese with pinyin and public words from the dictionary', async () => {
    fake.answers.push(google('鸘鸙鸙鸘。'));

    const response = await translate('Binance e2e').expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    // 鸙 alone is a draft: no pinyin, no word for it.
    expect(response.body.data).toEqual({
      source: 'Binance e2e',
      target: '鸘鸙鸙鸘。',
      sourceLang: 'en',
      targetLang: 'zh-CN',
      pinyin: 'shuāng yù shuāng',
      words: [
        { id: wordIds[0], hanzi: '鸘鸙', pinyin: 'shuāng yù' },
        { id: wordIds[1], hanzi: '鸘', pinyin: 'shuāng' },
      ],
    });
    expect(fake.calls).toHaveLength(1);
    expect(Object.fromEntries(fake.calls[0].url.searchParams)).toEqual({
      client: 'gtx',
      sl: 'auto',
      tl: 'zh-CN',
      dt: 't',
      q: 'Binance e2e',
    });
  });

  it('sends Google only the query: no token, cookie or request id', async () => {
    fake.answers.push(google('你好'));
    await translate('hello e2e')
      .set('Cookie', 'session=abc')
      .set('X-Request-Id', 'req-e2e-translate')
      .expect(200);

    const { headers } = fake.calls[0];
    expect(headers.authorization).toBeUndefined();
    expect(headers.cookie).toBeUndefined();
    expect(headers['x-request-id']).toBeUndefined();
    expect(JSON.stringify(headers)).not.toContain(token);
    expect(JSON.stringify(headers)).not.toContain('@example.com');
  });

  it('translates a Han query to Vietnamese and lists the words of the query', async () => {
    fake.answers.push(google('chim e2e', 'zh-CN'));

    const response = await translate('鸘鸙').expect(200);

    expect(fake.calls[0].url.searchParams.get('tl')).toBe('vi');
    expect(response.body.data).toEqual({
      source: '鸘鸙',
      target: 'chim e2e',
      sourceLang: 'zh-CN',
      targetLang: 'vi',
      pinyin: null,
      words: [{ id: wordIds[0], hanzi: '鸘鸙', pinyin: 'shuāng yù' }],
    });
  });

  it('answers a repeated query from its cache', async () => {
    fake.answers.push(google('缓存'));
    const first = await translate('cache e2e').expect(200);
    const second = await translate(' cache e2e ').expect(200);
    expect(second.body.data).toEqual(first.body.data);
    expect(fake.calls).toHaveLength(1);
  });

  it('refuses a query search refuses with 400, without calling Google', async () => {
    const response = await translate('<script>').expect(400);
    expect(response.body.error.code).toBe('DICTIONARY_TRANSLATE_QUERY_INVALID');
    await translate('a'.repeat(65)).expect(400);
    expect(fake.calls).toHaveLength(0);
  });

  it.each<[string, string, FakeAnswer]>([
    ['an upstream 500', 'unavailable server', { status: 500, body: '{}' }],
    ['an upstream 429', 'unavailable busy', { status: 429, body: '{}' }],
    ['a body of the wrong shape', 'unavailable shape', { body: '{"x":[]}' }],
    ['a body that is not JSON', 'unavailable html', { body: '<html>' }],
    ['a timeout', 'unavailable timeout', 'hang'],
  ])(
    'answers 503 DICTIONARY_TRANSLATE_UNAVAILABLE on %s',
    async (_name, query, answer) => {
      fake.answers.push(answer);
      const response = await translate(query).expect(503);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('DICTIONARY_TRANSLATE_UNAVAILABLE');
      expect(fake.calls).toHaveLength(1);
    },
    15_000,
  );

  it(`allows ${DICTIONARY_TRANSLATE_LIMIT_PER_MINUTE} translations a minute per learner, then 429`, async () => {
    const busy = await register('busy');
    fake.answers.push(google('忙'));
    const statuses: number[] = [];
    for (let sent = 0; sent < DICTIONARY_TRANSLATE_LIMIT_PER_MINUTE; sent += 1)
      statuses.push((await translate('busy e2e', busy)).status);

    expect(statuses.filter((status) => status !== 200)).toEqual([]);
    await translate('busy e2e', busy).expect(429);
    // Another learner keeps their own bucket.
    await translate('busy e2e').expect(200);
  });
});
