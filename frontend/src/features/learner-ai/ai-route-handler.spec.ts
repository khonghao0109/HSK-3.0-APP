import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import { getRefreshCookieName } from '@/lib/auth/session-cookie';

import {
  handleAiChat,
  handleAiConversations,
  handleAiMessages,
  handleAiStatus,
  type AiHandlerDependencies,
} from './ai-route-handler';

const appOrigin = 'http://127.0.0.1:3200';
const learnerCookieName = 'hsk_learner_session';
const TOKEN = 'learner-token';
const meta = { requestId: 'r', timestamp: 't' };
const EVENT = '0b5f7f1e-7c4f-4a2e-9b1d-2f6a3c4d5e6f';
const chatBody = { clientEventId: EVENT, conversationId: 7, message: '你好' };

function deps(
  overrides: Partial<
    Pick<AiHandlerDependencies, 'requestBackend' | 'streamBackend'>
  > = {},
): AiHandlerDependencies {
  return {
    appOrigin,
    learnerCookieName,
    production: false,
    requestBackend: vi.fn<AiHandlerDependencies['requestBackend']>(),
    streamBackend: vi.fn<AiHandlerDependencies['streamBackend']>(),
    ...overrides,
  };
}

function request(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    origin?: string | null;
    cookie?: boolean;
  } = {},
) {
  const headers = new Headers();
  if (options.origin !== null)
    headers.set('origin', options.origin ?? appOrigin);
  if (options.cookie !== false)
    headers.set('cookie', `${learnerCookieName}=${TOKEN}`);
  return new NextRequest(new URL(path, appOrigin), {
    method: options.method ?? 'GET',
    headers,
    body:
      options.body === undefined
        ? undefined
        : typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body),
  });
}

const chat = (options: Parameters<typeof request>[1] = {}) =>
  request('/api/learner/ai/chat', {
    method: 'POST',
    body: chatBody,
    ...options,
  });

function backendError(status: number, code: string) {
  return new BackendRequestError(
    normalizeApiFailure({
      status,
      body: { success: false, error: { code, message: 'x', details: {} } },
    }),
  );
}

function sse(body: BodyInit | null, contentType = 'text/event-stream') {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'set-cookie': 'leak=1',
      'x-request-id': 'backend-id',
    },
  });
}

function envelope(status: number, error: Record<string, unknown>) {
  return Response.json(
    { success: false, error: { message: 'secret text', ...error }, meta },
    { status },
  );
}

describe('learner AI BFF route handlers (M7.4d2)', () => {
  it('projects the status to known fields', async () => {
    const requestBackend = vi.fn().mockResolvedValue({
      success: true,
      data: {
        available: true,
        tutorEnabled: false,
        used: 2,
        limit: 10,
        remaining: 8,
        resetsAt: '2026-12-10T00:00:00.000Z',
        internal: 'dropped',
      },
      meta,
    });
    const response = await handleAiStatus(
      request('/api/learner/ai/status'),
      deps({ requestBackend }),
    );
    expect(requestBackend).toHaveBeenCalledWith('/api/v1/ai/status', {
      token: TOKEN,
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      success: true,
      data: {
        available: true,
        tutorEnabled: false,
        used: 2,
        limit: 10,
        remaining: 8,
        resetsAt: '2026-12-10T00:00:00.000Z',
      },
    });
  });

  it('answers 503 when the status shape is unreadable and 401 without a cookie', async () => {
    const requestBackend = vi
      .fn()
      .mockResolvedValue({ success: true, data: { available: 'yes' }, meta });
    const unreadable = await handleAiStatus(
      request('/api/learner/ai/status'),
      deps({ requestBackend }),
    );
    expect(unreadable.status).toBe(503);
    const anonymous = await handleAiStatus(
      request('/api/learner/ai/status', { cookie: false }),
      deps({ requestBackend }),
    );
    expect(anonymous.status).toBe(401);
    expect(requestBackend).toHaveBeenCalledTimes(1);
  });

  it('forwards a rebuilt conversations query and projects the page', async () => {
    const requestBackend = vi.fn().mockResolvedValue({
      success: true,
      data: {
        items: [
          {
            id: 9,
            kind: 'assistant',
            createdAt: '2026-12-09T08:00:00.000Z',
            title: '你好',
            preview: null,
            userId: 1,
          },
        ],
        nextCursor: 9,
      },
      meta,
    });
    const response = await handleAiConversations(
      request('/api/learner/ai/conversations?limit=20&cursor=41&x=1'),
      deps({ requestBackend }),
    );
    expect(requestBackend).toHaveBeenCalledWith(
      '/api/v1/ai/conversations?cursor=41&limit=20',
      { token: TOKEN },
    );
    expect(await response.json()).toEqual({
      success: true,
      data: {
        items: [
          {
            id: 9,
            kind: 'assistant',
            createdAt: '2026-12-09T08:00:00.000Z',
            title: '你好',
            preview: null,
          },
        ],
        nextCursor: 9,
      },
    });
  });

  it.each([
    'cursor=0',
    'cursor=abc',
    'cursor=',
    'limit=0',
    'limit=101',
    'limit=1.5',
  ])('refuses the conversations query %s with 400', async (query) => {
    const requestBackend = vi.fn();
    const response = await handleAiConversations(
      request(`/api/learner/ai/conversations?${query}`),
      deps({ requestBackend }),
    );
    expect(response.status).toBe(400);
    expect(requestBackend).not.toHaveBeenCalled();
  });

  it('forwards a rebuilt messages query and keeps citations', async () => {
    const message = {
      id: 3,
      role: 'model',
      text: '你好 means hello',
      citations: [
        { type: 'word', label: '你好 nǐ hǎo', wordId: 5 },
        { type: 'grammar', label: 'Câu chữ 把', code: 'G1' },
        { type: 'topic', label: 'Chào hỏi', lessonId: 2, topicId: 4 },
        { type: 'lesson', label: 'Bài 1', lessonId: 2 },
      ],
      incomplete: false,
      refused: false,
      outOfCurriculum: false,
      createdAt: '2026-12-09T08:00:00.000Z',
      feedbackRating: null,
    };
    const requestBackend = vi.fn().mockResolvedValue({
      success: true,
      data: { items: [{ ...message, conversationId: 7 }], nextCursor: null },
      meta,
    });
    const response = await handleAiMessages(
      request(
        '/api/learner/ai/conversations/7/messages?limit=5&cursor=9&order=desc',
      ),
      '7',
      deps({ requestBackend }),
    );
    expect(requestBackend).toHaveBeenCalledWith(
      '/api/v1/ai/conversations/7/messages?order=desc&cursor=9&limit=5',
      { token: TOKEN },
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { items: [message], nextCursor: null },
    });
  });

  it.each([
    ['abc', '', 404],
    ['0', '', 404],
    ['7', 'order=up', 400],
    ['7', 'limit=101', 400],
    ['7', 'cursor=-1', 400],
  ])('refuses messages of id %s with query %s', async (id, query, status) => {
    const requestBackend = vi.fn();
    const response = await handleAiMessages(
      request(`/api/learner/ai/conversations/${id}/messages?${query}`),
      id,
      deps({ requestBackend }),
    );
    expect(response.status).toBe(status);
    expect(requestBackend).not.toHaveBeenCalled();
  });

  it('keeps the backend code of a missing conversation', async () => {
    const requestBackend = vi
      .fn()
      .mockRejectedValue(backendError(404, 'AI_CONVERSATION_NOT_FOUND'));
    const response = await handleAiMessages(
      request('/api/learner/ai/conversations/7/messages'),
      '7',
      deps({ requestBackend }),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      success: false,
      error: { kind: 'not_found', code: 'AI_CONVERSATION_NOT_FOUND' },
    });
  });

  it('clears the learner cookies on a backend 401 and sends consent 403 to consent', async () => {
    const expired = await handleAiStatus(
      request('/api/learner/ai/status'),
      deps({
        requestBackend: vi.fn().mockRejectedValue(backendError(401, 'X')),
      }),
    );
    expect(expired.status).toBe(401);
    expect(expired.cookies.get(learnerCookieName)?.maxAge).toBe(0);
    expect(
      expired.cookies.get(getRefreshCookieName(learnerCookieName))?.maxAge,
    ).toBe(0);

    const consent = await handleAiStatus(
      request('/api/learner/ai/status'),
      deps({
        requestBackend: vi
          .fn()
          .mockRejectedValue(backendError(403, 'CONSENT_REQUIRED')),
      }),
    );
    expect(consent.status).toBe(403);
    expect(consent.headers.get('x-hsk-consent')).toBe('required');
    expect(consent.cookies.get(learnerCookieName)).toBeUndefined();
  });

  describe('POST /api/learner/ai/chat', () => {
    it.each([
      [
        'bad Origin, no cookie and a bad body',
        { origin: 'http://evil.test', cookie: false, body: '{' },
        403,
      ],
      ['no Origin', { origin: null }, 403],
      ['no cookie and a bad body', { cookie: false, body: '{' }, 401],
      ['a body that is not JSON', { body: '{' }, 400],
      [
        'a context key',
        { body: { ...chatBody, context: { type: 'coach_review' } } },
        400,
      ],
      ['an unknown key', { body: { ...chatBody, extra: 1 } }, 400],
      [
        'a non-uuid event id',
        { body: { ...chatBody, clientEventId: 'e-1' } },
        400,
      ],
      [
        'a zero conversation id',
        { body: { ...chatBody, conversationId: 0 } },
        400,
      ],
      [
        'a string conversation id',
        { body: { ...chatBody, conversationId: '7' } },
        400,
      ],
      ['an empty message', { body: { ...chatBody, message: '' } }, 400],
      [
        'a message over 1000',
        { body: { ...chatBody, message: 'a'.repeat(1001) } },
        400,
      ],
      ['an array body', { body: [chatBody] }, 400],
    ] as const)(
      'refuses %s before the backend',
      async (_name, options, status) => {
        const streamBackend = vi.fn<AiHandlerDependencies['streamBackend']>();
        const response = await handleAiChat(
          chat(options),
          deps({ streamBackend }),
        );
        expect(response.status).toBe(status);
        expect(streamBackend).not.toHaveBeenCalled();
      },
    );

    it('sends exactly the three fields with the cookie token and the request signal', async () => {
      const streamBackend = vi
        .fn<AiHandlerDependencies['streamBackend']>()
        .mockResolvedValue(sse('event: meta\ndata: {}\n\n'));
      const incoming = chat();
      await handleAiChat(incoming, deps({ streamBackend }));
      const minimal = { clientEventId: EVENT, message: 'a'.repeat(1000) };
      await handleAiChat(chat({ body: minimal }), deps({ streamBackend }));

      expect(streamBackend.mock.calls[0]?.[0]).toBe('/api/v1/ai/chat');
      expect(streamBackend.mock.calls[0]?.[1]).toMatchObject({
        token: TOKEN,
      });
      expect(streamBackend.mock.calls[0]?.[1].signal).toBe(incoming.signal);
      expect(streamBackend.mock.calls[0]?.[1].body).toStrictEqual(chatBody);
      expect(streamBackend.mock.calls[1]?.[1].body).toStrictEqual(minimal);
    });

    it('aborts the backend request when the browser leaves', async () => {
      const browser = new AbortController();
      let backendSignal: AbortSignal | undefined;
      const streamBackend = vi.fn<AiHandlerDependencies['streamBackend']>(
        async (_path, options) => {
          backendSignal = options.signal;
          return sse(new ReadableStream());
        },
      );
      const incoming = new NextRequest(chat(), { signal: browser.signal });
      await handleAiChat(incoming, deps({ streamBackend }));
      expect(backendSignal?.aborted).toBe(false);
      browser.abort();
      expect(backendSignal?.aborted).toBe(true);
    });

    it('streams the first chunk before the backend closes, with exactly three headers', async () => {
      const chunk = new TextEncoder().encode(
        'event: meta\ndata: {"conversationId":7}\n\n',
      );
      const upstream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunk);
        },
      });
      const response = await handleAiChat(
        chat(),
        deps({ streamBackend: vi.fn().mockResolvedValue(sse(upstream)) }),
      );

      expect(response.status).toBe(200);
      expect([...response.headers.entries()].sort()).toEqual([
        ['cache-control', 'no-store, no-transform'],
        ['content-type', 'text/event-stream; charset=utf-8'],
        ['x-accel-buffering', 'no'],
      ]);
      const reader = response.body?.getReader();
      const first = await reader?.read();
      expect(first?.done).toBe(false);
      expect(new TextDecoder().decode(first?.value)).toContain(
        'conversationId',
      );
      await reader?.cancel();
    });

    it.each([
      [
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
        { resetsAt: '2026-12-10T00:00:00.000Z', limit: 10 },
        { resetsAt: '2026-12-10T00:00:00.000Z' },
      ],
      [
        503,
        'AI_PROVIDER_BUSY',
        {
          retryAt: '2026-12-09T09:00:00.000Z',
          retryAfterSeconds: 30,
          token: TOKEN,
        },
        { retryAt: '2026-12-09T09:00:00.000Z', retryAfterSeconds: 30 },
      ],
      [
        503,
        'AI_PROVIDER_BUSY',
        { retryAt: 5, retryAfterSeconds: -1, resetsAt: null },
        undefined,
      ],
      [503, 'AI_PROVIDER_BUSY', { retryAfterSeconds: 1.5 }, undefined],
      [409, 'AI_EVENT_REUSED', undefined, undefined],
      [422, 'AI_TUTOR_DISABLED', undefined, undefined],
      [404, 'AI_CHAT_NOT_AVAILABLE', undefined, undefined],
      [
        400,
        'REQUEST_VALIDATION_FAILED',
        { errors: [{ path: 'message' }] },
        undefined,
      ],
    ])(
      'maps a backend %i %s to its code and the allowed details only',
      async (status, code, details, kept) => {
        const response = await handleAiChat(
          chat(),
          deps({
            streamBackend: vi
              .fn()
              .mockResolvedValue(envelope(status, { code, details })),
          }),
        );
        expect(response.status).toBe(status);
        expect(response.headers.get('cache-control')).toBe('no-store');
        const json = (await response.json()) as {
          error: Record<string, unknown>;
        };
        expect(json.error.code).toBe(code);
        expect(json.error.details).toEqual(kept);
        expect(JSON.stringify(json)).not.toContain('secret text');
      },
    );

    it('maps an unexpected backend status to 503 without its code', async () => {
      const response = await handleAiChat(
        chat(),
        deps({
          streamBackend: vi
            .fn()
            .mockResolvedValue(envelope(500, { code: 'INTERNAL' })),
        }),
      );
      expect(response.status).toBe(503);
      expect(JSON.stringify(await response.json())).not.toContain('INTERNAL');
    });

    it('clears the cookies on a backend 401 and keeps them on consent 403', async () => {
      const expired = await handleAiChat(
        chat(),
        deps({
          streamBackend: vi
            .fn()
            .mockResolvedValue(envelope(401, { code: 'UNAUTHORIZED' })),
        }),
      );
      expect(expired.status).toBe(401);
      expect(expired.cookies.get(learnerCookieName)?.maxAge).toBe(0);

      const consent = await handleAiChat(
        chat(),
        deps({
          streamBackend: vi
            .fn()
            .mockResolvedValue(envelope(403, { code: 'CONSENT_REQUIRED' })),
        }),
      );
      expect(consent.status).toBe(403);
      expect(consent.headers.get('x-hsk-consent')).toBe('required');
      expect(consent.cookies.get(learnerCookieName)).toBeUndefined();
    });

    it.each([
      ['a JSON 2xx', () => Promise.resolve(sse('{}', 'application/json'))],
      ['a header timeout', () => Promise.reject(backendError(503, 'x'))],
      [
        'a network failure',
        () => Promise.reject(new TypeError('fetch failed')),
      ],
    ])('answers 503 for %s', async (_name, answer) => {
      const response = await handleAiChat(
        chat(),
        deps({ streamBackend: vi.fn(answer) }),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get('content-type')).toContain(
        'application/json',
      );
    });

    it('never puts the access token in a response', async () => {
      const stream = sse(`event: delta\ndata: {"text":"ok"}\n\n`);
      stream.headers.set('set-cookie', `${learnerCookieName}=${TOKEN}`);
      stream.headers.set('authorization', `Bearer ${TOKEN}`);
      const answers = [
        stream,
        envelope(429, {
          code: 'AI_RATE_LIMITED',
          details: { retryAt: TOKEN, token: TOKEN },
        }),
      ];
      for (const answer of answers) {
        const response = await handleAiChat(
          chat(),
          deps({ streamBackend: vi.fn().mockResolvedValue(answer) }),
        );
        expect(await response.text()).not.toContain(TOKEN);
        expect(JSON.stringify([...response.headers.entries()])).not.toContain(
          TOKEN,
        );
      }
    });
  });
});
