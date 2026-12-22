/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';
import { FakeRagServer } from './utils/fake-rag-server';

const PATH = '/api/v1/admin/cms/videos/subtitles/draft-from-youtube';
const SECRET = 'e2e-only-rag-secret-'.padEnd(40, 'x');
const LINK = 'https://youtu.be/dQw4w9WgXcQ';
const ENV = [
  'VIDEO_SUBTITLE_DRAFT_ENABLED',
  'AI_RAG_URL',
  'AI_RAG_SHARED_SECRET',
] as const;

const line = (startMs: number, endMs: number, hanzi: string) => ({
  startMs,
  endMs,
  hanzi,
  pinyin: 'nǐ hǎo',
  meaningVi: 'xin chào',
});

/** M3.8d (Q561): the draft route against a fake rag-api; never a provider. */
describe('CMS video subtitle draft E2E', () => {
  const rag = new FakeRagServer();
  const saved = new Map<string, string | undefined>();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  let app: INestApplication;
  let prisma: PrismaService;

  const createApp = async (enabled: boolean) => {
    // Read when the module is built.
    process.env.VIDEO_SUBTITLE_DRAFT_ENABLED = String(enabled);
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const created = moduleFixture.createNestApplication();
    created.setGlobalPrefix('api/v1');
    created.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await created.init();
    return created;
  };

  /** A new account each time: the limit counts per user. */
  let accounts = 0;
  const signIn = async (role: 'admin' | 'user') => {
    accounts += 1;
    const email = `subtitle-draft-${accounts}-${suffix}@example.com`;
    const password = 'StrongPassword123!';
    const created = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, name: `Draft ${role}` })
      .expect(201);
    if (role === 'admin')
      await prisma.user.update({
        where: { id: created.body.data.user.id as number },
        data: { role: 'admin' },
      });
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);
    return login.body.data.accessToken as string;
  };
  const draft = (token: string, youtubeUrl = LINK, target = app) =>
    request(target.getHttpServer())
      .post(PATH)
      .set('Authorization', `Bearer ${token}`)
      .send({ youtubeUrl });

  beforeAll(async () => {
    assertDisposableTestDatabase();
    for (const key of ENV) saved.set(key, process.env[key]);
    await rag.start();
    process.env.AI_RAG_URL = rag.url;
    process.env.AI_RAG_SHARED_SECRET = SECRET;
    app = await createApp(true);
    prisma = app.get(PrismaService);
  });

  beforeEach(() => rag.reset());

  afterAll(async () => {
    await app?.close();
    await rag.stop();
    for (const [key, value] of saved)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });

  it('1. returns the lines and words of a draft and writes no video', async () => {
    const token = await signIn('admin');
    const before = await prisma.video.count();
    rag.enqueue({
      status: 200,
      json: { lines: [line(0, 1000, '你好'), line(1000, 2000, '谢谢')] },
    });
    const response = await draft(token).expect(201);
    expect(response.body.data).toMatchObject({
      lines: [
        { lineIndex: 1, ...line(0, 1000, '你好') },
        { lineIndex: 2, ...line(1000, 2000, '谢谢') },
      ],
      subtitleDurationMs: 2000,
      issues: [],
    });
    expect(response.body.data.words).not.toHaveLength(0);
    expect(rag.calls).toHaveLength(1);
    expect(rag.calls[0]).toMatchObject({
      method: 'POST',
      path: '/internal/v1/video-subtitles/draft',
      body: { youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    expect(rag.calls[0].headers['x-internal-secret']).toBe(SECRET);
    expect(await prisma.video.count()).toBe(before);
  });

  it('2. keeps rule-breaking lines and lists them in issues', async () => {
    const token = await signIn('admin');
    rag.enqueue({
      status: 200,
      json: {
        lines: [
          line(0, 5000, '你好'),
          line(4000, 6000, '谢谢'),
          line(6000, 7000, ''),
        ],
      },
    });
    const { data } = (await draft(token).expect(201)).body;
    expect(data.lines).toHaveLength(3);
    expect(data.issues).toEqual([
      { line: 2, code: 'LINE_OVERLAP' },
      { line: 3, code: 'LINE_TEXT_EMPTY' },
    ]);
  });

  it('3. is admin-only and refuses a bad link before any call', async () => {
    await request(app.getHttpServer())
      .post(PATH)
      .send({ youtubeUrl: LINK })
      .expect(401);
    await draft(await signIn('user')).expect(403);
    const token = await signIn('admin');
    const bad = await draft(token, 'https://vimeo.com/1').expect(422);
    expect(bad.body.error.code).toBe('VIDEO_URL_INVALID');
    await draft(token, '').expect(400);
    expect(rag.calls).toHaveLength(0);
  });

  it('4. maps the errors of rag-api', async () => {
    const token = await signIn('admin');
    for (const [ragStatus, code, status, expected] of [
      [503, 'PROVIDER_RATE_LIMITED', 503, 'AI_PROVIDER_BUSY'],
      [503, 'PROVIDER_MISCONFIGURED', 503, 'AI_DISABLED'],
      [503, 'PROVIDER_TIMEOUT', 504, 'VIDEO_SUBTITLE_DRAFT_TIMEOUT'],
      [422, 'PROVIDER_VIDEO_UNSUPPORTED', 422, 'VIDEO_UNSUPPORTED'],
    ] as const) {
      rag.enqueue({ status: ragStatus, json: { error: { code } } });
      const response = await draft(token).expect(status);
      expect(response.body.error.code).toBe(expected);
    }
    rag.enqueue({ status: 200, json: { lines: [] } });
    const empty = await draft(token).expect(422);
    expect(empty.body.error).toMatchObject({
      code: 'VIDEO_SUBTITLES_INVALID',
      details: { errors: [{ line: null, code: 'NO_LINES' }] },
    });
  });

  it('5. answers 503 while the flag is off', async () => {
    const token = await signIn('admin');
    const off = await createApp(false);
    try {
      const response = await draft(token, LINK, off).expect(503);
      expect(response.body.error.code).toBe('VIDEO_SUBTITLE_DRAFT_DISABLED');
      expect(rag.calls).toHaveLength(0);
    } finally {
      await off.close();
    }
  });

  it('6. stops an admin at the 11th draft of the hour, not another admin', async () => {
    const token = await signIn('admin');
    const other = await signIn('admin');
    const lines = [line(0, 1000, '你好')];
    for (let call = 0; call < 10; call += 1) {
      rag.enqueue({ status: 200, json: { lines } });
      await draft(token).expect(201);
    }
    const refused = await draft(token).expect(429);
    expect(refused.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(rag.calls).toHaveLength(10);
    rag.enqueue({ status: 200, json: { lines } });
    await draft(other).expect(201);
  });
});
