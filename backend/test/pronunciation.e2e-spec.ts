/// <reference types="jest" />

import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { AlignerSource } from '../src/modules/pronunciation/aligner-source';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const RATE = 16_000;

/** A 16 kHz mono WAV of `tones`: 0.3 s each, 0.1 s apart. */
function wav(...tones: ((t: number) => number)[]): Buffer {
  const body = Buffer.alloc(6400 * tones.length * 2);
  tones.forEach((hz, k) => {
    let phase = 0;
    for (let i = 0; i < 0.3 * RATE; i += 1) {
      phase += (2 * Math.PI * hz(i / RATE)) / RATE;
      const v = 0.2 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase));
      body.writeInt16LE(Math.round(v * 32767), (6400 * k + i) * 2);
    }
  });
  return Buffer.concat([Buffer.from('RIFF....WAVE'.padEnd(44, '.')), body]);
}
const high = () => 260;
const low = (t: number) => 180 - 32 * Math.min(1, t / 0.18);

/**
 * M7.2 (Q386, Q500, Q505). The alignment model is replaced by known times, and
 * ffmpeg by a script on PATH that drops the WAV header: CI has neither.
 */
describe('Pronunciation assessment E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let bin: string;
  let word: { id: number };
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const path = process.env.PATH;
  const align = jest.fn((_samples: Float32Array, chars: string[]) =>
    Promise.resolve(
      chars.map((char, k) => ({
        char,
        start: 0.4 * k,
        end: 0.4 * k + 0.3,
        rimeStart: 0.4 * k,
      })),
    ),
  );
  const model = { get: jest.fn(() => Promise.resolve({ align })) };
  const http = () => request(app.getHttpServer());
  const ffmpeg = (body: string) => {
    writeFileSync(join(bin, 'ffmpeg'), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, 'ffmpeg'), 0o755);
  };

  const signUp = async (label: string, consent = true): Promise<string> => {
    const email = `pronunciation-${label}-${suffix}@example.com`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password })
      .expect(201);
    const token = res.body.data.accessToken as string;
    if (consent) await setConsent(token, true);
    return token;
  };
  const setConsent = (token: string, granted: boolean) =>
    http()
      .put('/api/v1/users/me/consents/optional/pronunciation')
      .set('Authorization', `Bearer ${token}`)
      .send({ granted })
      .expect(200);
  const send = (token: string, wordId = word.id, audio = wav(high, low)) =>
    http()
      .post('/api/v1/pronunciation/assessments')
      .set('Authorization', `Bearer ${token}`)
      .field('wordId', String(wordId))
      .attach('audio', audio, 'clip.wav');
  const makeWord = (
    hanzi: string,
    pinyinTone: string | null,
    extra: { status?: 'draft'; deletedAt?: Date } = {},
  ) =>
    prisma.word.create({
      data: {
        hanzi,
        // As the dictionary stores words: no tones in `pinyin`.
        pinyin: 'shu dian',
        pinyinTone,
        pinyinNormalized: `e2e ${suffix} ${hanzi}`,
        status: 'published',
        ...extra,
      },
      select: { id: true },
    });

  beforeAll(async () => {
    assertDisposableTestDatabase();
    bin = mkdtempSync(join(tmpdir(), 'hsk-ffmpeg-'));
    process.env.PATH = `${bin}${delimiter}${path}`;
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AlignerSource)
      .useValue(model)
      .compile();
    app = fixture.createNestApplication();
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
    word = await makeWord('中文', 'zhong1 wen2');
  });
  beforeEach(() => {
    jest.clearAllMocks();
    ffmpeg('exec tail -c +45');
  });
  afterAll(async () => {
    process.env.PATH = path;
    await prisma?.word.deleteMany({
      where: { pinyinNormalized: { startsWith: `e2e ${suffix}` } },
    });
    await app?.close();
    if (bin) rmSync(bin, { recursive: true, force: true });
  });

  it('answers with each tone, stores nothing, and logs no word', async () => {
    const logs = (['log', 'warn', 'error', 'debug'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level),
    );
    const res = await send(await signUp('ok')).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const rest = { initialFinal: 'not_scored' };
    expect(res.body.data).toEqual({
      wordId: word.id,
      experimental: true,
      syllables: [
        { hanzi: '中', pinyin: 'zhōng', expectedTone: 1, acceptedTones: [1], heardTone: 1, verdict: 'correct', ...rest }, // prettier-ignore
        { hanzi: '文', pinyin: 'wén', expectedTone: 2, acceptedTones: [2], heardTone: 3, verdict: 'close', ...rest }, // prettier-ignore
      ],
    });
    const lines = logs.flatMap((log) => log.mock.calls.map(String));
    logs.forEach((log) => log.mockRestore());
    expect(lines.filter((line) => /中|文|zhong|wen|@/u.test(line))).toEqual([]);
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^scored seconds=0\.8 ms=\d+ verdicts=correct,close$/u,
      ),
    );
    // Only this learner: other specs leave attempts in the shared database.
    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email: `pronunciation-ok-${suffix}@example.com` },
    });
    expect(await prisma.pronunciationAttempt.count({ where: { userId } })).toBe(
      0,
    );
  });

  it('gives the tone after sandhi, every accepted tone, and a 儿 with its syllable', async () => {
    const { id } = await makeWord('一点儿', 'yi1 dian3 r5');
    const res = await send(await signUp('sandhi'), id).expect(200);
    expect(res.body.data.syllables).toMatchObject([
      { hanzi: '一', pinyin: 'yī', expectedTone: 4, acceptedTones: [1, 4] },
      { hanzi: '点儿', pinyin: 'diǎn', expectedTone: 3, acceptedTones: [3] },
    ]);
  });

  it('needs a signed-in learner who agreed, and stops when the consent is withdrawn', async () => {
    await http().post('/api/v1/pronunciation/assessments').expect(401);
    const token = await signUp('consent', false);
    const refused = async () => {
      // Larger than the socket buffers: the answer must not wait for the recording.
      const res = await send(token, word.id, Buffer.alloc(500_000)).expect(403);
      expect(res.body.error.code).toBe('PRONUNCIATION_CONSENT_REQUIRED');
    };
    await refused();
    await setConsent(token, true);
    await send(token).expect(200);
    await setConsent(token, false);
    await refused();
    expect(align).toHaveBeenCalledTimes(1);
  });

  it('scores only published words of one or two syllables', async () => {
    const token = await signUp('words');
    const draft = await makeWord('草稿', 'cao3 gao3', { status: 'draft' });
    const gone = await makeWord('删除', 'shan1 chu2', {
      deletedAt: new Date(),
    });
    const long = await makeWord('图书馆', 'tu2 shu1 guan3');
    const odd = await makeWord('书店', null);
    for (const [id, status, code] of [
      [draft.id, 404, 'WORD_NOT_FOUND'],
      [gone.id, 404, 'WORD_NOT_FOUND'],
      [2_147_483_647, 404, 'WORD_NOT_FOUND'],
      [long.id, 422, 'PRONUNCIATION_TOO_LONG'],
      [odd.id, 422, 'PRONUNCIATION_WORD_UNSUPPORTED'],
    ] as const) {
      const res = await send(token, id).expect(status);
      expect(res.body.error.code).toBe(code);
    }
    expect(align).not.toHaveBeenCalled();
  });

  it('refuses a recording that is too large, too long, unknown, missing or stuck', async () => {
    const token = await signUp('audio');
    const refuse = async (audio: Buffer, status: number, code: string) => {
      const res = await send(token, word.id, audio).expect(status);
      expect(res.body.error.code).toBe(code);
    };
    await refuse(Buffer.alloc(512 * 1024 + 1), 413, 'UPLOAD_TOO_LARGE');
    await refuse(
      Buffer.from('#EXTM3U\nhttp://10.0.0.1/a.ts\n'),
      415,
      'PRONUNCIATION_AUDIO_UNSUPPORTED',
    );
    await refuse(
      wav(...Array.from({ length: 13 }, () => high)),
      422,
      'PRONUNCIATION_AUDIO_TOO_LONG',
    );
    ffmpeg('exit 1');
    await refuse(wav(high), 422, 'PRONUNCIATION_AUDIO_UNREADABLE');
    ffmpeg('exec sleep 30');
    await refuse(wav(high), 503, 'PRONUNCIATION_TIMEOUT');
    for (const wordId of ['', 'x', '-1'])
      await http()
        .post('/api/v1/pronunciation/assessments')
        .set('Authorization', `Bearer ${token}`)
        .field('wordId', wordId)
        .attach('audio', wav(high), 'clip.wav')
        .expect(400);
    await http()
      .post('/api/v1/pronunciation/assessments')
      .set('Authorization', `Bearer ${token}`)
      .field('wordId', String(word.id))
      .expect(400);
    expect(align).not.toHaveBeenCalled();
  });

  it('scores two recordings at once and turns a third away', async () => {
    const token = await signUp('busy');
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const plain = align.getMockImplementation();
    align.mockImplementation(async (samples, chars) => {
      await gate;
      return plain ? plain(samples, chars) : [];
    });
    const running = [send(token), send(token)].map((r) => r.then((x) => x));
    while (align.mock.calls.length < 2) await new Promise(setImmediate);
    const third = await send(token).expect(503);
    expect(third.body.error.code).toBe('PRONUNCIATION_BUSY');
    release();
    for (const res of await Promise.all(running)) expect(res.status).toBe(200);
    if (plain) align.mockImplementation(plain);
    await send(token).expect(200);
  });

  it('is unavailable without the model, while the app stays healthy', async () => {
    const token = await signUp('model');
    model.get.mockRejectedValueOnce(new Error('missing'));
    const res = await send(token).expect(503);
    expect(res.body.error.code).toBe('PRONUNCIATION_UNAVAILABLE');
    await http().get('/api/v1/health').expect(200);
    await send(token).expect(200);
  });

  it('limits each learner to 20 recordings a minute', async () => {
    const [token, other] = [await signUp('limit'), await signUp('other')];
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      for (let i = 0; i < 20; i += 1) await send(token).expect(200);
      const res = await send(token).expect(429);
      expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
      await send(other).expect(200);
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
  });
});
