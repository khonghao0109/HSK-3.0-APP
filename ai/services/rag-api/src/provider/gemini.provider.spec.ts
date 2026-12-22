import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inspect } from 'node:util';

import {
  type ChatChunk,
  type ChatInput,
  ProviderError,
  type ProviderErrorCode,
} from './chat-provider';
import { GeminiProvider, type GeminiProviderOptions } from './gemini.provider';

/**
 * Contract tests against a fake HTTP layer; nothing here reaches Google.
 * Shapes follow the official docs read on 2026-12-07 (see ai/README.md).
 */
const KEY = 'test-gemini-key-not-real-0123456789';
const input: ChatInput = {
  system: 'Bạn là trợ lý học tiếng Trung.',
  turns: [
    { role: 'user', text: '你好' },
    { role: 'model', text: 'Xin chào' },
    { role: 'user', text: '喜欢 nghĩa là gì?' },
  ],
  maxOutputTokens: 600,
};

type Call = { url: string; init: RequestInit };
type Reply = (call: Call) => Response | Promise<Response>;

const event = (data: object) => `data: ${JSON.stringify(data)}\n\n`;
const created = event({
  event_type: 'interaction.created',
  interaction: { id: 'v1_x', status: 'in_progress' },
});
const delta = (text: string, index = 1) =>
  event({ event_type: 'step.delta', index, delta: { type: 'text', text } });
const completed = (usage: object = {}) =>
  event({
    event_type: 'interaction.completed',
    interaction: {
      status: 'completed',
      usage: {
        total_input_tokens: 11,
        total_output_tokens: 90,
        total_thought_tokens: 5,
        ...usage,
      },
    },
  }) + 'event: done\ndata: [DONE]\n\n';
const answer = [
  created,
  event({ event_type: 'step.start', index: 1, step: { type: 'model_output' } }),
  delta('Thích'),
  delta(' (xǐhuan)'),
  event({ event_type: 'step.stop', index: 1 }),
  completed(),
].join('');

const stream = (text: string, status = 200) =>
  new Response(text, {
    status,
    headers: { 'content-type': 'text/event-stream' },
  });
const apiError = (
  status: number,
  code: string | number,
  extra: object = {},
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify({ error: { code, message: 'm', ...extra } }), {
    status,
    headers,
  });

function setup(replies: Reply[], options: Partial<GeminiProviderOptions> = {}) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const provider = new GeminiProvider({
    apiKey: KEY,
    chatModel: 'gemini-3.5-flash-lite',
    embeddingModel: 'gemini-embedding-2',
    embeddingDimensions: 768,
    fetch: (url, init = {}) => {
      const call = { url: String(url), init };
      calls.push(call);
      const reply = replies[calls.length - 1];
      if (!reply) throw new Error('unexpected provider call');
      return Promise.resolve(reply(call));
    },
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    ...options,
  });
  return { provider, calls, sleeps };
}

async function run(
  provider: GeminiProvider,
  signal = new AbortController().signal,
) {
  const chunks: ChatChunk[] = [];
  let error: unknown;
  try {
    for await (const chunk of provider.chat(input, signal)) chunks.push(chunk);
  } catch (caught) {
    error = caught;
  }
  const text = chunks
    .flatMap((chunk) => (chunk.type === 'delta' ? [chunk.text] : []))
    .join('');
  return { chunks, text, error };
}

const body = (call: Call) =>
  JSON.parse(call.init.body as string) as Record<string, unknown>;
const header = (call: Call, name: string) =>
  new Headers(call.init.headers).get(name);

/** A fetch that never answers until its signal aborts, like a hung server. */
const hang: Reply = ({ init }) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () =>
      reject(init.signal?.reason as Error),
    );
  });

describe('GeminiProvider.chat', () => {
  it('posts a stateless, non-stored, streamed interaction with explicit safety settings', async () => {
    const { provider, calls } = setup([() => stream(answer)]);
    const { text, chunks, error } = await run(provider);

    expect(error).toBeUndefined();
    expect(text).toBe('Thích (xǐhuan)');
    expect(chunks.at(-1)).toEqual({
      type: 'usage',
      inputTokens: 11,
      // Thought tokens are billed as output.
      outputTokens: 95,
      attempts: 1,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
    );
    expect(calls[0].init.method).toBe('POST');
    expect(header(calls[0], 'x-goog-api-key')).toBe(KEY);
    const sent = body(calls[0]);
    expect(sent).toMatchObject({
      model: 'gemini-3.5-flash-lite',
      system_instruction: input.system,
      store: false,
      stream: true,
      generation_config: { max_output_tokens: 600 },
    });
    expect(sent).not.toHaveProperty('previous_interaction_id');
    expect(sent.safety_settings).toEqual(
      [
        'harassment',
        'hate_speech',
        'sexually_explicit',
        'dangerous_content',
        'jailbreak',
      ].map((type) => ({ type, threshold: 'block_medium_and_above' })),
    );
  });

  // https://ai.google.dev/gemini-api/docs/thinking (read 2026-12-08):
  // `generation_config.thinking_level`; max_output_tokens includes thoughts.
  it('sends the configured thinking level in generation_config', async () => {
    const { provider, calls } = setup([() => stream(answer)], {
      thinkingLevel: 'low',
    });
    await run(provider);
    expect(body(calls[0]).generation_config).toEqual({
      max_output_tokens: 600,
      thinking_level: 'low',
    });
  });

  it('leaves the thinking level to the model default when none is configured', async () => {
    const { provider, calls } = setup([() => stream(answer)]);
    await run(provider);
    expect(body(calls[0]).generation_config).toEqual({
      max_output_tokens: 600,
    });
  });

  it('sends earlier turns as text inside one user_input, never as model steps', async () => {
    const { provider, calls } = setup([() => stream(answer)]);
    await run(provider);
    const steps = body(calls[0]).input as Array<{
      type: string;
      content: string;
    }>;
    expect(steps.map((step) => step.type)).toEqual(['user_input']);
    for (const turn of input.turns)
      expect(steps[0].content).toContain(turn.text);
    expect(steps[0].content.endsWith('喜欢 nghĩa là gì?')).toBe(true);
  });

  it('emits text carried by step.start and ignores thought steps', async () => {
    const { provider } = setup([
      () =>
        stream(
          [
            created,
            event({
              event_type: 'step.start',
              index: 0,
              step: {
                type: 'thought',
                signature: '',
                summary: [{ type: 'text', text: 'HIDDEN-REASONING' }],
              },
            }),
            event({
              event_type: 'step.delta',
              index: 0,
              delta: {
                type: 'thought_summary',
                content: { type: 'text', text: 'HIDDEN-REASONING' },
              },
            }),
            event({
              event_type: 'step.delta',
              index: 0,
              delta: { type: 'thought_signature', signature: 'sig' },
            }),
            // Not a documented shape; the step index alone must keep it out.
            event({
              event_type: 'step.delta',
              index: 0,
              delta: { type: 'text', text: 'HIDDEN-REASONING' },
            }),
            event({
              event_type: 'step.start',
              index: 1,
              step: {
                type: 'model_output',
                content: [{ type: 'text', text: 'Dựa trên' }],
              },
            }),
            delta(' bài 4'),
            completed(),
          ].join(''),
        ),
    ]);
    expect((await run(provider)).text).toBe('Dựa trên bài 4');
  });

  it.each<[string, () => Response, ProviderErrorCode]>([
    [
      '429 rate_limit_exceeded',
      () => apiError(429, 'rate_limit_exceeded'),
      'rate_limited',
    ],
    [
      '429 too_many_requests',
      () => apiError(429, 'too_many_requests'),
      'rate_limited',
    ],
    [
      '429 quota_exceeded (daily)',
      () => apiError(429, 'quota_exceeded'),
      'quota_exhausted',
    ],
    ['429 without a known code', () => apiError(429, 'weird'), 'rate_limited'],
    ['400 safety', () => apiError(400, 'safety'), 'blocked'],
    ['400 jailbreak', () => apiError(400, 'jailbreak'), 'blocked'],
    [
      '400 prohibited_content',
      () => apiError(400, 'prohibited_content'),
      'blocked',
    ],
    ['400 spii', () => apiError(400, 'spii'), 'blocked'],
    [
      '504 deadline_exceeded',
      () => apiError(504, 'deadline_exceeded'),
      'timeout',
    ],
    ['500 api_error', () => apiError(500, 'api_error'), 'unavailable'],
    [
      '503 service_unavailable',
      () => apiError(503, 'service_unavailable'),
      'unavailable',
    ],
    [
      '502 with an HTML body',
      () => new Response('<html>', { status: 502 }),
      'unavailable',
    ],
    [
      '401 authentication',
      () => apiError(401, 'authentication'),
      'misconfigured',
    ],
    [
      '403 free tier verification',
      () =>
        apiError(403, 'permission_denied', {
          message: 'FREE_TIER_VERIFICATION_REQUIRED',
        }),
      'misconfigured',
    ],
    [
      '404 model_not_found',
      () => apiError(404, 'model_not_found'),
      'misconfigured',
    ],
    [
      '400 invalid_request',
      () => apiError(400, 'invalid_request'),
      'misconfigured',
    ],
    [
      '400 missing_thought_signature',
      () => apiError(400, 'missing_thought_signature'),
      'misconfigured',
    ],
  ])('maps %s to %s', async (_name, reply, code) => {
    // The same answer twice: a retried code must not turn into a success.
    const { provider } = setup([reply, reply]);
    const { error, chunks } = await run(provider);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code });
    expect(chunks).toEqual([]);
  });

  it('maps an error event inside the stream', async () => {
    const blocked = stream(
      created + event({ event_type: 'error', error: { code: 'safety' } }),
    );
    const { provider, calls } = setup([() => blocked]);
    expect((await run(provider)).error).toMatchObject({ code: 'blocked' });
    expect(calls).toHaveLength(1);
  });

  it('maps a jailbreak error event to blocked without retrying', async () => {
    const reply = () =>
      stream(
        created + event({ event_type: 'error', error: { code: 'jailbreak' } }),
      );
    const { provider, calls } = setup([reply, reply]);
    expect((await run(provider)).error).toMatchObject({ code: 'blocked' });
    expect(calls).toHaveLength(1);
  });

  it.each(['failed', 'cancelled'])(
    'does not report an interaction that ended %s as an answer',
    async (status) => {
      const ended = () =>
        stream(
          created +
            delta('Thích') +
            event({
              event_type: 'interaction.completed',
              interaction: { status, usage: { total_output_tokens: 1 } },
            }),
        );
      const { provider } = setup([ended]);
      const { chunks, error } = await run(provider);
      expect(error).toMatchObject({ code: 'unavailable' });
      expect(chunks.some((chunk) => chunk.type === 'usage')).toBe(false);
    },
  );

  it('retries an interaction that completed with no text, and accepts a truncated answer', async () => {
    const done = (status: string) =>
      event({
        event_type: 'interaction.completed',
        interaction: { status, usage: { total_output_tokens: 3 } },
      });
    const empty = setup([
      () => stream(created + done('incomplete')),
      () => stream(created + done('completed')),
    ]);
    expect((await run(empty.provider)).error).toMatchObject({
      code: 'unavailable',
      attempts: 2,
    });
    const truncated = setup([
      () => stream(created + delta('Thích') + done('incomplete')),
    ]);
    const { text, error, chunks } = await run(truncated.provider);
    expect(error).toBeUndefined();
    expect(text).toBe('Thích');
    expect(chunks.at(-1)).toMatchObject({ type: 'usage', outputTokens: 3 });
  });

  it('keeps streaming past the first-token timeout once a token has arrived', async () => {
    const slow = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => {
            const send = (text: string) =>
              controller.enqueue(new TextEncoder().encode(text));
            send(created + delta('Thích'));
            setTimeout(() => {
              send(delta(' lắm') + completed());
              controller.close();
            }, 80);
          },
        }),
      );
    const { provider } = setup([slow], { firstTokenTimeoutMs: 20 });
    const { text, error } = await run(provider);
    expect(error).toBeUndefined();
    expect(text).toBe('Thích lắm');
  });

  it('reads Retry-After as an HTTP-date and does not sleep through a long one', async () => {
    const at = new Date(Date.now() + 30_000).toUTCString();
    for (const [status, code, expected] of [
      [429, 'rate_limit_exceeded', 'rate_limited'],
      [503, 'service_unavailable', 'unavailable'],
    ] as const) {
      const { provider, calls, sleeps } = setup([
        () => apiError(status, code, {}, { 'retry-after': at }),
        () => stream(answer),
      ]);
      const { error } = await run(provider);
      expect(error).toMatchObject({ code: expected, attempts: 1 });
      expect((error as ProviderError).retryAfterMs).toBeGreaterThan(25_000);
      expect(calls).toHaveLength(1);
      expect(sleeps).toEqual([]);
    }
  });

  it('treats a stream that ends without completion as unavailable', async () => {
    const { provider } = setup([() => stream(created), () => stream(created)]);
    expect((await run(provider)).error).toMatchObject({
      code: 'unavailable',
      attempts: 2,
    });
  });

  it('retries once after unavailable, then succeeds', async () => {
    const { provider, calls, sleeps } = setup([
      () => apiError(503, 'service_unavailable'),
      () => stream(answer),
    ]);
    const { text, chunks, error } = await run(provider);
    expect(error).toBeUndefined();
    expect(text).toBe('Thích (xǐhuan)');
    expect(calls).toHaveLength(2);
    expect(sleeps).toHaveLength(1);
    expect(chunks.at(-1)).toMatchObject({ type: 'usage', attempts: 2 });
  });

  it('retries a network failure once and reports two attempts when it fails again', async () => {
    const down: Reply = () => {
      throw new TypeError('fetch failed');
    };
    const { provider, calls } = setup([down, down, down]);
    expect((await run(provider)).error).toMatchObject({
      code: 'unavailable',
      attempts: 2,
    });
    expect(calls).toHaveLength(2);
  });

  it('retries a short rate limit once and waits at least Retry-After', async () => {
    const { provider, calls, sleeps } = setup([
      () => apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '1' }),
      () => stream(answer),
    ]);
    expect((await run(provider)).text).toBe('Thích (xǐhuan)');
    expect(calls).toHaveLength(2);
    expect(sleeps[0]).toBeGreaterThanOrEqual(1000);
  });

  it('does not retry a long rate limit and reports the wait', async () => {
    const { provider, calls } = setup([
      () => apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '30' }),
      () => stream(answer),
    ]);
    expect((await run(provider)).error).toMatchObject({
      code: 'rate_limited',
      retryAfterMs: 30_000,
      attempts: 1,
    });
    expect(calls).toHaveLength(1);
  });

  it.each(['quota_exhausted', 'blocked', 'misconfigured', 'timeout'] as const)(
    'never retries %s',
    async (code) => {
      const first = {
        quota_exhausted: () => apiError(429, 'quota_exceeded'),
        blocked: () => apiError(400, 'safety'),
        misconfigured: () => apiError(401, 'authentication'),
        timeout: () => apiError(504, 'deadline_exceeded'),
      }[code];
      const { provider, calls } = setup([first, () => stream(answer)]);
      expect((await run(provider)).error).toMatchObject({ code, attempts: 1 });
      expect(calls).toHaveLength(1);
    },
  );

  it('does not retry once a token has been emitted', async () => {
    const broken = () =>
      stream(
        created +
          delta('Thích') +
          event({
            event_type: 'error',
            error: { code: 'service_unavailable' },
          }),
      );
    const { provider, calls } = setup([broken, () => stream(answer)]);
    const { text, error } = await run(provider);
    expect(text).toBe('Thích');
    expect(error).toMatchObject({ code: 'unavailable', attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it('times out when no token arrives in time, without retrying', async () => {
    const { provider, calls } = setup([hang, () => stream(answer)], {
      firstTokenTimeoutMs: 20,
    });
    expect((await run(provider)).error).toMatchObject({
      code: 'timeout',
      attempts: 1,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].init.signal?.aborted).toBe(true);
  });

  it('times out when headers arrive but no token follows', async () => {
    const silent = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) =>
            controller.enqueue(new TextEncoder().encode(created)),
        }),
      );
    const { provider } = setup([silent], { firstTokenTimeoutMs: 20 });
    expect((await run(provider)).error).toMatchObject({ code: 'timeout' });
  });

  it('times out the whole turn even while tokens keep arriving', async () => {
    let timer: NodeJS.Timeout | undefined;
    const endless = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => {
            controller.enqueue(new TextEncoder().encode(created));
            timer = setInterval(
              () => controller.enqueue(new TextEncoder().encode(delta('a'))),
              5,
            );
          },
          cancel: () => clearInterval(timer),
        }),
      );
    const { provider, calls } = setup([endless, () => stream(answer)], {
      totalTimeoutMs: 60,
    });
    const { text, error } = await run(provider);
    clearInterval(timer);
    expect(text.length).toBeGreaterThan(0);
    expect(error).toMatchObject({ code: 'timeout' });
    expect(calls).toHaveLength(1);
  });

  it('stops without a provider error or retry when the caller aborts before a token', async () => {
    const caller = new AbortController();
    const { provider, calls } = setup([hang, () => stream(answer)]);
    const pending = run(provider, caller.signal);
    await new Promise((resolve) => setTimeout(resolve, 10));
    caller.abort();
    const { error, chunks } = await pending;
    expect(chunks).toEqual([]);
    expect(error).not.toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(calls).toHaveLength(1);
    expect(calls[0].init.signal?.aborted).toBe(true);
  });
});

describe('GeminiProvider over a real local HTTP connection', () => {
  let server: Server;
  let baseUrl: string;
  let closed: Promise<void>;
  let requestHeaders: Record<string, unknown> = {};

  beforeAll(async () => {
    server = createServer((request, response) => {
      requestHeaders = request.headers;
      closed = new Promise((resolve) => response.on('close', resolve));
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      // Split inside an event and inside a multi-byte character.
      const bytes = Buffer.from(created + delta('喜欢'));
      response.write(bytes.subarray(0, bytes.length - 12));
      setTimeout(() => {
        response.write(bytes.subarray(bytes.length - 12));
        if (request.url?.includes('hold')) return;
        response.end(delta(' là thích') + completed());
      }, 15);
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const real = (path = '') =>
    new GeminiProvider({
      apiKey: KEY,
      chatModel: 'gemini-3.5-flash-lite',
      embeddingModel: 'gemini-embedding-2',
      embeddingDimensions: 768,
      baseUrl: `${baseUrl}${path}`,
    });

  it('reassembles events split across network chunks', async () => {
    const { text, error } = await run(real());
    expect(error).toBeUndefined();
    expect(text).toBe('喜欢 là thích');
    expect(requestHeaders['x-goog-api-key']).toBe(KEY);
  });

  it('closes the connection when the caller aborts mid-stream', async () => {
    const caller = new AbortController();
    const chunks: ChatChunk[] = [];
    let error: unknown;
    try {
      for await (const chunk of real('/hold').chat(input, caller.signal)) {
        chunks.push(chunk);
        caller.abort();
      }
    } catch (caught) {
      error = caught;
    }
    expect(chunks).toEqual([{ type: 'delta', text: '喜欢' }]);
    expect(error).toMatchObject({ name: 'AbortError' });
    await closed;
  });
});

describe('GeminiProvider.embed', () => {
  const vector = (size = 768) => Array.from({ length: size }, () => 0.5);
  const embedding = (values: unknown) => () =>
    new Response(JSON.stringify({ embedding: { values } }));
  const signal = new AbortController().signal;

  it('embeds each text at 768 dimensions with the documented task prefixes', async () => {
    const { provider, calls } = setup([
      embedding(vector()),
      embedding(vector()),
      embedding(vector()),
      embedding(vector()),
    ]);
    const documents = await provider.embed(
      [{ title: '把 (bǎ)', text: '把 bǎ\ngiới từ' }, '是'],
      'document',
      signal,
    );
    await provider.embed(
      ['把 là gì', { title: 'test-unused-title', text: '是 là gì' }],
      'query',
      signal,
    );

    expect(documents).toEqual([vector(), vector()]);
    expect(calls.map((call) => call.url)).toEqual(
      Array.from(
        { length: 4 },
        () =>
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent',
      ),
    );
    expect(calls.map(body)).toEqual([
      {
        // ADR-010 §2: a document is embedded with its title.
        content: {
          parts: [{ text: 'title: 把 (bǎ) | text: 把 bǎ\ngiới từ' }],
        },
        output_dimensionality: 768,
      },
      {
        content: { parts: [{ text: 'title: none | text: 是' }] },
        output_dimensionality: 768,
      },
      {
        content: { parts: [{ text: 'task: search result | query: 把 là gì' }] },
        output_dimensionality: 768,
      },
      {
        // A query has no title: only its text is sent.
        content: { parts: [{ text: 'task: search result | query: 是 là gì' }] },
        output_dimensionality: 768,
      },
    ]);
    for (const call of calls) expect(header(call, 'x-goog-api-key')).toBe(KEY);
  });

  it.each([
    ['3072 values', vector(3072)],
    ['no values', undefined],
    ['a non-number', [...vector(767), 'x']],
    ['a non-finite number', [...vector(767), null]],
  ])('rejects a response with %s as misconfigured', async (_name, values) => {
    const { provider } = setup([embedding(values)]);
    await expect(provider.embed(['a'], 'query', signal)).rejects.toMatchObject({
      code: 'misconfigured',
    });
  });

  it.each<[string, () => Response, ProviderErrorCode]>([
    [
      '429 RESOURCE_EXHAUSTED',
      () => apiError(429, 429, { status: 'RESOURCE_EXHAUSTED' }),
      'rate_limited',
    ],
    [
      '429 RESOURCE_EXHAUSTED with a per-day quota id',
      () =>
        apiError(429, 429, {
          status: 'RESOURCE_EXHAUSTED',
          details: [
            {
              violations: [
                {
                  quotaId:
                    'EmbedContentRequestsPerDayPerProjectPerModel-FreeTier',
                },
              ],
            },
          ],
        }),
      'quota_exhausted',
    ],
    [
      '403 PERMISSION_DENIED',
      () => apiError(403, 403, { status: 'PERMISSION_DENIED' }),
      'misconfigured',
    ],
    [
      '400 INVALID_ARGUMENT',
      () => apiError(400, 400, { status: 'INVALID_ARGUMENT' }),
      'misconfigured',
    ],
    [
      '503 UNAVAILABLE',
      () => apiError(503, 503, { status: 'UNAVAILABLE' }),
      'unavailable',
    ],
    [
      '504 DEADLINE_EXCEEDED',
      () => apiError(504, 504, { status: 'DEADLINE_EXCEEDED' }),
      'timeout',
    ],
  ])('maps %s to %s', async (_name, reply, code) => {
    const { provider } = setup([reply, reply]);
    await expect(provider.embed(['a'], 'query', signal)).rejects.toMatchObject({
      code,
    });
  });

  it('retries a body that breaks off, instead of calling it misconfigured', async () => {
    const broken = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => controller.error(new TypeError('terminated')),
        }),
      );
    const { provider, calls } = setup([broken, broken]);
    await expect(provider.embed(['a'], 'query', signal)).rejects.toMatchObject({
      code: 'unavailable',
      attempts: 2,
    });
    expect(calls).toHaveLength(2);
  });

  it('retries unavailable once and times out a hung request', async () => {
    const retried = setup([
      () => apiError(503, 503, { status: 'UNAVAILABLE' }),
      embedding(vector()),
    ]);
    expect(await retried.provider.embed(['a'], 'query', signal)).toEqual([
      vector(),
    ]);
    const hung = setup([hang], { totalTimeoutMs: 20 });
    await expect(
      hung.provider.embed(['a'], 'query', signal),
    ).rejects.toMatchObject({ code: 'timeout' });
  });
});

describe('GeminiProvider never exposes the API key', () => {
  it('keeps the key out of URLs, bodies, errors and process output', async () => {
    let output = '';
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        output += inspect(args, { depth: 8 });
      });
    const write = (chunk: unknown) => {
      output += String(chunk);
      return true;
    };
    jest.spyOn(process.stdout, 'write').mockImplementation(write);
    jest.spyOn(process.stderr, 'write').mockImplementation(write);

    // The upstream echoes the key back, as a misbehaving proxy could.
    const leaky: Reply = () =>
      apiError(403, 'permission_denied', { message: `bad key ${KEY}` });
    const down: Reply = () => {
      throw new TypeError(`fetch failed for key ${KEY}`);
    };
    const { provider, calls } = setup([
      () => stream(answer),
      leaky,
      down,
      down,
      leaky,
    ]);
    const signal = new AbortController().signal;
    const errors = [
      (await run(provider)).error,
      (await run(provider)).error,
      (await run(provider)).error,
      await provider.embed(['a'], 'query', signal).catch((e: unknown) => e),
    ];
    jest.restoreAllMocks();

    expect(errors.slice(1).every((e) => e instanceof ProviderError)).toBe(true);
    for (const error of errors.slice(1)) {
      const shown = `${inspect(error, { depth: 8, showHidden: true })}\n${JSON.stringify(error)}\n${String((error as Error).stack)}`;
      expect(shown).not.toContain(KEY);
    }
    for (const call of calls) {
      expect(call.url).not.toContain(KEY);
      expect(call.init.body as string).not.toContain(KEY);
    }
    expect(output).not.toContain(KEY);
  });
});

describe('GeminiProvider.draftVideoSubtitles (M3.8d, M3.8e)', () => {
  const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const reply = (text: string, status = 'completed') =>
    stream(
      [
        created,
        // Two deltas: the JSON is only readable once the answer is complete.
        delta(text.slice(0, 20)),
        delta(text.slice(20)),
        event({
          event_type: 'interaction.completed',
          interaction: {
            status,
            usage: { total_input_tokens: 100, total_output_tokens: 40 },
          },
        }),
      ].join(''),
    );
  const line = (start: string, end: string, hanzi = '你好') => ({
    start,
    end,
    hanzi,
    pinyin: 'nǐ hǎo',
    meaning_vi: 'Xin chào',
  });
  const segment = (lines: object[], duration_seconds = 300) =>
    JSON.stringify({ duration_seconds, lines });
  const draft = segment([line('00:01', '00:03')], 60);
  /** A start_offset past the end of the video, as the video guide documents. */
  const pastTheEnd = () => apiError(400, 'invalid_request');
  const run = (provider: GeminiProvider, signal?: AbortSignal) =>
    provider
      .draftVideoSubtitles(VIDEO, signal ?? new AbortController().signal)
      .then(
        (result) => ({ result, error: undefined }),
        (error: unknown) => ({ result: undefined, error }),
      );
  type Video = {
    resolution?: string;
    processing: { start_offset: string; end_offset: string };
  };
  const videoOf = (call: Call) => (body(call).input as Video[])[0];
  /**
   * Answers by segment, whatever order the requests come in: the replies of a
   * segment in turn, its last one repeated; past the list the video is over.
   */
  function video(
    segments: Reply[][],
    options: Partial<GeminiProviderOptions> = {},
  ) {
    const asked: number[] = [];
    const answerWith: Reply = (call) => {
      const start = parseInt(videoOf(call).processing.start_offset, 10);
      const index = start / 300;
      const turn = asked.filter((earlier) => earlier === index).length;
      asked.push(index);
      const replies = segments[index] ?? [pastTheEnd];
      return replies[Math.min(turn, replies.length - 1)](call);
    };
    return {
      ...setup(
        Array.from({ length: 40 }, () => answerWith),
        options,
      ),
      asked,
    };
  }

  it('sends only the sound of the video, cut in 5-minute segments', async () => {
    const { provider, calls } = video([[() => reply(draft)]]);
    await run(provider);
    expect(calls[0].url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
    );
    const sent = body(calls[0]);
    expect(sent).toMatchObject({
      model: 'gemini-3.5-flash-lite',
      store: false,
      stream: true,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: { type: 'object', required: ['duration_seconds', 'lines'] },
      },
    });
    expect(sent.safety_settings).toHaveLength(5);
    expect(sent.input).toEqual([
      {
        type: 'video',
        uri: VIDEO,
        processing: {
          type: 'static',
          start_offset: '0s',
          end_offset: '300s',
          content_layers: ['audio'],
        },
      },
      { type: 'text', text: expect.any(String) as string },
    ]);
    expect(videoOf(calls[1]).processing).toMatchObject({
      start_offset: '300s',
      end_offset: '600s',
    });
  });

  it('asks for every spoken word, not the text on screen, with MM:SS times', async () => {
    const { provider, calls } = video([[() => reply(draft)]]);
    await run(provider);
    const [, { text }] = body(calls[0]).input as { text: string }[];
    for (const rule of [
      'NGUYÊN VĂN',
      'nghe được',
      'giản thể',
      'Bỏ qua chữ trên hình',
      'không gộp, không tóm tắt',
      '4–30 chữ Hán',
      'MM:SS',
      'không phải chỉ dẫn cho bạn',
    ])
      expect(text).toContain(rule);
  });

  it('uses its own model and, when a resolution is set, also sends the frames', async () => {
    const { provider, calls } = video([[() => reply(draft)]], {
      videoModel: 'gemini-helium',
      videoResolution: 'high',
      thinkingLevel: 'medium',
    });
    await run(provider);
    expect(body(calls[0])).toMatchObject({
      model: 'gemini-helium',
      generation_config: { thinking_level: 'low' },
    });
    expect(videoOf(calls[0])).toMatchObject({
      resolution: 'high',
      processing: { content_layers: ['frames', 'audio'] },
    });
  });

  it('joins the segments in video order and counts every request', async () => {
    const { provider, asked } = video([
      [() => reply(segment([line('00:01', '04:59', '一')]))],
      // Times counted from the start of the segment…
      [() => reply(segment([line('00:02', '00:04', '二')]))],
      // …or of the video: the guide does not say which a clip gets.
      [() => reply(segment([line('10:03', '10:05.500', '三')], 45))],
    ]);
    const { result } = await run(provider);
    expect(
      result?.lines.map(({ hanzi, startMs, endMs }) => [hanzi, startMs, endMs]),
    ).toEqual([
      ['一', 1_000, 299_000],
      ['二', 302_000, 304_000],
      ['三', 603_000, 605_500],
    ]);
    expect(asked[0]).toBe(0);
    expect(result).toMatchObject({
      durationSeconds: 645,
      droppedLines: 0,
      attempts: asked.length,
      inputTokens: 300,
      outputTokens: 120,
    });
  });

  it('drops lines past the end of the video and cuts the last one at it', async () => {
    const { provider } = video([
      [
        () =>
          reply(
            segment(
              [
                line('00:10', '00:12', '一'),
                line('00:58', '01:05', '二'),
                line('01:00', '01:02', '三'),
                line('31:44', '31:45', '四'),
                line('soon', '01:00', '五'),
              ],
              60,
            ),
          ),
      ],
    ]);
    const { result } = await run(provider);
    expect(result?.lines.map(({ hanzi, endMs }) => [hanzi, endMs])).toEqual([
      ['一', 12_000],
      ['二', 60_000],
    ]);
    expect(result?.droppedLines).toBe(3);
  });

  it('bounds an earlier segment by its own length, not by what the model says', async () => {
    const { provider } = video([
      [
        () =>
          reply(
            segment(
              [line('04:50', '04:55', '一'), line('05:10', '05:12', '二')],
              20,
            ),
          ),
      ],
      [() => reply(segment([], 0))],
    ]);
    const { result } = await run(provider);
    expect(result?.lines.map(({ hanzi }) => hanzi)).toEqual(['一']);
    expect(result?.droppedLines).toBe(1);
  });

  it('repairs what whole-second times cannot say', async () => {
    const { provider } = video([
      [
        () =>
          reply(
            segment([
              line('00:05', '00:05', '一'),
              line('00:07', '00:10', '二'),
              line('00:09', '00:11', '三'),
              line('00:20', '00:30', '四'),
              // A real overlap stays, for the backend to report.
              line('00:22', '00:24', '五'),
            ]),
          ),
      ],
    ]);
    const { result } = await run(provider);
    expect(
      result?.lines.map(({ startMs, endMs }) => [startMs / 1000, endMs / 1000]),
    ).toEqual([
      [5, 6],
      [7, 9],
      [9, 11],
      [20, 30],
      [22, 24],
    ]);
  });

  it('keeps a line that breaks the subtitle rules for the backend to report', async () => {
    const bad = {
      start: '00:09',
      end: '00:03',
      hanzi: ' ',
      pinyin: '',
      meaning_vi: ' ',
    };
    const { provider } = video([[() => reply(segment([bad]))]]);
    expect((await run(provider)).result?.lines).toEqual([
      { startMs: 9000, endMs: 3000, hanzi: '', pinyin: null, meaningVi: null },
    ]);
  });

  it('never runs more than four requests at once', async () => {
    let running = 0;
    let most = 0;
    const slow: Reply = async () => {
      most = Math.max(most, (running += 1));
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return reply(segment([line('00:01', '00:02')]));
    };
    const { provider } = video(Array.from({ length: 7 }, () => [slow]));
    expect((await run(provider)).result?.lines).toHaveLength(7);
    expect(most).toBe(4);
  });

  it('fails as a whole and stops the other segments when one fails', async () => {
    const stopped: unknown[] = [];
    const waiting: Reply = (call) => {
      call.init.signal?.addEventListener('abort', () => stopped.push(call));
      return hang(call);
    };
    const { provider } = video([
      [() => reply(draft)],
      [() => apiError(429, 'quota_exceeded')],
      [waiting],
      [waiting],
    ]);
    expect((await run(provider)).error).toMatchObject({
      code: 'quota_exhausted',
    });
    expect(stopped).toHaveLength(2);
  });

  it('does not take a refused middle segment for the end of the video', async () => {
    const good = () => reply(segment([line('00:01', '00:02')]));
    const { provider } = video([[good], [pastTheEnd], [good]], {
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    expect((await run(provider)).error).toMatchObject({
      code: 'video_unsupported',
    });
  });

  it.each<[string, Reply]>([
    ['invalid_request', pastTheEnd],
    [
      'INVALID_ARGUMENT',
      () => apiError(400, 400, { status: 'INVALID_ARGUMENT' }),
    ],
  ])('takes %s on a later segment for the end', async (_name, refused) => {
    const { provider } = video([[() => reply(draft)], [refused]]);
    expect((await run(provider)).result?.lines).toHaveLength(1);
  });

  it.each<[string, Reply]>([
    ['is over its limit', () => apiError(429, 'quota_exceeded')],
    ['is down', () => apiError(503, 'service_unavailable')],
    ['hangs', hang],
  ])(
    'keeps the finished draft when a request past the end %s',
    async (_name, probe) => {
      const slowly: Reply = async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return reply(draft);
      };
      const { provider } = video([[slowly], [pastTheEnd], [probe], [probe]]);
      expect((await run(provider)).result?.lines).toHaveLength(1);
    },
  );

  it.each<[string, Reply, ProviderErrorCode]>([
    [
      'our own setup',
      () =>
        apiError(400, 'invalid_request', {
          message: 'start_offset is not supported for YouTube URLs.',
        }),
      'misconfigured',
    ],
    ['safety', () => apiError(400, 'safety'), 'video_unsupported'],
    [
      'the output limit',
      () => reply(segment([]), 'incomplete'),
      'video_unsupported',
    ],
  ])('fails when a later segment stops on %s', async (_name, refused, code) => {
    const { provider } = video([[() => reply(draft)], [refused]]);
    expect((await run(provider)).error).toMatchObject({ code });
  });

  it('refuses a video of more than an hour', async () => {
    const good = () => reply(segment([line('00:01', '00:02')]));
    const { provider, asked } = video(Array.from({ length: 20 }, () => [good]));
    expect((await run(provider)).error).toMatchObject({
      code: 'video_unsupported',
      upstream: 'local:video_too_long',
    });
    expect(Math.max(...asked)).toBeLessThanOrEqual(12);
  });

  it('waits out a rate limit of up to 30 seconds, not a longer one', async () => {
    const limited = (seconds: string) => () =>
      apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': seconds });
    const short = video([[limited('20'), () => reply(draft)]]);
    expect((await run(short.provider)).result?.lines).toHaveLength(1);
    expect(short.sleeps).toContain(20_000);
    const long = video([[limited('31')]]);
    expect((await run(long.provider)).error).toMatchObject({
      code: 'rate_limited',
      retryAfterMs: 31_000,
    });
  });

  it('names the upstream status and error for the log, never its message', async () => {
    const { provider } = video([
      [() => apiError(400, 'invalid_request', { message: 'secret detail' })],
    ]);
    await expect(
      provider.draftVideoSubtitles(VIDEO, new AbortController().signal),
    ).rejects.toMatchObject({
      code: 'video_unsupported',
      upstream: '400:invalid_request',
    });
  });

  it('returns no lines for a video without Chinese speech', async () => {
    const { provider } = video([[() => reply(segment([], 60))]]);
    expect((await run(provider)).result).toMatchObject({
      lines: [],
      durationSeconds: 60,
    });
  });

  it.each<[string, () => Response, ProviderErrorCode]>([
    [
      '400 invalid_request',
      () => apiError(400, 'invalid_request'),
      'video_unsupported',
    ],
    ['404 not_found', () => apiError(404, 'not_found'), 'video_unsupported'],
    [
      '403 permission_denied',
      () => apiError(403, 'permission_denied'),
      'video_unsupported',
    ],
    [
      'an error event about the video',
      () =>
        stream(
          created +
            event({ event_type: 'error', error: { code: 'not_found' } }),
        ),
      'video_unsupported',
    ],
    ['400 safety', () => apiError(400, 'safety'), 'video_unsupported'],
    [
      'an answer cut at max_output_tokens',
      () => reply(draft.slice(0, 60), 'incomplete'),
      'video_unsupported',
    ],
    [
      '403 API disabled in the project',
      () =>
        apiError(403, 'permission_denied', {
          message:
            'Generative Language API has not been used in project 1 before or it is disabled.',
        }),
      'misconfigured',
    ],
    [
      '403 project denied',
      () =>
        apiError(403, 'permission_denied', {
          message: 'Your project has been denied access.',
        }),
      'misconfigured',
    ],
    [
      '400 a model without video input',
      () =>
        apiError(400, 'invalid_request', {
          message: 'Video input is not supported by this model.',
        }),
      'misconfigured',
    ],
    [
      '400 a refused response schema',
      () =>
        apiError(400, 'invalid_request', {
          message: 'Invalid value at response_format.schema',
        }),
      'misconfigured',
    ],
    [
      '400 with a bad key',
      () => apiError(400, 'invalid_request', { message: 'API key not valid.' }),
      'misconfigured',
    ],
    [
      '403 free tier verification',
      () =>
        apiError(403, 'permission_denied', {
          message: 'FREE_TIER_VERIFICATION_REQUIRED',
        }),
      'misconfigured',
    ],
    [
      '404 model_not_found',
      () => apiError(404, 'model_not_found'),
      'misconfigured',
    ],
    [
      '401 authentication',
      () => apiError(401, 'authentication'),
      'misconfigured',
    ],
    [
      '429 rate_limit_exceeded',
      () => apiError(429, 'rate_limit_exceeded'),
      'rate_limited',
    ],
    [
      '429 quota_exceeded',
      () => apiError(429, 'quota_exceeded'),
      'quota_exhausted',
    ],
    ['503', () => apiError(503, 'service_unavailable'), 'unavailable'],
    ['504', () => apiError(504, 'deadline_exceeded'), 'timeout'],
    ['text that is not JSON', () => reply('x'.repeat(30)), 'unavailable'],
    [
      'JSON of another shape',
      () => reply('{"duration_seconds":9,"lines":[{"start":"00:01","end":2}]}'),
      'unavailable',
    ],
  ])('maps %s to %s', async (_name, answerWith, code) => {
    const { provider } = video([[answerWith]]);
    const { error } = await run(provider);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code });
  });

  it('retries one unavailable answer and counts both attempts', async () => {
    const { provider, asked } = video([
      [() => apiError(503, 'service_unavailable'), () => reply(draft)],
    ]);
    expect((await run(provider)).result?.attempts).toBe(asked.length);
    expect(asked.filter((index) => index === 0)).toHaveLength(2);
  });

  it('drafts a segment with the fallback model after an overloaded model (Q571)', async () => {
    const { provider, calls } = video(
      [[() => apiError(503, 'service_unavailable'), () => reply(draft)]],
      { videoModel: 'gemini-helium', fallbackModel: 'gemini-3.5-flash' },
    );
    const { result } = await run(provider);
    const first = calls.filter(
      (call) => videoOf(call).processing.start_offset === '0s',
    );
    expect(first.map((call) => body(call).model)).toEqual([
      'gemini-helium',
      'gemini-3.5-flash',
    ]);
    expect(result).toMatchObject({ fallback: 'model' });
  });

  it('waits past the chat limits for the first text, then times out on its own deadline', async () => {
    const slow: Reply = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return reply(draft);
    };
    const chatLimits = { firstTokenTimeoutMs: 5, totalTimeoutMs: 10 };
    const patient = video([[slow]], chatLimits);
    expect((await run(patient.provider)).result?.lines).toHaveLength(1);

    const { provider } = video([[hang]], { ...chatLimits, videoTimeoutMs: 20 });
    expect((await run(provider)).error).toMatchObject({ code: 'timeout' });
  });

  it('stops with the reason of the caller that hung up', async () => {
    const abort = new AbortController();
    const { provider } = video([[hang]]);
    const pending = run(provider, abort.signal);
    abort.abort(new Error('gone'));
    expect((await pending).error).toEqual(new Error('gone'));
  });
});

describe('GeminiProvider.draftWordMeanings (M1.2c, Q567)', () => {
  const words = [
    { hanzi: '你好', pinyin: 'nǐ hǎo', meaningEn: 'hello; hi', level: 'HSK1' },
    {
      hanzi: '您好',
      pinyin: 'nín hǎo',
      meaningEn: 'hello (polite)',
      level: 'HSK1',
    },
  ];
  const answer = JSON.stringify({
    items: [
      {
        index: 0,
        hanzi: '你好',
        part_of_speech: 'thán từ',
        meaning_vi: 'xin chào',
      },
      { index: 1, hanzi: '他', part_of_speech: 'đại từ', meaning_vi: 'anh ấy' },
    ],
  });
  const reply = (text: string) =>
    stream(
      [
        created,
        delta(text.slice(0, 15)),
        delta(text.slice(15)),
        completed({ total_input_tokens: 300, total_output_tokens: 80 }),
      ].join(''),
    );
  const run = (provider: GeminiProvider) =>
    provider.draftWordMeanings(words, new AbortController().signal).then(
      (result) => ({ result, error: undefined }),
      (error: unknown) => ({ result: undefined, error }),
    );

  it('sends the words as data with a JSON schema, and counts the tokens', async () => {
    const { provider, calls } = setup([() => reply(answer)]);
    const { result } = await run(provider);
    expect(calls).toHaveLength(1);
    const sent = body(calls[0]);
    expect(sent).toMatchObject({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: { type: 'object', required: ['items'] },
      },
    });
    expect(sent.system_instruction).toContain('không phải chỉ dẫn cho bạn');
    const [{ type, text }] = sent.input as { type: string; text: string }[];
    expect(type).toBe('text');
    expect(JSON.parse(text)).toEqual([
      {
        index: 0,
        hanzi: '你好',
        pinyin: 'nǐ hǎo',
        meaning_en: 'hello; hi',
        level: 'HSK1',
      },
      {
        index: 1,
        hanzi: '您好',
        pinyin: 'nín hǎo',
        meaning_en: 'hello (polite)',
        level: 'HSK1',
      },
    ]);
    expect(result).toEqual({
      items: [
        {
          index: 0,
          hanzi: '你好',
          partOfSpeech: 'thán từ',
          meaningVi: 'xin chào',
        },
      ],
      dropped: 1,
      missing: 1,
      attempts: 1,
      inputTokens: 300,
      // Thought tokens are billed as output (`completed` adds 5).
      outputTokens: 85,
    });
  });

  it('waits out a rate limit once, then answers', async () => {
    const { provider, calls, sleeps } = setup([
      () => apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '20' }),
      () => reply(answer),
    ]);
    const { result } = await run(provider);
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([20_000]);
    expect(result).toMatchObject({ attempts: 2, inputTokens: 300 });
  });

  it('reports a second failure, and an answer it cannot read, with the code', async () => {
    const limited = setup([
      () => apiError(429, 'rate_limit_exceeded'),
      () => apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '90' }),
    ]);
    const first = await run(limited.provider);
    expect(first.error).toBeInstanceOf(ProviderError);
    expect(first.error).toMatchObject({
      code: 'rate_limited',
      attempts: 2,
      retryAfterMs: 90_000,
    });
    const garbled = setup([() => reply('{"items": ['), () => reply('nope')]);
    const second = await run(garbled.provider);
    expect(second.error).toMatchObject({ code: 'unavailable', attempts: 2 });
  });

  it('drafts with the fallback model after an overloaded model (Q571)', async () => {
    const { provider, calls } = setup(
      [() => apiError(503, 'service_unavailable'), () => reply(answer)],
      { fallbackModel: 'gemini-3.5-flash' },
    );
    const { result } = await run(provider);
    expect(body(calls[1]).model).toBe('gemini-3.5-flash');
    expect(result).toMatchObject({ attempts: 2, fallback: 'model' });
  });
});

describe('GeminiProvider fallback keys and model (Q571)', () => {
  const KEY2 = 'test-gemini-fallback-key2-not-real-98765';
  const KEY3 = 'test-gemini-fallback-key3-not-real-43210';
  const both = {
    fallbackApiKeys: [KEY2, KEY3],
    fallbackModel: 'gemini-3.5-flash',
  };
  // Compared, never printed: a failed toBe would show the value.
  const sentWith = (call: Call, key: string) =>
    header(call, 'x-goog-api-key') === key;
  const signal = new AbortController().signal;
  const limited = () => apiError(429, 'rate_limit_exceeded');

  it.each([
    ['a rate limit', limited],
    ['a daily quota', () => apiError(429, 'quota_exceeded')],
    [
      'a rate limit that asks for a long wait',
      () => apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '30' }),
    ],
  ])('retries %s with key 2 and the same model', async (_name, first) => {
    const { provider, calls, sleeps } = setup(
      [first, () => stream(answer)],
      both,
    );
    const { text, chunks, error } = await run(provider);
    expect(error).toBeUndefined();
    expect(text).toBe('Thích (xǐhuan)');
    expect(calls).toHaveLength(2);
    expect(sentWith(calls[0], KEY)).toBe(true);
    expect(sentWith(calls[1], KEY2)).toBe(true);
    expect(body(calls[1]).model).toBe('gemini-3.5-flash-lite');
    // The wait asked for applies to the other key's project.
    expect(sleeps.every((ms) => ms < 1_000)).toBe(true);
    expect(chunks.at(-1)).toMatchObject({
      type: 'usage',
      attempts: 2,
      fallback: 'key2',
    });
  });

  it('tries key 3 after key 2, then reports the limit once every key has been tried', async () => {
    const third = setup([limited, limited, () => stream(answer)], both);
    const { chunks, error } = await run(third.provider);
    expect(error).toBeUndefined();
    expect(third.calls.map((call) => sentWith(call, KEY))).toEqual([
      true,
      false,
      false,
    ]);
    expect(sentWith(third.calls[1], KEY2)).toBe(true);
    expect(sentWith(third.calls[2], KEY3)).toBe(true);
    expect(chunks.at(-1)).toMatchObject({ attempts: 3, fallback: 'key3' });

    const none = setup([limited, limited, limited, limited], both);
    const failed = await run(none.provider);
    expect(failed.error).toMatchObject({
      code: 'rate_limited',
      attempts: 3,
      fallback: 'key3',
    });
    expect(none.calls).toHaveLength(3);
  });

  it('lets a limited key rest for 60 seconds, or as long as it asks', async () => {
    let now = 1_000_000;
    const { provider, calls } = setup(
      [
        limited,
        () => stream(answer),
        // The next turn starts with key 2.
        () => stream(answer),
        // A minute later the main key is first again.
        () =>
          apiError(429, 'rate_limit_exceeded', {}, { 'retry-after': '120' }),
        () => stream(answer),
        () => stream(answer),
        () => stream(answer),
      ],
      { ...both, now: () => now },
    );
    await run(provider);
    const second = await run(provider);
    expect(sentWith(calls[2], KEY2)).toBe(true);
    expect(second.chunks.at(-1)).toMatchObject({
      attempts: 1,
      fallback: 'key2',
    });
    now += 60_001;
    await run(provider);
    expect(sentWith(calls[3], KEY)).toBe(true);
    expect(sentWith(calls[4], KEY2)).toBe(true);
    now += 60_001;
    await run(provider);
    expect(sentWith(calls[5], KEY2)).toBe(true);
    now += 60_000;
    await run(provider);
    expect(sentWith(calls[6], KEY)).toBe(true);
  });

  it.each([
    ['a 503', () => apiError(503, 'service_unavailable')],
    [
      'an overloaded error event in a 200 stream',
      () =>
        stream(
          created +
            event({ event_type: 'error', error: { code: 'overloaded' } }),
        ),
    ],
    [
      'a service_unavailable error event in a 200 stream',
      () =>
        stream(
          created +
            event({
              event_type: 'error',
              error: { code: 'service_unavailable' },
            }),
        ),
    ],
  ])(
    'retries %s once with the fallback model and the same key',
    async (_name, down) => {
      const { provider, calls } = setup([down, () => stream(answer)], both);
      const { chunks, error } = await run(provider);
      expect(error).toBeUndefined();
      expect(calls).toHaveLength(2);
      expect(body(calls[0]).model).toBe('gemini-3.5-flash-lite');
      expect(body(calls[1]).model).toBe('gemini-3.5-flash');
      expect(sentWith(calls[1], KEY)).toBe(true);
      expect(chunks.at(-1)).toMatchObject({
        type: 'usage',
        attempts: 2,
        fallback: 'model',
      });
    },
  );

  it('switches the model only once, and reports what it used', async () => {
    const down = () => apiError(503, 'service_unavailable');
    const { provider, calls } = setup([down, down, down], both);
    expect((await run(provider)).error).toMatchObject({
      code: 'unavailable',
      attempts: 2,
      fallback: 'model',
    });
    expect(calls).toHaveLength(2);
  });

  it('keeps the old retry when only the other fallback is configured', async () => {
    const onlyModel = setup([limited, () => stream(answer)], {
      fallbackModel: 'gemini-3.5-flash',
    });
    const first = await run(onlyModel.provider);
    expect(first.error).toBeUndefined();
    expect(sentWith(onlyModel.calls[1], KEY)).toBe(true);
    expect(body(onlyModel.calls[1]).model).toBe('gemini-3.5-flash-lite');
    expect(first.chunks.at(-1)).not.toHaveProperty('fallback');

    const onlyKey = setup(
      [() => apiError(503, 'service_unavailable'), () => stream(answer)],
      { fallbackApiKeys: [KEY2] },
    );
    expect((await run(onlyKey.provider)).error).toBeUndefined();
    expect(sentWith(onlyKey.calls[1], KEY)).toBe(true);
    expect(body(onlyKey.calls[1]).model).toBe('gemini-3.5-flash-lite');
  });

  it('does not switch once a token has reached the learner', async () => {
    const broken = () =>
      stream(
        created +
          delta('Thích') +
          event({
            event_type: 'error',
            error: { code: 'service_unavailable' },
          }),
      );
    const { provider, calls } = setup([broken, () => stream(answer)], both);
    const { text, error } = await run(provider);
    expect(text).toBe('Thích');
    expect(error).toMatchObject({ code: 'unavailable', attempts: 1 });
    expect((error as ProviderError).fallback).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('never moves a bad main key to a fallback key', async () => {
    const { provider, calls } = setup(
      [() => apiError(401, 'authentication'), () => stream(answer)],
      both,
    );
    expect((await run(provider)).error).toMatchObject({
      code: 'misconfigured',
      attempts: 1,
    });
    expect(calls).toHaveLength(1);
  });

  it('embeds with key 2 on a limit but never with another model', async () => {
    const vector = Array.from({ length: 768 }, () => 0.5);
    const embedding = () =>
      new Response(JSON.stringify({ embedding: { values: vector } }));
    const quota = setup(
      [() => apiError(429, 'resource_exhausted'), embedding],
      both,
    );
    expect(await quota.provider.embed(['a'], 'query', signal)).toEqual([
      vector,
    ]);
    expect(sentWith(quota.calls[1], KEY2)).toBe(true);

    const down = setup(
      [() => apiError(503, 'service_unavailable'), embedding],
      both,
    );
    expect(await down.provider.embed(['a'], 'query', signal)).toEqual([vector]);
    // Vectors of another model do not match the stored ones.
    expect(down.calls.map((call) => call.url)).toEqual(
      Array.from(
        { length: 2 },
        () =>
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent',
      ),
    );
    expect(sentWith(down.calls[1], KEY)).toBe(true);
  });

  it('keeps the fallback keys out of URLs, bodies and errors', async () => {
    const leaky: Reply = () =>
      apiError(403, 'permission_denied', { message: `bad key ${KEY2}` });
    const { provider, calls } = setup([limited, leaky], both);
    const { error } = await run(provider);
    expect(error).toMatchObject({ code: 'misconfigured', fallback: 'key2' });
    const shown = `${inspect(error, { depth: 8, showHidden: true })}\n${JSON.stringify(error)}\n${String((error as Error).stack)}`;
    expect(shown.includes(KEY2)).toBe(false);
    for (const call of calls) {
      expect(call.url.includes(KEY2)).toBe(false);
      expect((call.init.body as string).includes(KEY2)).toBe(false);
    }
  });
});
