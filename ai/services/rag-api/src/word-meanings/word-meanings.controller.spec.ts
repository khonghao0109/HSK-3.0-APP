import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../app';
import { loadConfig } from '../config/env';
import { CHAT_PROVIDER, ProviderError } from '../provider/chat-provider';
import { FakeProvider } from '../provider/fake.provider';

const SECRET = 'test-internal-secret-0123456789abcdef';
const PATH = '/internal/v1/word-meanings/draft';
const config = loadConfig({
  NODE_ENV: 'test',
  AI_RAG_SHARED_SECRET: SECRET,
  AI_PROVIDER: 'fake',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
});
const word = (hanzi: string) => ({
  hanzi,
  pinyin: 'nǐ hǎo',
  meaningEn: 'hello',
  level: 'HSK1',
});

describe('POST /internal/v1/word-meanings/draft (M1.2c)', () => {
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
    provider.meaningRequests.length = 0;
  });

  const post = (body: unknown, secret: string | null = SECRET) =>
    fetch(`${base}${PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(secret === null ? {} : { 'x-internal-secret': secret }),
      },
      body: JSON.stringify(body),
    });

  it('returns the meanings with the counts and tokens, and logs no word', async () => {
    const response = await post({ words: [word('你好'), word('您好')] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [
        {
          index: 0,
          hanzi: '你好',
          partOfSpeech: 'danh từ',
          meaningVi: 'nghĩa của 你好',
        },
        {
          index: 1,
          hanzi: '您好',
          partOfSpeech: 'danh từ',
          meaningVi: 'nghĩa của 您好',
        },
      ],
      dropped: 0,
      missing: 0,
      usage: { attempts: 1, inputTokens: 0, outputTokens: 0 },
    });
    expect(provider.meaningRequests).toEqual([[word('你好'), word('您好')]]);
    expect(logged).toMatch(
      /Meaning draft outcome=result attempts=1 words=2 items=2 dropped=0 missing=0 inputTokens=0 outputTokens=0 ms=\d+/,
    );
    for (const text of ['你好', 'hello', 'nghĩa'])
      expect(logged).not.toContain(text);
  });

  it('refuses a call without the shared secret before the provider', async () => {
    expect((await post({ words: [word('你好')] }, null)).status).toBe(401);
    expect(provider.meaningRequests).toEqual([]);
  });

  it.each([
    [{}],
    [{ words: [] }],
    [{ words: Array.from({ length: 51 }, () => word('你')) }],
    [{ words: [{ ...word('你'), extra: 1 }] }],
    [{ words: [{ ...word(''), hanzi: '' }] }],
    [{ words: [{ ...word('你'), meaningEn: 'x'.repeat(1001) }] }],
    [{ words: [word('你')], extra: true }],
  ])('refuses the body %#', async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'REQUEST_VALIDATION_FAILED' },
    });
    expect(provider.meaningRequests).toEqual([]);
  });

  it('answers a provider error with its code and wait', async () => {
    const draft = jest
      .spyOn(provider, 'draftWordMeanings')
      .mockRejectedValue(
        new ProviderError('rate_limited', 2, 45_000, '429:rate_limit_exceeded'),
      );
    const response = await post({ words: [word('你好')] });
    draft.mockRestore();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: { code: 'PROVIDER_RATE_LIMITED', retryAfterMs: 45_000 },
    });
    expect(logged).toContain(
      'outcome=rate_limited attempts=2 words=1 upstream=429:rate_limit_exceeded',
    );
  });

  it('logs the fallback of Q571 by position, never a key', async () => {
    const draft = jest
      .spyOn(provider, 'draftWordMeanings')
      .mockRejectedValueOnce(
        new ProviderError('rate_limited', 3, undefined, '429:', 'key3'),
      )
      .mockResolvedValueOnce({
        items: [],
        dropped: 0,
        missing: 1,
        attempts: 2,
        inputTokens: 0,
        outputTokens: 0,
        fallback: 'key2+model',
      });
    await post({ words: [word('你好')] });
    await post({ words: [word('你好')] });
    draft.mockRestore();
    expect(logged).toMatch(
      /outcome=rate_limited attempts=3 words=1 upstream=429: ms=\d+ fallback=key3\b/,
    );
    expect(logged).toMatch(
      /missing=1 inputTokens=0 outputTokens=0 ms=\d+ fallback=key2\+model\b/,
    );
  });
});
