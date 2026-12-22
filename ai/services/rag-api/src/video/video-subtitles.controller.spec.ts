import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../app';
import { loadConfig } from '../config/env';
import {
  CHAT_PROVIDER,
  ProviderError,
  type ProviderErrorCode,
} from '../provider/chat-provider';
import { FakeProvider } from '../provider/fake.provider';

const SECRET = 'test-internal-secret-0123456789abcdef';
const PATH = '/internal/v1/video-subtitles/draft';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const config = loadConfig({
  NODE_ENV: 'test',
  AI_RAG_SHARED_SECRET: SECRET,
  AI_PROVIDER: 'fake',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
});

describe('POST /internal/v1/video-subtitles/draft (M3.8d)', () => {
  let app: INestApplication;
  let provider: FakeProvider;
  let base: string;
  let logged = '';

  beforeAll(async () => {
    const write = (chunk: unknown) => {
      logged += String(chunk);
      return true;
    };
    jest.spyOn(process.stdout, 'write').mockImplementation(write);
    jest.spyOn(process.stderr, 'write').mockImplementation(write);
    app = await createApp(config);
    await app.listen(0, '127.0.0.1');
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
    provider = app.get<FakeProvider>(CHAT_PROVIDER);
  });
  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
  });
  beforeEach(() => {
    logged = '';
    provider.script = {};
    provider.draftUrls.length = 0;
  });

  const post = (
    body: unknown,
    secret: string | null = SECRET,
    signal?: AbortSignal,
  ) =>
    fetch(`${base}${PATH}`, {
      signal,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(secret === null ? {} : { 'x-internal-secret': secret }),
      },
      body: JSON.stringify(body),
    });

  it('logs what the provider answered beside the code', async () => {
    const draft = jest
      .spyOn(provider, 'draftVideoSubtitles')
      .mockRejectedValue(
        new ProviderError(
          'video_unsupported',
          1,
          undefined,
          '400:invalid_request',
        ),
      );
    const response = await post({ youtubeUrl: VIDEO });
    draft.mockRestore();
    expect(await response.json()).toEqual({
      error: { code: 'PROVIDER_VIDEO_UNSUPPORTED' },
    });
    expect(logged).toContain(
      'outcome=video_unsupported attempts=1 lines=0 upstream=400:invalid_request',
    );
  });

  it('logs the fallback of Q571 by position, never a key', async () => {
    const draft = jest
      .spyOn(provider, 'draftVideoSubtitles')
      .mockRejectedValueOnce(
        new ProviderError('unavailable', 2, undefined, '503:', 'model'),
      )
      .mockResolvedValueOnce({
        lines: [],
        durationSeconds: 60,
        droppedLines: 0,
        attempts: 2,
        inputTokens: 0,
        outputTokens: 0,
        fallback: 'key2',
      });
    await post({ youtubeUrl: VIDEO });
    await post({ youtubeUrl: VIDEO });
    draft.mockRestore();
    expect(logged).toMatch(
      /outcome=unavailable attempts=2 lines=0 upstream=503: ms=\d+ fallback=model\b/,
    );
    expect(logged).toMatch(
      /outcome=result attempts=2 lines=0 dropped=0 ms=\d+ fallback=key2\b/,
    );
  });

  it('aborts the provider call when the caller disconnects', async () => {
    let started: () => void = () => undefined;
    let aborted: () => void = () => undefined;
    const running = new Promise<void>((resolve) => (started = resolve));
    const stopped = new Promise<void>((resolve) => (aborted = resolve));
    const draft = jest
      .spyOn(provider, 'draftVideoSubtitles')
      .mockImplementation(
        (_url, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted();
              reject(signal.reason as Error);
            });
            started();
          }),
      );
    const caller = new AbortController();
    const left = post({ youtubeUrl: VIDEO }, SECRET, caller.signal).catch(
      () => 'left',
    );
    await running;
    caller.abort();
    expect(await left).toBe('left');
    await stopped;
    await new Promise((resolve) => setTimeout(resolve, 50));
    draft.mockRestore();
    expect(logged).toContain('outcome=aborted');
    expect(logged).not.toContain('failed');
  });

  it('returns the draft lines and logs one line without their text', async () => {
    const line = {
      startMs: 1000,
      endMs: 2500,
      hanzi: '标记文字',
      pinyin: 'marker-pinyin',
      meaningVi: 'marker-meaning',
    };
    provider.script = { draft: [line] };
    const response = await post({ youtubeUrl: VIDEO });
    expect(response.status).toBe(200);
    // The figures of the draft are for the log, not for the backend.
    expect(await response.json()).toEqual({ lines: [line] });
    expect(logged).toContain('lines=1 dropped=0 ');
    expect(provider.draftUrls).toEqual([VIDEO]);
    expect(logged.trimEnd().split('\n')).toHaveLength(1);
    expect(logged).toMatch(
      /outcome=result attempts=1 lines=1 dropped=0 ms=\d+ fallback=none\b/,
    );
    for (const text of ['标记文字', 'marker-', 'dQw4w9WgXcQ'])
      expect(logged).not.toContain(text);
  });

  it('refuses a call without the shared secret before the provider', async () => {
    for (const secret of [null, `${SECRET}x`])
      expect((await post({ youtubeUrl: VIDEO }, secret)).status).toBe(401);
    expect(provider.draftUrls).toEqual([]);
  });

  it.each([
    [{}],
    [{ youtubeUrl: 7 }],
    [{ youtubeUrl: '' }],
    [{ youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' }],
    [{ youtubeUrl: 'http://www.youtube.com/watch?v=dQw4w9WgXcQ' }],
    [{ youtubeUrl: 'https://evil.example/watch?v=dQw4w9WgXcQ' }],
    [{ youtubeUrl: `${VIDEO}&list=PL1` }],
    [{ youtubeUrl: `${VIDEO}\n` }],
    [{ youtubeUrl: VIDEO, extra: true }],
  ])('refuses the body %j', async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'REQUEST_VALIDATION_FAILED' },
    });
    expect(provider.draftUrls).toEqual([]);
  });

  it.each<[ProviderErrorCode, number, string]>([
    ['video_unsupported', 422, 'PROVIDER_VIDEO_UNSUPPORTED'],
    ['rate_limited', 503, 'PROVIDER_RATE_LIMITED'],
    ['quota_exhausted', 503, 'PROVIDER_QUOTA_EXHAUSTED'],
    ['timeout', 503, 'PROVIDER_TIMEOUT'],
    ['unavailable', 503, 'PROVIDER_UNAVAILABLE'],
    ['misconfigured', 503, 'PROVIDER_MISCONFIGURED'],
  ])('answers %s with %i %s', async (code, status, answer) => {
    provider.script = { error: code };
    const response = await post({ youtubeUrl: VIDEO });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code: answer } });
    expect(logged).toContain(`outcome=${code} attempts=1`);
  });
});
