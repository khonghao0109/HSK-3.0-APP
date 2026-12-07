import { Logger } from '@nestjs/common';

import { FakeRagServer, ragResult } from '../../../test/utils/fake-rag-server';
import type { AiChatConfig } from './ai-chat-config';
import { AiRagClient, type RagEvent } from './ai-rag.client';
import type { RagRequest } from './ai-rag-payload';

const SECRET = 'test-rag-shared-secret-0123456789abcdef';
const payload: RagRequest = {
  turnId: '5f0c1f0e-3a55-4a59-9f3b-0d5a2f8f5a11',
  mode: 'assistant',
  level: 'HSK1',
  message: '把 là gì?',
  history: [],
};

describe('AiRagClient (chat-spec §6.2)', () => {
  const fake = new FakeRagServer();
  const config = (overrides: Partial<AiChatConfig> = {}): AiChatConfig => ({
    enabled: true,
    dailyTurns: 10,
    userPerMinute: 3,
    ragUrl: fake.url,
    ragSecret: SECRET,
    ragTimeoutMs: 2_000,
    ...overrides,
  });
  const collect = async (
    client: AiRagClient,
    signal = new AbortController().signal,
  ) => {
    const events: RagEvent[] = [];
    for await (const event of client.chat(payload, signal)) events.push(event);
    return events;
  };
  const error = (code: string) => [{ type: 'error', code, attempts: 1 }];

  beforeAll(() => fake.start());
  afterAll(() => fake.stop());
  beforeEach(() => {
    fake.calls.length = 0;
    fake.onCall = undefined;
  });

  it('posts the payload with the shared secret and yields the events in order', async () => {
    const result = ragResult({ sourceKeys: ['word:12'], attempts: 2 });
    // Events cut in the middle of a line and two events in one chunk.
    fake.enqueue(
      { raw: 'data: {"type":"delta",' },
      { wait: 20 },
      { raw: '"text":"把 "}\n\ndata: {"type":"delta","text":"bǎ"}\n\n' },
      {
        raw: `: keep-alive\n\nevent: result\ndata: ${JSON.stringify(result)}\n\n`,
      },
    );

    expect(await collect(new AiRagClient(config()))).toEqual([
      { type: 'delta', text: '把 ' },
      { type: 'delta', text: 'bǎ' },
      result,
    ]);
    expect(fake.calls).toHaveLength(1);
    const [call] = fake.calls;
    expect([call.method, call.path]).toEqual(['POST', '/internal/v1/chat']);
    expect(call.headers['x-internal-secret']).toBe(SECRET);
    expect(call.headers.authorization).toBeUndefined();
    expect(call.body).toEqual(payload);
  });

  it('is unavailable, without any call, when the URL or the secret is missing', async () => {
    for (const overrides of [{ ragUrl: undefined }, { ragSecret: undefined }])
      expect(await collect(new AiRagClient(config(overrides)))).toEqual(
        error('unavailable'),
      );
    expect(fake.calls).toHaveLength(0);
  });

  it('maps a refused secret and every other failure of the call to unavailable', async () => {
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      for (const status of [401, 403]) {
        fake.enqueue({ status });
        expect(await collect(new AiRagClient(config()))).toEqual(
          error('unavailable'),
        );
      }
      // Only the operator learns why: a code of its own, never the secret.
      expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
        'rag-api refused the shared secret (code=rag_secret_refused status=401)',
        'rag-api refused the shared secret (code=rag_secret_refused status=403)',
      ]);
    } finally {
      logged.mockRestore();
    }
    fake.enqueue({ status: 500 });
    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
    // Nothing listens on port 9 of the loopback.
    expect(
      await collect(new AiRagClient(config({ ragUrl: 'http://127.0.0.1:9' }))),
    ).toEqual(error('unavailable'));
  });

  it('logs the class of an unexpected failure, never its message or the URL', async () => {
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      fake.enqueue({ type: 'delta', text: 'dở' }, { wait: 40 }, 'drop');
      await collect(new AiRagClient(config()));
      await collect(new AiRagClient(config({ ragUrl: 'http://127.0.0.1:9' })));
      // The learner going away is not a failure.
      const gone = new AbortController();
      gone.abort();
      expect(await collect(new AiRagClient(config()), gone.signal)).toEqual([]);

      const lines = logged.mock.calls.map(([line]) => String(line));
      expect(lines).toHaveLength(2);
      for (const line of lines)
        expect(line).toMatch(
          /^rag-api call failed \(code=rag_call_failed error=[A-Za-z]+\)$/u,
        );
    } finally {
      logged.mockRestore();
    }
  });

  it('never follows a redirect: the secret and the payload are sent once', async () => {
    fake.enqueue({ status: 307, location: '/internal/v1/chat' });

    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
    expect(fake.calls).toHaveLength(1);
  });

  it('gives up when rag-api sends more than 32 kB without a line end or as answer text', async () => {
    fake.enqueue({ raw: `data: ${'x'.repeat(33_000)}` }, 'hang');
    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.calls[0].closedByClient).toBe(true);

    const piece = { type: 'delta', text: 'y'.repeat(10_000) };
    fake.enqueue(piece, piece, piece, piece, ragResult());
    expect(await collect(new AiRagClient(config()))).toEqual([
      piece,
      piece,
      piece,
      ...error('unavailable'),
    ]);
    // 32 768 characters exactly are still an answer.
    const exact = { type: 'delta', text: 'z'.repeat(32_768) };
    fake.enqueue(exact, ragResult());
    expect(await collect(new AiRagClient(config()))).toEqual([
      exact,
      ragResult(),
    ]);
  });

  it('reports unavailable when the stream ends early or is not the contract', async () => {
    fake.enqueue({ type: 'delta', text: 'dở' });
    expect(await collect(new AiRagClient(config()))).toEqual([
      { type: 'delta', text: 'dở' },
      ...error('unavailable'),
    ]);
    fake.enqueue({ type: 'delta', text: 'dở' }, { wait: 40 }, 'drop');
    expect(await collect(new AiRagClient(config()))).toEqual([
      { type: 'delta', text: 'dở' },
      ...error('unavailable'),
    ]);
    fake.enqueue({ raw: 'data: {not json\n\n' });
    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
    fake.enqueue({ type: 'result', sourceKeys: 'word:1' });
    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
    fake.enqueue({ type: 'error', code: 'made_up', attempts: 1 });
    expect(await collect(new AiRagClient(config()))).toEqual(
      error('unavailable'),
    );
  });

  it('passes a provider error through and stops reading', async () => {
    const limited = {
      type: 'error',
      code: 'rate_limited',
      attempts: 2,
      retryAfterMs: 1500,
    };
    fake.enqueue(limited, { type: 'delta', text: 'never' });
    expect(await collect(new AiRagClient(config()))).toEqual([limited]);
  });

  it('gives up after the overall timeout and closes the upstream call', async () => {
    fake.enqueue({ type: 'delta', text: 'chậm' }, 'hang');
    const events = await collect(
      new AiRagClient(config({ ragTimeoutMs: 150 })),
    );
    expect(events).toEqual([
      { type: 'delta', text: 'chậm' },
      { type: 'error', code: 'timeout', attempts: 1 },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.calls[0].closedByClient).toBe(true);
  });

  it('ends without an event when the caller aborts, and closes the upstream call', async () => {
    const abort = new AbortController();
    fake.enqueue({ type: 'delta', text: 'một' }, 'hang');
    const events: RagEvent[] = [];
    for await (const event of new AiRagClient(config()).chat(
      payload,
      abort.signal,
    )) {
      events.push(event);
      abort.abort();
    }
    expect(events).toEqual([{ type: 'delta', text: 'một' }]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.calls[0].closedByClient).toBe(true);
  });
});
