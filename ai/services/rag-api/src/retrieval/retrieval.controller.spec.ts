import { HttpException, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';

import { loadConfig } from '../config/env';
import type { ProviderErrorCode } from '../provider/chat-provider';
import { FakeProvider } from '../provider/fake.provider';
import { RetrievalController } from './retrieval.controller';

const config = loadConfig({
  NODE_ENV: 'test',
  AI_RAG_SHARED_SECRET: 'test-internal-secret-0123456789abcdef',
  AI_PROVIDER: 'fake',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
});

async function failure(
  provider: FakeProvider,
  body: unknown,
): Promise<{ status: number; body: unknown; queries: number }> {
  // The database must not be reached in any case of this file.
  const query = jest.fn(() => Promise.reject(new Error('unexpected query')));
  const controller = new RetrievalController({ query }, provider, config);
  try {
    await controller.retrieve(body, new EventEmitter());
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    return {
      status: error.getStatus(),
      body: error.getResponse(),
      queries: query.mock.calls.length,
    };
  }
  throw new Error('expected the controller to throw');
}

describe('RetrievalController (M7.4b3)', () => {
  it.each<ProviderErrorCode>([
    'rate_limited',
    'quota_exhausted',
    'blocked',
    'timeout',
    'unavailable',
    'misconfigured',
  ])('answers 503 with the code of a %s provider error', async (code) => {
    expect(
      await failure(new FakeProvider({ error: code }), { query: '你好' }),
    ).toEqual({
      status: 503,
      body: { error: { code: `PROVIDER_${code.toUpperCase()}` } },
      queries: 0,
    });
  });

  describe('failures that are not the provider', () => {
    let logged: jest.SpyInstance;
    beforeEach(() => {
      logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });
    afterEach(() => jest.restoreAllMocks());

    it('does not report a caller that hung up as an error', async () => {
      const response = new EventEmitter();
      const controller = new RetrievalController(
        { query: jest.fn() },
        new FakeProvider(),
        config,
      );
      const pending = controller.retrieve({ query: '你好' }, response);
      response.emit('close');
      await expect(pending).rejects.toBeInstanceOf(HttpException);
      expect(logged).not.toHaveBeenCalled();
    });

    it('logs the class of an unexpected error next to its code, never its message', async () => {
      const query = jest.fn(() =>
        Promise.reject(new TypeError('test-message-that-must-not-be-logged')),
      );
      const controller = new RetrievalController(
        { query },
        new FakeProvider(),
        config,
      );
      await expect(
        controller.retrieve({ query: '你好' }, new EventEmitter()),
      ).rejects.toMatchObject({
        response: { error: { code: 'RETRIEVAL_UNAVAILABLE' } },
      });
      expect(logged.mock.calls).toEqual([
        ['Retrieval failed (unknown, TypeError)'],
      ]);
    });
  });

  it('refuses an invalid body before calling the provider', async () => {
    const provider = new FakeProvider();
    expect(await failure(provider, { query: '你好', sessionId: 's' })).toEqual({
      status: 400,
      body: { error: { code: 'REQUEST_VALIDATION_FAILED' } },
      queries: 0,
    });
    expect(provider.embedCalls).toBe(0);
  });
});
