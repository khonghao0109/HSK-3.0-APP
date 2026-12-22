import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from './api-error';
import {
  CHAT_STREAM_HEADERS_TIMEOUT_MS,
  MEDIA_UPLOAD_BFF_TIMEOUT_MS,
  clientForwardedFor,
  createBackendClient,
} from './backend-client';

describe('server-only backend client', () => {
  it('attaches bearer authorization and a safe request id only server-side', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        user: { id: 1, email: 'admin@example.test', role: 'admin' },
      }),
    );
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 500,
      fetchImpl,
      requestIdFactory: () => 'request-123',
    });

    await client.request('/api/v1/auth/me', { token: 'server-secret-token' });

    const [, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe('Bearer server-secret-token');
    expect(headers.get('x-request-id')).toBe('request-123');
    expect(init?.cache).toBe('no-store');
  });

  it('forwards the incoming X-Forwarded-For chain verbatim', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 500,
      fetchImpl,
      forwardedFor: async () => '203.0.113.9, 198.51.100.2',
    });

    await client.request('/api/v1/auth/login', { method: 'POST', body: {} });

    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get('x-forwarded-for')).toBe(
      '203.0.113.9, 198.51.100.2',
    );
  });

  it('omits X-Forwarded-For when the incoming request has no client address', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 500,
      fetchImpl,
      forwardedFor: async () => undefined,
    });

    await client.request('/api/v1/auth/me', { token: 'server-secret-token' });

    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).has('x-forwarded-for')).toBe(false);
  });

  it.each([
    [
      { 'x-forwarded-for': ' 203.0.113.9, 198.51.100.2 ' },
      '203.0.113.9, 198.51.100.2',
    ],
    [
      { 'x-forwarded-for': '198.51.100.2', 'x-real-ip': '198.51.100.7' },
      '198.51.100.2',
    ],
    [{ 'x-real-ip': '198.51.100.7' }, '198.51.100.7'],
    [{ 'x-forwarded-for': '  ' }, undefined],
    [{}, undefined],
  ])('extracts the client address from %j', (incoming, expected) => {
    expect(clientForwardedFor(new Headers(incoming))).toBe(expected);
  });

  it('aborts an upstream request after the configured timeout', async () => {
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    });
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 5,
      fetchImpl,
    });

    await expect(client.request('/api/v1/auth/me')).rejects.toMatchObject({
      kind: 'timeout',
      retryable: true,
    });
  });

  it('rejects paths outside the explicit backend allowlist', async () => {
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl: vi.fn<typeof fetch>(),
    });
    await expect(
      client.request('https://attacker.example/secrets'),
    ).rejects.toMatchObject({
      kind: 'invalid_request',
    });
  });

  it('allowlists the public current legal documents read (M1.7b2 B1)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/legal/documents/current');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    for (const path of [
      '/api/v1/legal/documents/current?x=1',
      '/api/v1/legal/documents',
      '/api/v1/legal/documents/current/1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('allowlists the learner consent read and accept only (M1.7b2 B2a)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/users/me/consents', { token: 't' });
    await client.request('/api/v1/users/me/consents/accept', {
      token: 't',
      method: 'POST',
      body: { documents: [] },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const path of [
      '/api/v1/users/me/consents?x=1',
      '/api/v1/users/me/consents/accept/1',
      '/api/v1/users/me/consents/withdraw',
      '/api/v1/users/2/consents',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('allowlists the three optional consent routes only (M1.7b2 B3, M7.2)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });
    for (const type of ['analytics', 'marketing', 'pronunciation']) {
      await client.request(`/api/v1/users/me/consents/optional/${type}`, {
        token: 't',
        method: 'PUT',
        body: { granted: true },
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    for (const path of [
      '/api/v1/users/me/consents/optional/terms',
      '/api/v1/users/me/consents/optional/analytics/1',
      '/api/v1/users/me/consents/optional',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('allowlists the learner data export and deletion routes only (M1.7b2 B2b)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/users/me/data-exports', { token: 't' });
    await client.request('/api/v1/users/me/data-exports', {
      token: 't',
      method: 'POST',
    });
    await client.raw('/api/v1/users/me/data-exports/4/download');
    await client.request('/api/v1/users/me/deletion-request', {
      token: 't',
      method: 'POST',
      body: { password: 'x' },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const path of [
      '/api/v1/users/me/data-exports?x=1',
      '/api/v1/users/me/data-exports/4',
      '/api/v1/users/me/data-exports/x/download',
      '/api/v1/users/me/deletion-request/1',
      '/api/v1/users/2/data-exports',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('allowlists only the explicit media read and lifecycle endpoints', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/cms/media?page=1&limit=20');
    await client.request('/api/v1/admin/cms/media/41');
    await client.request('/api/v1/admin/cms/media/41/quarantine', {
      method: 'POST',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await expect(
      client.request('/api/v1/admin/cms/media/41/upload', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
  });

  it('allowlists only the explicit lesson/topic CMS endpoints (M5.1a, F1)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      '/api/v1/admin/cms/lessons?page=1&limit=20&search=chao',
    );
    await client.request('/api/v1/admin/cms/lessons/41');
    await client.request('/api/v1/admin/cms/lessons/41/revisions', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/lessons/41/revisions/7/reviews', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/lessons/41/revisions/7/publish', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/lessons/41/archive', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/topics', { method: 'POST' });
    await client.request('/api/v1/admin/cms/topics/9');
    await client.request('/api/v1/admin/cms/topics/9/revisions', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/topics/9/revisions/3/reviews', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/topics/9/revisions/3/publish', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/topics/9/archive', {
      method: 'POST',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(12);

    for (const path of [
      '/api/v1/admin/cms/lessons/1/../x',
      '/api/v1/admin/cms/lessons/abc',
      '/api/v1/admin/cms/lessons/41/revisions/7/reviews/extra',
      '/api/v1/admin/cms/lessons/41/revisions/abc/publish',
      '/api/v1/admin/cms/topics/9/archive/extra',
      '/api/v1/admin/cms/topics?x=1',
      '/api/v1/admin/cms/lessons/41/archive?x=1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(12);
  });

  it('allowlists only the explicit exercise CMS mutation endpoints (M5.1b1, F2)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      '/api/v1/admin/cms/exercises?lessonId=7&status=draft&page=1&limit=20',
    );
    await client.request('/api/v1/admin/cms/exercises/41');
    await client.request('/api/v1/admin/cms/exercises', { method: 'POST' });
    await client.request('/api/v1/admin/cms/exercises/41/revisions', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/exercises/41/revisions/7/reviews', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/exercises/41/revisions/7/publish', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/exercises/41/archive', {
      method: 'POST',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(7);

    // Không cho biến thể đường dẫn (exercise-imports mở ở M5.1b2, test riêng).
    for (const path of [
      '/api/v1/admin/cms/exercises/41/revisions/7/reviews/extra',
      '/api/v1/admin/cms/exercises/abc/revisions',
      '/api/v1/admin/cms/exercises/41/archive?x=1',
      '/api/v1/admin/cms/exercises/1/../x',
      '/api/v1/admin/cms/exercises/41/revisions/7',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(7);
  });

  it('allowlists only the admin video CMS endpoints (M3.8a Pha B)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });
    for (const path of [
      '/api/v1/admin/cms/videos?page=1&limit=20&reviewState=pending',
      '/api/v1/admin/cms/videos',
      '/api/v1/admin/cms/videos/subtitles/parse',
      '/api/v1/admin/cms/videos/subtitles/preview',
      '/api/v1/admin/cms/videos/subtitles/draft-from-youtube',
      '/api/v1/admin/cms/videos/41',
      '/api/v1/admin/cms/videos/41/revisions',
      '/api/v1/admin/cms/videos/41/archive',
      '/api/v1/admin/cms/videos/41/revisions/7/reviews',
      '/api/v1/admin/cms/videos/41/revisions/7/publish',
    ])
      await client.request(path, { method: 'POST' });
    expect(fetchImpl).toHaveBeenCalledTimes(10);
    for (const path of [
      '/api/v1/admin/cms/videos/subtitles/other',
      '/api/v1/admin/cms/videos/abc',
      '/api/v1/admin/cms/videos/41/archive?x=1',
      '/api/v1/admin/cms/videos/41/revisions/7',
      '/api/v1/admin/cms/videos/1/../x',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(10);
  });

  it('gives one request its own timeout (M3.8d)', async () => {
    vi.useFakeTimers();
    try {
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 5,
        fetchImpl: vi.fn<typeof fetch>(
          (_input, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new DOMException('aborted', 'AbortError')),
              );
            }),
        ),
      });
      let settled = false;
      const pending = client
        .request('/api/v1/admin/cms/videos/subtitles/draft-from-youtube', {
          method: 'POST',
          timeoutMs: 1000,
        })
        .catch((error: unknown) => {
          settled = true;
          return error;
        });
      await vi.advanceTimersByTimeAsync(999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toMatchObject({ kind: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('allowlists only the mistake book reads with known query keys (M3.6)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });
    for (const path of [
      '/api/v1/learning/mistakes',
      '/api/v1/learning/mistakes?page=1&limit=20&status=open&levelCode=HSK3',
      '/api/v1/learning/mistakes?page=1&limit=50&source=lesson&status=open&lessonId=7',
      '/api/v1/learning/mistakes/summary',
      '/api/v1/learning/mistakes/summary?status=open&source=lesson',
    ])
      await client.request(path);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    for (const path of [
      '/api/v1/learning/mistakes?userId=2',
      '/api/v1/learning/mistakes/summary?lessonId=7',
      '/api/v1/learning/mistakes/42',
      '/api/v1/learning/mistakes?status=open&next=/x',
      '/api/v1/learning/mistakes/../x',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('allowlists only the explicit question bank endpoints (M4.1a, TL-88)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      '/api/v1/admin/cms/questions?page=1&limit=20&skill=reading&tag=tu-vung',
    );
    await client.request('/api/v1/admin/cms/questions/counts');
    await client.request('/api/v1/admin/cms/tags?q=gia&limit=50');
    await client.request('/api/v1/admin/cms/questions/41');
    await client.request('/api/v1/admin/cms/questions', { method: 'POST' });
    await client.request('/api/v1/admin/cms/questions/41/revisions', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/questions/41/revisions/7/reviews', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/questions/41/revisions/7/publish', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/questions/41/archive', {
      method: 'POST',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(9);

    // Query string chỉ cho các GET danh sách; mutation và path biến thể bị chặn.
    for (const path of [
      '/api/v1/admin/cms/questions/41?x=1',
      '/api/v1/admin/cms/questions/41/revisions/7/reviews?x=1',
      '/api/v1/admin/cms/questions/abc',
      '/api/v1/admin/cms/questions/1/../x',
      '/api/v1/admin/cms/questions/41/revisions/7',
      '/api/v1/admin/cms/tags/41',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(9);
  });

  it('allowlists only the admin AI runtime, feedback and access endpoints (M7.4d1)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/ai/runtime');
    await client.request('/api/v1/admin/ai/runtime', { method: 'PUT' });
    await client.request('/api/v1/admin/ai/feedback');
    await client.request(
      '/api/v1/admin/ai/feedback?rating=report&cursor=41&limit=20',
    );
    await client.request('/api/v1/admin/users/7/ai-access');
    await client.request('/api/v1/admin/users/7/ai-access', { method: 'PUT' });
    expect(fetchImpl).toHaveBeenCalledTimes(6);

    for (const path of [
      '/api/v1/admin/ai/runtime?x=1',
      '/api/v1/admin/ai/runtime/x',
      '/api/v1/admin/ai',
      '/api/v1/admin/ai/feedback/41',
      '/api/v1/admin/users/abc/ai-access',
      '/api/v1/admin/users/7/ai-access?x=1',
      '/api/v1/admin/users/7/ai-access/x',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });

  it('allowlists only the explicit data-source and exercise-import endpoints (M5.1b2, F2)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/cms/data-sources?page=1&limit=100');
    await client.request('/api/v1/admin/cms/exercise-imports/preview', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/exercise-imports', {
      method: 'POST',
      idempotencyKey: 'import-0001',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);

    for (const path of [
      // Path lân cận: id, đoạn con, path khác hoặc query ở nơi không cho phép.
      '/api/v1/admin/cms/exercise-imports/1',
      '/api/v1/admin/cms/exercise-imports/preview/1',
      '/api/v1/admin/cms/exercise-imports?x=1',
      '/api/v1/admin/cms/data-sources/1',
      '/api/v1/admin/cms/data-source',
      '/api/v1/admin/cms/exercise-imports/../exercises',
      '/api/v1/admin/cms/exercises/imports',
      '/api/v1/admin/exercise-imports',
    ]) {
      await expect(
        client.request(path, { method: 'POST' }),
      ).rejects.toMatchObject({ kind: 'invalid_request' });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('allowlists only the two question-import endpoints (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/cms/question-imports/preview', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/question-imports', {
      method: 'POST',
      idempotencyKey: 'import-0001',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/question-imports/preview',
    );
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/question-imports',
    );

    for (const path of [
      '/api/v1/admin/cms/question-imports/1',
      '/api/v1/admin/cms/question-imports/preview/1',
      '/api/v1/admin/cms/question-imports?x=1',
      '/api/v1/admin/cms/question-imports/preview?x=1',
      '/api/v1/admin/cms/question-imports/../questions',
      '/api/v1/admin/cms/questions/imports',
      '/api/v1/admin/question-imports',
      '/api/v1/admin/cms/question-imports/',
    ]) {
      await expect(
        client.request(path, { method: 'POST' }),
      ).rejects.toMatchObject({ kind: 'invalid_request' });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('allowlists only the two word-import endpoints (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/cms/word-imports/preview', {
      method: 'POST',
    });
    await client.request('/api/v1/admin/cms/word-imports', {
      method: 'POST',
      idempotencyKey: 'import-0001',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/word-imports/preview',
    );
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/word-imports',
    );

    for (const path of [
      '/api/v1/admin/cms/word-imports/1',
      '/api/v1/admin/cms/word-imports/preview/1',
      '/api/v1/admin/cms/word-imports?x=1',
      '/api/v1/admin/cms/word-imports/preview?x=1',
      '/api/v1/admin/cms/word-imports/../words',
      '/api/v1/admin/cms/words/imports',
      '/api/v1/admin/word-imports',
      '/api/v1/admin/cms/word-imports/',
    ]) {
      await expect(
        client.request(path, { method: 'POST' }),
      ).rejects.toMatchObject({ kind: 'invalid_request' });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps only the filtered error details of a backend 422 envelope (M5.1b1, F1)', async () => {
    const longPath = `content.${'x'.repeat(210)}`;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          success: false,
          error: {
            code: 'invalid_token_set',
            message: 'LessonExercise validation failed at answer.tokenIds.',
            details: {
              path: 'answer.tokenIds',
              errors: [
                { rowNumber: 3, code: 'missing_field', path: 'answer' },
                { rowNumber: '3', code: 'bad_row', path: 'answer' },
                { rowNumber: 4, code: 'x'.repeat(65), path: 'answer' },
                { rowNumber: 5, code: 'ok', path: longPath },
                { rowNumber: 6, code: 'valid', path: 'content.options[0]' },
                '{not object}',
              ],
              sql: 'SELECT answer FROM LessonExercise',
              authorId: 7,
              stack: 'secret stack',
            },
          },
        },
        { status: 422 },
      ),
    );
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const error = await client
      .request('/api/v1/admin/cms/exercises', { method: 'POST', body: {} })
      .catch((thrown: unknown) => thrown as BackendRequestError);

    expect(error).toMatchObject({
      status: 422,
      kind: 'validation',
      code: 'invalid_token_set',
      details: {
        path: 'answer.tokenIds',
        errors: [
          { rowNumber: 3, code: 'missing_field', path: 'answer' },
          { rowNumber: 6, code: 'valid', path: 'content.options[0]' },
        ],
      },
    });
    const serialized = JSON.stringify(error);
    expect(serialized).not.toContain('SELECT answer');
    expect(serialized).not.toContain('secret stack');
    expect(serialized).not.toContain('bad_row');
  });

  it('allowlists auth refresh and logout endpoints, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: 'dummy' },
    });
    await client.request('/api/v1/auth/logout', {
      method: 'POST',
      token: 'dummy-token',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    await expect(
      client.request('/api/v1/auth/refresh/x', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
    await expect(
      client.request('/api/v1/auth/logout?x=1', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
    await expect(
      client.request('/api/v1/auth/refreshx', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
  });

  it('allowlists password reset and email verification, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });
    const paths = [
      '/api/v1/auth/password-reset/request',
      '/api/v1/auth/password-reset/confirm',
      '/api/v1/auth/email-verification/request',
      '/api/v1/auth/email-verification/confirm',
      '/api/v1/reminders/opt-out',
    ];

    for (const path of paths) {
      await client.request(path, { method: 'POST', body: {} });
    }
    expect(
      fetchImpl.mock.calls.map(([url]) => new URL(String(url)).pathname),
    ).toEqual(paths);

    for (const path of paths) {
      for (const variant of [`${path}?x=1`, `${path}/x`]) {
        await expect(
          client.request(variant, { method: 'POST' }),
        ).rejects.toMatchObject({ kind: 'invalid_request' });
      }
    }
    expect(fetchImpl).toHaveBeenCalledTimes(paths.length);
  });

  it('resolves a 204 response without a body', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await expect(
      client.request('/api/v1/auth/password-reset/request', {
        method: 'POST',
        body: { email: 'a@b.test' },
      }),
    ).resolves.toBeNull();
  });

  it('allowlists auth register endpoint, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'user@example.test', password: 'password123' },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await expect(
      client.request('/api/v1/auth/register/x', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
    await expect(
      client.request('/api/v1/auth/register?x=1', { method: 'POST' }),
    ).rejects.toMatchObject({ kind: 'invalid_request' });
  });

  it('allowlists onboarding and learning endpoints, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/levels');
    await client.request('/api/v1/onboarding/status');
    await client.request('/api/v1/onboarding/goals', {
      method: 'POST',
      body: {},
    });
    await client.request('/api/v1/onboarding/goals/current');
    // Missing until GĐ4-CLOSE FIX1: "Nhắc học" of Hồ sơ never reached the backend.
    await client.request('/api/v1/onboarding/goals/current/reminder', {
      method: 'PUT',
      body: { reminderEnabled: false },
    });
    await client.request('/api/v1/onboarding/levels');
    await client.request('/api/v1/learning-plans', { method: 'POST' });
    await client.request('/api/v1/learning/home');
    await client.request('/api/v1/learning/path');
    await client.request('/api/v1/learning/lessons/12/activity');
    // M2.5f: the vocabulary and grammar pages read the lesson's words.
    await client.request('/api/v1/learning/lessons/12');
    expect(fetchImpl).toHaveBeenCalledTimes(11);

    for (const path of [
      '/api/v1/levels',
      '/api/v1/onboarding/levels',
      '/api/v1/onboarding/goals/current/reminder',
      '/api/v1/onboarding/status',
      '/api/v1/onboarding/goals',
      '/api/v1/onboarding/goals/current',
      '/api/v1/learning-plans',
      '/api/v1/learning/home',
      '/api/v1/learning/path',
      '/api/v1/learning/lessons/12/activity',
      '/api/v1/learning/lessons/12',
    ]) {
      await expect(client.request(`${path}/x`)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
      await expect(client.request(`${path}?x=1`)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    for (const path of [
      '/api/v1/learning/lessons/abc/activity',
      '/api/v1/learning/lessons//activity',
      '/api/v1/learning/lessons/abc',
      '/api/v1/learning/lessons/',
      '/api/v1/learning/lessons/-1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
  });

  it('allowlists lesson start and exercise attempts, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/learning/lessons/12/start', {
      method: 'POST',
      body: {},
    });
    await client.request('/api/v1/learning/exercises/34/attempts', {
      method: 'POST',
      body: { answer: { optionId: 'a' } },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    for (const path of [
      '/api/v1/learning/lessons/-1/start',
      '/api/v1/learning/lessons/12/start?x=1',
      '/api/v1/learning/lessons/12/start/',
      '/api/v1/learning/lessons/../start',
      '/api/v1/learning/lessons/12/../start',
      '/api/v1/learning/lessons/abc/start',
      '/api/v1/learning/exercises/-1/attempts',
      '/api/v1/learning/exercises/34/attempts?x=1',
      '/api/v1/learning/exercises/34/attempts/',
      '/api/v1/learning/exercises/../attempts',
      '/api/v1/learning/exercises/34/../attempts',
      '/api/v1/learning/exercises//attempts',
      '/api/v1/learning/exercises/34',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('allowlists lesson/topic complete and lesson progress, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    for (const path of [
      '/api/v1/learning/lessons/12/complete',
      '/api/v1/learning/topics/7/start',
      '/api/v1/learning/topics/7/complete',
    ]) {
      await client.request(path, { method: 'POST', body: {} });
    }
    await client.request('/api/v1/progress/lessons/12');
    expect(fetchImpl).toHaveBeenCalledTimes(4);

    for (const path of [
      '/api/v1/learning/lessons/12/complete?x=1',
      '/api/v1/learning/lessons/12/complete/',
      '/api/v1/learning/lessons/../complete',
      '/api/v1/learning/topics/-1/complete',
      '/api/v1/learning/topics/7/attempts',
      '/api/v1/learning/topics/7',
      '/api/v1/progress/lessons',
      '/api/v1/progress/lessons/12/x',
      '/api/v1/progress/lessons/abc',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('sends the idempotency key header only when given', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/learning/lessons/12/start', {
      method: 'POST',
      body: {},
      idempotencyKey: 'lesson-start-12',
    });
    await client.request('/api/v1/learning/path');

    const [, first] = fetchImpl.mock.calls[0] ?? [];
    const [, second] = fetchImpl.mock.calls[1] ?? [];
    expect(new Headers(first?.headers).get('idempotency-key')).toBe(
      'lesson-start-12',
    );
    expect(new Headers(second?.headers).has('idempotency-key')).toBe(false);
  });
  it('allowlists dictionary search, word and save, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      `/api/v1/dictionary?query=${encodeURIComponent('学习')}`,
      { token: 't' },
    );
    await client.request('/api/v1/dictionary/words/12', { token: 't' });
    await client.request('/api/v1/dictionary/words/12/save', { token: 't' });
    for (const path of [
      '/api/v1/dictionary',
      '/api/v1/dictionary?query=a&x=1',
      '/api/v1/dictionary/words/abc',
      '/api/v1/dictionary/words/1/savex',
      '/api/v1/dictionary/words/1/save?x=1',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('allowlists the Sổ từ list with its query, rejecting path variants (Q481)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/dictionary/saved-words', { token: 't' });
    await client.request(
      '/api/v1/dictionary/saved-words?page=2&limit=20&levelCode=HSK1&q=xue',
      { token: 't' },
    );
    for (const path of [
      '/api/v1/dictionary/saved-words/1',
      '/api/v1/dictionary/saved-wordsx',
      '/api/v1/dictionary/saved-words?q=a#top',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('allowlists the dictionary translation with exactly one query parameter (Q569)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/dictionary/translate?query=Binance%20e2e');
    for (const path of [
      '/api/v1/dictionary/translate',
      '/api/v1/dictionary/translate?query=',
      '/api/v1/dictionary/translate?query=a&x=1',
      '/api/v1/dictionary/translate?query=a#top',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('allowlists character strokes with exactly one hanzi parameter', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      '/api/v1/dictionary/characters/strokes?hanzi=%E6%88%91%E4%BB%AC',
    );
    // M3.4d: one encoded character, also outside the BMP.
    await client.request('/api/v1/dictionary/characters/%E5%AD%A6');
    await client.request('/api/v1/dictionary/characters/%F0%A0%80%80');
    for (const path of [
      '/api/v1/dictionary/characters/%E5%AD%A6%E4%B9%A0',
      '/api/v1/dictionary/characters/%E5%AD%A6?x=1',
      '/api/v1/dictionary/characters/abc',
      '/api/v1/dictionary/characters/..',
      '/api/v1/dictionary/characters/strokes',
      '/api/v1/dictionary/characters/strokes?hanzi=%E6%88%91&x=1',
      '/api/v1/dictionary/characters/strokes?hanzi=%E6%88%91#top',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('sends DELETE with the token and no body', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/dictionary/words/12/save', {
      token: 't',
      method: 'DELETE',
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      'http://backend.example.test/api/v1/dictionary/words/12/save',
    );
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe('Bearer t');
    expect(headers.has('content-type')).toBe(false);
    expect(headers.has('idempotency-key')).toBe(false);
  });

  it('allowlists media access and content, rejecting path variants', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/media/7/access', { token: 't' });
    await client.raw('/api/v1/media/7/content');
    for (const path of [
      '/api/v1/media/7/access/x',
      '/api/v1/media/abc/content',
      '/api/v1/media/7/content?expires=1',
      '/api/v1/media/7',
    ]) {
      await expect(client.raw(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('raw returns any status unread and sends no token', async () => {
    const upstream = new Response('nope', { status: 403 });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream);
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
      requestIdFactory: () => 'request-raw',
      forwardedFor: async () => '203.0.113.9',
    });

    const response = await client.raw('/api/v1/media/7/content', {
      search: new URLSearchParams([
        ['expires', '1'],
        ['signature', 'a'.repeat(64)],
      ]),
      headers: { range: 'bytes=0-1' },
    });

    expect(response).toBe(upstream);
    expect(response.bodyUsed).toBe(false);
    const [input, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(input)).toBe(
      `http://backend.example.test/api/v1/media/7/content?expires=1&signature=${'a'.repeat(64)}`,
    );
    const headers = new Headers(init?.headers);
    expect(headers.get('range')).toBe('bytes=0-1');
    expect(headers.get('x-request-id')).toBe('request-raw');
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(headers.has('authorization')).toBe(false);
    expect(headers.has('cookie')).toBe(false);
  });

  it('raw times out waiting for headers, not while the body streams', async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const hanging = vi.fn<typeof fetch>((_input, init) => {
        signal = init?.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        });
      });
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 100,
        fetchImpl: hanging,
      });
      const pending = client.raw('/api/v1/media/7/content');
      const assertion = expect(pending).rejects.toMatchObject({
        kind: 'timeout',
        status: 503,
      });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await assertion;

      let bodySignal: AbortSignal | undefined;
      const answering = vi.fn<typeof fetch>((_input, init) => {
        bodySignal = init?.signal ?? undefined;
        return Promise.resolve(new Response('bytes'));
      });
      const streaming = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 100,
        fetchImpl: answering,
      });
      await streaming.raw('/api/v1/media/7/content');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(bodySignal?.aborted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('allowlists only the learner AI chat routes (M7.4d2, B1 writes)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    for (const path of [
      '/api/v1/ai/status',
      '/api/v1/ai/conversations',
      '/api/v1/ai/conversations?cursor=41&limit=20',
      '/api/v1/ai/conversations/7/messages',
      '/api/v1/ai/conversations/7/messages?order=desc&cursor=9&limit=20',
      '/api/v1/ai/chat',
      '/api/v1/ai/conversations/7',
      '/api/v1/ai/messages/1/feedback',
      '/api/v1/ai/settings',
    ]) {
      await client.request(path, { token: 't' });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(9);

    for (const path of [
      '/api/v1/ai/status?x=1',
      '/api/v1/ai/chat?x=1',
      '/api/v1/ai/conversations/abc/messages',
      '/api/v1/ai/conversations/0/messages',
      '/api/v1/ai/conversations/7/messages/1',
      '/api/v1/ai/conversations/0',
      '/api/v1/ai/conversations/07',
      '/api/v1/ai/conversations/7?x=1',
      '/api/v1/ai/conversations/7/',
      '/api/v1/ai/messages/0/feedback',
      '/api/v1/ai/messages/abc/feedback',
      '/api/v1/ai/messages/1/feedback?x=1',
      '/api/v1/ai/messages/1',
      '/api/v1/ai/messages/1/feedbacks',
      '/api/v1/ai/settings?x=1',
      '/api/v1/ai/settings/1',
      '/api/v1/ai',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(9);
  });

  describe('postStream (M7.4d2)', () => {
    const body = { clientEventId: 'e', message: 'hi' };

    function hangingFetch() {
      const calls: AbortSignal[] = [];
      const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
        if (init?.signal) calls.push(init.signal);
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        });
      });
      return { fetchImpl, calls };
    }

    it('refuses a path outside the allowlist without fetching', async () => {
      const fetchImpl = vi.fn<typeof fetch>();
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 100,
        fetchImpl,
      });
      await expect(
        client.postStream('/api/v1/ai/messages/1', { token: 't', body }),
      ).rejects.toMatchObject({ kind: 'invalid_request' });
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('posts JSON for an event stream with token, request id and forwarded-for, body unread', async () => {
      const upstream = new Response('event: meta\n\n');
      const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream);
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 100,
        fetchImpl,
        requestIdFactory: () => 'request-stream',
        forwardedFor: async () => '203.0.113.9',
      });

      const response = await client.postStream('/api/v1/ai/chat', {
        token: 'secret-token',
        body,
      });

      expect(response).toBe(upstream);
      expect(response.bodyUsed).toBe(false);
      const [url, init] = fetchImpl.mock.calls[0] ?? [];
      expect(String(url)).toBe('http://backend.example.test/api/v1/ai/chat');
      expect(init?.method).toBe('POST');
      expect(init?.body).toBe(JSON.stringify(body));
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer secret-token');
      expect(headers.get('accept')).toBe('text/event-stream');
      expect(headers.get('content-type')).toBe('application/json');
      expect(headers.get('x-request-id')).toBe('request-stream');
      expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    });

    it('aborts the backend fetch when the caller signal fires', async () => {
      const { fetchImpl, calls } = hangingFetch();
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 100,
        fetchImpl,
      });
      const caller = new AbortController();
      const pending = client.postStream('/api/v1/ai/chat', {
        token: 't',
        body,
        signal: caller.signal,
      });
      const assertion =
        expect(pending).rejects.toBeInstanceOf(BackendRequestError);
      await vi.waitFor(() => expect(calls).toHaveLength(1));
      caller.abort();
      await assertion;
      expect(calls[0]?.aborted).toBe(true);
    });

    it('times out only while waiting for headers', async () => {
      vi.useFakeTimers();
      try {
        const { fetchImpl, calls } = hangingFetch();
        const client = createBackendClient({
          baseUrl: 'http://backend.example.test',
          timeoutMs: 100,
          fetchImpl,
        });
        const pending = client.postStream('/api/v1/ai/chat', {
          token: 't',
          body,
        });
        const assertion = expect(pending).rejects.toMatchObject({
          kind: 'timeout',
          status: 503,
        });
        await vi.advanceTimersByTimeAsync(CHAT_STREAM_HEADERS_TIMEOUT_MS - 1);
        expect(calls[0]?.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await assertion;
        expect(CHAT_STREAM_HEADERS_TIMEOUT_MS).toBeGreaterThanOrEqual(70_000);

        let bodySignal: AbortSignal | undefined;
        const answering = createBackendClient({
          baseUrl: 'http://backend.example.test',
          timeoutMs: 100,
          fetchImpl: vi.fn<typeof fetch>((_input, init) => {
            bodySignal = init?.signal ?? undefined;
            return Promise.resolve(new Response('event: meta\n\n'));
          }),
        });
        await answering.postStream('/api/v1/ai/chat', { token: 't', body });
        await vi.advanceTimersByTimeAsync(CHAT_STREAM_HEADERS_TIMEOUT_MS * 3);
        expect(bodySignal?.aborted).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('upload (M5.2a, TL-40)', () => {
    const options = {
      token: 'server-secret-token',
      idempotencyKey: '8f6c1d4e-2b7a-4c39-9e51-0a3f6b2d7c18',
      contentType: 'multipart/form-data; boundary=----hsk',
      body: new Uint8Array([1, 2, 3]).buffer,
    };

    it('posts the raw multipart bytes with only bearer, content-type and key', async () => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ success: true }, { status: 201 }));
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 5,
        fetchImpl,
        requestIdFactory: () => 'request-1',
      });

      await client.upload(
        '/api/v1/admin/cms/media/ingestions?dataSourceId=12',
        options,
      );

      const [url, init] = fetchImpl.mock.calls[0] ?? [];
      expect(String(url)).toBe(
        'http://backend.example.test/api/v1/admin/cms/media/ingestions?dataSourceId=12',
      );
      expect(init?.method).toBe('POST');
      expect(init?.body).toBe(options.body);
      expect([...new Headers(init?.headers).keys()].sort()).toEqual([
        'accept',
        'authorization',
        'content-type',
        'idempotency-key',
        'x-request-id',
      ]);
      expect(new Headers(init?.headers).get('content-type')).toBe(
        options.contentType,
      );
    });

    it('sends a recording without a key, within its own timeout (M7.2 1b)', async () => {
      vi.useFakeTimers();
      try {
        const fetchImpl = vi.fn<typeof fetch>(
          (_input, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new DOMException('aborted', 'AbortError')),
              );
            }),
        );
        const client = createBackendClient({
          baseUrl: 'http://backend.example.test',
          timeoutMs: 5,
          fetchImpl,
        });
        const pending = client
          .upload('/api/v1/pronunciation/assessments', {
            token: options.token,
            contentType: options.contentType,
            body: options.body,
            timeoutMs: 15_000,
          })
          .catch((error: unknown) => error);
        await vi.advanceTimersByTimeAsync(15_000);
        const error = await pending;
        expect(error).toMatchObject({ status: 503, kind: 'timeout' });
        expect(error).not.toMatchObject({ code: 'MEDIA_UPLOAD_BFF_TIMEOUT' });
        const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
        expect(headers.has('idempotency-key')).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('allowlists only ingestions with a numeric dataSourceId', async () => {
      const fetchImpl = vi.fn<typeof fetch>();
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 5,
        fetchImpl,
      });
      for (const path of [
        '/api/v1/admin/cms/media/ingestions',
        '/api/v1/admin/cms/media/ingestions?dataSourceId=1&x=1',
        '/api/v1/admin/cms/media/ingestions?dataSourceId=abc',
      ]) {
        await expect(client.upload(path, options)).rejects.toMatchObject({
          kind: 'invalid_request',
        });
      }
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('allowlists the ingestion list (page, limit) and numeric cleanup only (TL-49)', async () => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockImplementation(async () => Response.json({ success: true }));
      const client = createBackendClient({
        baseUrl: 'http://backend.example.test',
        timeoutMs: 500,
        fetchImpl,
      });
      await client.request(
        '/api/v1/admin/cms/media/ingestions?page=2&limit=20',
      );
      await client.request('/api/v1/admin/cms/media/ingestions/41/cleanup', {
        method: 'POST',
      });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      for (const path of [
        '/api/v1/admin/cms/media/ingestions?limit=20&page=2',
        '/api/v1/admin/cms/media/ingestions?page=2&limit=20&x=1',
        '/api/v1/admin/cms/media/ingestions?page=a&limit=20',
        '/api/v1/admin/cms/media/ingestions/abc/cleanup',
        '/api/v1/admin/cms/media/ingestions/41/cleanup/x',
      ]) {
        await expect(client.request(path)).rejects.toMatchObject({
          kind: 'invalid_request',
        });
      }
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('waits MEDIA_UPLOAD_BFF_TIMEOUT_MS (≥ backend 120 s), then 503 with its own code', async () => {
      vi.useFakeTimers();
      try {
        const fetchImpl = vi.fn<typeof fetch>(
          (_input, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new DOMException('aborted', 'AbortError')),
              );
            }),
        );
        const client = createBackendClient({
          baseUrl: 'http://backend.example.test',
          timeoutMs: 5,
          fetchImpl,
        });
        let settled = false;
        const pending = client
          .upload('/api/v1/admin/cms/media/ingestions?dataSourceId=12', options)
          .catch((error: unknown) => {
            settled = true;
            return error;
          });

        expect(MEDIA_UPLOAD_BFF_TIMEOUT_MS).toBe(125_000);
        await vi.advanceTimersByTimeAsync(120_000);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(5_000);
        await expect(pending).resolves.toMatchObject({
          status: 503,
          kind: 'timeout',
          code: 'MEDIA_UPLOAD_BFF_TIMEOUT',
        });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('allowlists the four exam attempt routes and rejects path variants (M4.2b, TL-134)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request(
      '/api/v1/exam/attempts?page=1&limit=20&levelCode=HSK3',
      {
        token: 't',
      },
    );
    await client.request('/api/v1/exam/attempts/41', { token: 't' });
    await client.request('/api/v1/exam/attempts/41/media-grants', {
      token: 't',
    });
    await client.request('/api/v1/exam/attempts/41/answers', {
      token: 't',
      method: 'PUT',
      body: { items: [] },
    });
    await client.request('/api/v1/exam/attempts/41/answers/q12', {
      token: 't',
      method: 'PUT',
      body: {},
    });
    await client.request('/api/v1/exam/attempts/41/submit', {
      token: 't',
      method: 'POST',
      body: { idempotencyKey: 'key' },
    });
    // M4.3 Pha B (TL-171): the result read is server-only, no query string.
    await client.request('/api/v1/exam/attempts/41/result', { token: 't' });
    // M4.5 B2b: the review read follows the same rule.
    await client.request('/api/v1/exam/attempts/41/review', { token: 't' });

    for (const path of [
      '/api/v1/exam/attempts/41?x=1',
      '/api/v1/exam/attempts/41/x',
      '/api/v1/exam/attempts/41/answers/x1',
      '/api/v1/exam/attempts/41/answers/q12/x',
      '/api/v1/exam/attempts/41/media-grants?x=1',
      '/api/v1/exam/attempts/41/submit?x=1',
      '/api/v1/exam/attempts/41/submit/x',
      '/api/v1/exam/attempts/41/result?x=1',
      '/api/v1/exam/attempts/41/result/x',
      '/api/v1/exam/attempts/41/review?x=1',
      '/api/v1/exam/attempts/41/review/x',
      '/api/v1/exam/attempts/41/reviews',
      '/api/v1/exam/attempts/abc/review',
      '/api/v1/exam/attempts/abc',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(8);
  });

  it('allowlists the learner exam list with a filtered query string (M4.5 B1)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/exam/tests?levelCode=HSK3');
    await client.request(
      '/api/v1/exam/tests?levelCode=HSK7_9&skill=reading&sort=score&page=2&limit=20',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    for (const path of [
      '/api/v1/exam/tests/',
      '/api/v1/exam/tests/abc',
      '/api/v1/exam/tests?x=1#fragment',
      '/api/v1/exam/testsx',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('allowlists exam generation without opening other admin test paths (Q357)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/admin/cms/tests/generate', {
      method: 'POST',
      body: { blueprintCode: 'hsk1-reading', includeDraft: false },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    for (const path of [
      '/api/v1/admin/cms/tests/generate/',
      '/api/v1/admin/cms/tests/generatex',
      '/api/v1/admin/cms/tests/generate?x=1',
    ]) {
      await expect(client.request(path)).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('allowlists admin user mutations including deletion-request (M1.7d)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    for (const path of [
      '/api/v1/admin/users/7/role',
      '/api/v1/admin/users/7/suspend',
      '/api/v1/admin/users/7/unsuspend',
      '/api/v1/admin/users/7/deletion-request',
    ]) {
      await client.request(path, { method: 'POST', body: {} });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(4);

    for (const path of [
      '/api/v1/admin/users/abc/deletion-request',
      '/api/v1/admin/users/1/deletion-request/x',
      '/api/v1/admin/users/1/deletion-request?x=1',
      '/api/v1/admin/users/1/deletion-requests',
    ]) {
      await expect(
        client.request(path, { method: 'POST', body: {} }),
      ).rejects.toMatchObject({ kind: 'invalid_request' });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
  it('allowlists the six review routes and rejects path variants (M3.3a Q258, M3.3b Q268)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/review/queue', { token: 't' });
    await client.request('/api/v1/review/queue?limit=20', { token: 't' });
    await client.request('/api/v1/review/sessions', {
      token: 't',
      method: 'POST',
      body: {},
      idempotencyKey: 'key-12345',
    });
    await client.request('/api/v1/review/sessions/current', { token: 't' });
    await client.request('/api/v1/review/overview', { token: 't' });
    await client.request('/api/v1/review/preferences', { token: 't' });
    await client.request('/api/v1/review/preferences', {
      token: 't',
      method: 'PUT',
      body: { dailyCardLimit: 20, levelCodes: [] },
    });
    await client.request('/api/v1/review/sessions/41/reviews', {
      token: 't',
      method: 'POST',
      body: { cardId: 7, grade: 'good' },
      idempotencyKey: 'key-12345',
    });
    await client.request('/api/v1/review/sessions/41/complete', {
      token: 't',
      method: 'POST',
    });

    for (const path of [
      '/api/v1/review/queue?limit=20&x=1',
      '/api/v1/review/queue?x=1',
      '/api/v1/review/queue/x',
      '/api/v1/review/sessions?x=1',
      '/api/v1/review/sessions/current?x=1',
      '/api/v1/review/sessions/abc/reviews',
      '/api/v1/review/sessions/41',
      '/api/v1/review/sessions/41/reviews?x=1',
      '/api/v1/review/sessions/41/reviews/x',
      '/api/v1/review/sessions/41/complete/x',
      '/api/v1/review/overview?x=1',
      '/api/v1/review/overview/x',
      '/api/v1/review/preferences?x=1',
      '/api/v1/review/preferences/x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(9);
  });

  it('allowlists the five course routes and rejects path variants (ADR-009 C3b-UI, A.7c)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    await client.request('/api/v1/learning/courses', { token: 't' });
    await client.request('/api/v1/learning/courses/HSK2_TEXTBOOK', {
      token: 't',
    });
    await client.request('/api/v1/learning/courses/HSK3_TOPIC/enrollment', {
      token: 't',
      method: 'POST',
    });
    await client.request('/api/v1/learning/courses/HSK3_TOPIC/enrollment', {
      token: 't',
      method: 'DELETE',
    });
    await client.request('/api/v1/learning/current-course', {
      token: 't',
      method: 'PUT',
      body: { courseCode: 'HSK3_TOPIC' },
    });

    for (const path of [
      '/api/v1/learning/courses?x=1',
      '/api/v1/learning/courses/',
      '/api/v1/learning/courses/hsk3_topic',
      '/api/v1/learning/courses/AB',
      '/api/v1/learning/courses/HSK3_TOPIC?x=1',
      '/api/v1/learning/courses/HSK3_TOPIC/x',
      '/api/v1/learning/courses/HSK3_TOPIC/enrollment/x',
      '/api/v1/learning/courses/../admin',
      '/api/v1/learning/current-course?x=1',
      '/api/v1/learning/current-course/x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('allowlists the Level and Story CMS routes and rejects path variants (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const allowed: Array<[string, 'GET' | 'POST' | 'PATCH']> = [
      ['/api/v1/admin/cms/levels', 'GET'],
      ['/api/v1/admin/cms/levels/3', 'PATCH'],
      ['/api/v1/admin/cms/levels/3/publish', 'POST'],
      ['/api/v1/admin/cms/levels/3/archive', 'POST'],
      ['/api/v1/admin/cms/stories?page=1&limit=20&q=abc', 'GET'],
      ['/api/v1/admin/cms/stories/9', 'GET'],
      ['/api/v1/admin/cms/stories', 'POST'],
      ['/api/v1/admin/cms/stories/9/revisions', 'POST'],
      ['/api/v1/admin/cms/stories/9/revisions/4/reviews', 'POST'],
      ['/api/v1/admin/cms/stories/9/revisions/4/publish', 'POST'],
      ['/api/v1/admin/cms/stories/9/archive', 'POST'],
    ];
    for (const [path, method] of allowed) {
      await client.request(path, { token: 't', method });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/levels/3',
    );

    for (const path of [
      '/api/v1/admin/cms/levels?x=1',
      '/api/v1/admin/cms/levels/',
      '/api/v1/admin/cms/levels/abc',
      '/api/v1/admin/cms/levels/3/delete',
      '/api/v1/admin/cms/levels/3/publish/x',
      '/api/v1/admin/cms/stories/',
      '/api/v1/admin/cms/stories/abc',
      '/api/v1/admin/cms/stories/9/revisions/4',
      '/api/v1/admin/cms/stories/9/revisions/4/approve',
      '/api/v1/admin/cms/stories/9/delete',
      '/api/v1/admin/cms/stories#x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
  });
  it('allowlists the Word CMS routes and rejects path variants (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const allowed: Array<[string, 'GET' | 'POST']> = [
      [
        '/api/v1/admin/cms/words?page=1&limit=20&q=%E5%AD%A6&hasMeaningVi=false',
        'GET',
      ],
      ['/api/v1/admin/cms/words/4', 'GET'],
      ['/api/v1/admin/cms/words', 'POST'],
      ['/api/v1/admin/cms/words/4/revisions', 'POST'],
      ['/api/v1/admin/cms/words/4/revisions/5/reviews', 'POST'],
      ['/api/v1/admin/cms/words/4/revisions/5/publish', 'POST'],
      ['/api/v1/admin/cms/words/4/archive', 'POST'],
    ];
    for (const [path, method] of allowed) {
      await client.request(path, { token: 't', method });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/words/4',
    );

    for (const path of [
      '/api/v1/admin/cms/words/',
      '/api/v1/admin/cms/words/abc',
      '/api/v1/admin/cms/words/4?x=1',
      '/api/v1/admin/cms/words/4/revisions/5',
      '/api/v1/admin/cms/words/4/revisions/5/approve',
      '/api/v1/admin/cms/words/4/meanings',
      '/api/v1/admin/cms/words/4/delete',
      '/api/v1/admin/cms/words#x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
  });

  it('allowlists the meaning batch routes and rejects path variants (M1.2a)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const allowed: Array<[string, 'GET' | 'POST']> = [
      ['/api/v1/admin/cms/meaning-batches?page=2&limit=20&status=ready', 'GET'],
      ['/api/v1/admin/cms/meaning-batches', 'POST'],
      ['/api/v1/admin/cms/meaning-batches/7', 'GET'],
      ['/api/v1/admin/cms/meaning-batches/7/approve', 'POST'],
      ['/api/v1/admin/cms/meaning-batches/7/reject', 'POST'],
      ['/api/v1/admin/cms/meaning-batches/rollback', 'POST'],
    ];
    for (const [path, method] of allowed) {
      await client.request(path, {
        token: 't',
        method,
        idempotencyKey: 'key-12345678',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
    expect(String(fetchImpl.mock.calls[2]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/meaning-batches/7',
    );
    expect(
      new Headers(fetchImpl.mock.calls[1]?.[1]?.headers).get('idempotency-key'),
    ).toBe('key-12345678');

    for (const path of [
      '/api/v1/admin/cms/meaning-batches/',
      '/api/v1/admin/cms/meaning-batches/abc',
      '/api/v1/admin/cms/meaning-batches/7?x=1',
      '/api/v1/admin/cms/meaning-batches/7/delete',
      '/api/v1/admin/cms/meaning-batches/7/approve/x',
      '/api/v1/admin/cms/meaning-batches/rollback?x=1',
      '/api/v1/admin/cms/meaning-batches/7/rollback',
      '/api/v1/admin/cms/meaning-batches#x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
  });

  it('allowlists the scheduled publish routes and rejects path variants (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const allowed: Array<[string, 'GET' | 'POST' | 'PATCH']> = [
      [
        '/api/v1/admin/cms/scheduled-publishes?entityType=story&entityId=4&status=pending',
        'GET',
      ],
      ['/api/v1/admin/cms/scheduled-publishes', 'POST'],
      ['/api/v1/admin/cms/scheduled-publishes/7', 'PATCH'],
      ['/api/v1/admin/cms/scheduled-publishes/7/cancel', 'POST'],
    ];
    for (const [path, method] of allowed) {
      await client.request(path, { token: 't', method });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
    expect(String(fetchImpl.mock.calls[3]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/scheduled-publishes/7/cancel',
    );
    expect(fetchImpl.mock.calls[2]?.[1]?.method).toBe('PATCH');

    for (const path of [
      '/api/v1/admin/cms/scheduled-publishes/',
      '/api/v1/admin/cms/scheduled-publishes/abc',
      '/api/v1/admin/cms/scheduled-publishes/7?x=1',
      '/api/v1/admin/cms/scheduled-publishes/7/cancel?x=1',
      '/api/v1/admin/cms/scheduled-publishes/7/publish',
      '/api/v1/admin/cms/scheduled-publishes/7/cancel/x',
      '/api/v1/admin/cms/scheduled-publishes/cancel',
      '/api/v1/admin/cms/scheduled-publishes#x',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
  });

  it('allowlists the Course CMS routes and rejects path variants (M5.4)', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ success: true }));
    const client = createBackendClient({
      baseUrl: 'http://backend.example.test',
      timeoutMs: 100,
      fetchImpl,
    });

    const allowed: Array<[string, 'GET' | 'POST' | 'PATCH']> = [
      ['/api/v1/admin/cms/courses?page=1&limit=20&kind=topic', 'GET'],
      ['/api/v1/admin/cms/courses', 'POST'],
      ['/api/v1/admin/cms/courses/5', 'GET'],
      ['/api/v1/admin/cms/courses/5', 'PATCH'],
      ['/api/v1/admin/cms/courses/5/publish', 'POST'],
      ['/api/v1/admin/cms/courses/5/archive', 'POST'],
      ['/api/v1/admin/cms/course-units', 'POST'],
      ['/api/v1/admin/cms/course-units/7', 'PATCH'],
      ['/api/v1/admin/cms/course-units/7/publish', 'POST'],
      ['/api/v1/admin/cms/course-units/7/archive', 'POST'],
      ['/api/v1/admin/cms/course-units/7/lessons', 'POST'],
      ['/api/v1/admin/cms/lessons?page=1&limit=20&courseUnitId=7', 'GET'],
    ];
    for (const [path, method] of allowed) {
      await client.request(path, { token: 't', method });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
    expect(String(fetchImpl.mock.calls[3]?.[0])).toBe(
      'http://backend.example.test/api/v1/admin/cms/courses/5',
    );

    for (const path of [
      '/api/v1/admin/cms/courses/',
      '/api/v1/admin/cms/courses/abc',
      '/api/v1/admin/cms/courses/5?x=1',
      '/api/v1/admin/cms/courses/5/delete',
      '/api/v1/admin/cms/courses/5/lessons',
      '/api/v1/admin/cms/courses/5/publish/x',
      '/api/v1/admin/cms/courses#x',
      '/api/v1/admin/cms/course-units/',
      '/api/v1/admin/cms/course-units?courseId=5',
      '/api/v1/admin/cms/course-units/abc',
      '/api/v1/admin/cms/course-units/7?x=1',
      '/api/v1/admin/cms/course-units/7/delete',
      '/api/v1/admin/cms/course-units/7/lessons/1',
    ]) {
      await expect(client.request(path, { token: 't' })).rejects.toMatchObject({
        kind: 'invalid_request',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(allowed.length);
  });
});
