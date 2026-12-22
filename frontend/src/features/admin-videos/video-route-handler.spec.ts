import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import {
  handleVideoDictionarySearch,
  handleVideoMutation,
} from './video-route-handler';

const ORIGIN = 'http://127.0.0.1:3200';
const meta = { requestId: 'r', timestamp: 't' };
const METADATA = {
  youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
  title: 'Đặt phòng',
  channel: null,
  levelId: 3,
  orderIndex: 1,
};
const LINE = { startMs: 0, endMs: 1000, hanzi: '你好', meaningVi: 'Xin chào' };

function request(
  method: 'POST' | 'PATCH' | 'GET',
  path: string,
  body?: unknown,
  options: { origin?: string | null; cookie?: boolean } = {},
): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: {
      ...(options.origin === null ? {} : { origin: options.origin ?? ORIGIN }),
      ...(options.cookie === false
        ? {}
        : { cookie: 'hsk_admin_session=test-token' }),
    },
    ...(body === undefined
      ? {}
      : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
}

const mutationResponse = (idempotent = false) => ({
  success: true,
  data: {
    video: { id: 41, title: 'Đặt phòng' },
    revision: { id: 7, revision: 2, snapshot: {} },
    idempotent,
  },
  meta,
});

beforeEach(() => backendRequest.mockReset());

describe('handleVideoMutation', () => {
  it('checks Origin, then the cookie, then a strict body before calling the backend', async () => {
    const create = { kind: 'create' } as const;
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos', METADATA, { origin: null }),
          create,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos', METADATA, {
            origin: 'https://evil.example',
          }),
          create,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos', METADATA, { cookie: false }),
          create,
        )
      ).status,
    ).toBe(401);
    for (const body of [
      '{',
      '[]',
      { ...METADATA, extra: true },
      { ...METADATA, levelId: '3' },
      { ...METADATA, title: '' },
    ]) {
      expect(
        (
          await handleVideoMutation(
            request('POST', '/api/admin/videos', body),
            create,
          )
        ).status,
      ).toBe(400);
    }
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('creates a video and returns only its id', async () => {
    backendRequest.mockResolvedValue(mutationResponse());
    const response = await handleVideoMutation(
      request('POST', '/api/admin/videos', METADATA),
      { kind: 'create' },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      success: true,
      data: { videoId: 41, revisionId: 7, idempotent: false },
    });
    expect(backendRequest).toHaveBeenCalledWith('/api/v1/admin/cms/videos', {
      token: 'test-token',
      method: 'POST',
      body: METADATA,
    });
  });

  it('sends a revision with lines and word tags, and keeps the backend error code', async () => {
    const body = {
      ...METADATA,
      lines: [LINE],
      wordTags: [
        { hanzi: '你好', wordId: 12 },
        { hanzi: '甪', levelId: 3 },
      ],
    };
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos/41/revisions', {
            ...body,
            wordTags: [{ hanzi: '你好', pinyin: 'nǐ hǎo' }],
          }),
          { kind: 'revision', videoId: '41' },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos/0/revisions', body),
          { kind: 'revision', videoId: '0' },
        )
      ).status,
    ).toBe(400);
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 400,
        kind: 'validation',
        message: 'Video word tags are invalid.',
        retryable: false,
        code: 'VIDEO_WORD_TAGS_INVALID',
      }),
    );
    const rejected = await handleVideoMutation(
      request('POST', '/api/admin/videos/41/revisions', body),
      { kind: 'revision', videoId: '41' },
    );
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error.code).toBe('VIDEO_WORD_TAGS_INVALID');
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/videos/41/revisions',
      { token: 'test-token', method: 'POST', body },
    );

    backendRequest.mockResolvedValueOnce(mutationResponse(true));
    const idempotent = await handleVideoMutation(
      request('POST', '/api/admin/videos/41/revisions', body),
      { kind: 'revision', videoId: '41' },
    );
    expect((await idempotent.json()).data).toEqual({
      videoId: 41,
      revisionId: 7,
      idempotent: true,
    });
  });

  it('patches metadata, reviews, publishes and archives on the exact backend paths', async () => {
    backendRequest.mockResolvedValue(mutationResponse());
    await handleVideoMutation(
      request('PATCH', '/api/admin/videos/41', { title: 'Mới' }),
      { kind: 'update', videoId: '41' },
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/videos/41',
      { token: 'test-token', method: 'PATCH', body: { title: 'Mới' } },
    );
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: { revision: { id: 7 }, review: { id: 3 }, idempotent: false },
      meta,
    });
    const review = await handleVideoMutation(
      request('POST', '/api/admin/videos/41/revisions/7/reviews', {
        decision: 'changes_requested',
        note: 'Sửa dòng 2',
      }),
      { kind: 'review', videoId: '41', revisionId: '7' },
    );
    expect((await review.json()).data).toEqual({ idempotent: false });
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos/41/revisions/7/reviews', {
            decision: 'maybe',
          }),
          { kind: 'review', videoId: '41', revisionId: '7' },
        )
      ).status,
    ).toBe(400);
    await handleVideoMutation(
      request('POST', '/api/admin/videos/41/revisions/7/publish'),
      { kind: 'publish', videoId: '41', revisionId: '7' },
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/videos/41/revisions/7/publish',
      { token: 'test-token', method: 'POST' },
    );
    await handleVideoMutation(request('POST', '/api/admin/videos/41/archive'), {
      kind: 'archive',
      videoId: '41',
    });
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/videos/41/archive',
      { token: 'test-token', method: 'POST' },
    );
  });

  it('parses SRT and previews lines, returning lines and segmented words', async () => {
    const word = {
      hanzi: '你好',
      wordId: 12,
      levelId: 1,
      levelCode: 'HSK1',
      pinyin: 'nǐ hǎo',
      meaningVi: 'xin chào',
      occurrences: 1,
      status: 'linked',
    };
    backendRequest.mockResolvedValue({
      success: true,
      data: {
        lines: [{ lineIndex: 1, ...LINE, pinyin: null }],
        words: [word],
        subtitleDurationMs: 1000,
      },
      meta,
    });
    const parsed = await handleVideoMutation(
      request('POST', '/api/admin/videos/subtitles/parse', {
        srt: '1\n00:00:00,000 --> 00:00:01,000\n你好',
      }),
      { kind: 'parse' },
    );
    expect((await parsed.json()).data).toEqual({
      lines: [{ lineIndex: 1, ...LINE, pinyin: null }],
      words: [word],
    });
    await handleVideoMutation(
      request('POST', '/api/admin/videos/subtitles/preview', { lines: [LINE] }),
      { kind: 'preview' },
    );
    expect(backendRequest).toHaveBeenLastCalledWith(
      '/api/v1/admin/cms/videos/subtitles/preview',
      { token: 'test-token', method: 'POST', body: { lines: [LINE] } },
    );
    // Q425: SRT over 90 KB is 413 SRT_TOO_LARGE (only that wrong: else 400);
    // a body over the backend's 102 400 bytes is 413 PAYLOAD_TOO_LARGE (V1).
    // None reaches the backend.
    backendRequest.mockClear();
    const srtTooLarge = await handleVideoMutation(
      request('POST', '/api/admin/videos/subtitles/parse', {
        srt: '字'.repeat(30_001),
      }),
      { kind: 'parse' },
    );
    expect(srtTooLarge.status).toBe(413);
    expect((await srtTooLarge.json()).error.code).toBe('SRT_TOO_LARGE');
    const alsoWrong = await handleVideoMutation(
      request('POST', '/api/admin/videos/subtitles/parse', {
        srt: '字'.repeat(30_001),
        extra: true,
      }),
      { kind: 'parse' },
    );
    expect(alsoWrong.status).toBe(400);
    expect((await alsoWrong.json()).error.code).toBeUndefined();
    const tooLarge = await handleVideoMutation(
      request('POST', '/api/admin/videos/subtitles/preview', {
        lines: [{ ...LINE, meaningVi: 'a'.repeat(102_400) }],
      }),
      { kind: 'preview' },
    );
    expect(tooLarge.status).toBe(413);
    expect((await tooLarge.json()).error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('drafts subtitles from the link with a long timeout, keeping bad lines and codes (M3.8d)', async () => {
    const draft = (body: unknown, cookie = true) =>
      handleVideoMutation(
        request(
          'POST',
          '/api/admin/videos/subtitles/draft-from-youtube',
          body,
          { cookie },
        ),
        { kind: 'draft' },
      );
    const youtubeUrl = 'https://youtu.be/dQw4w9WgXcQ';
    expect((await draft({ youtubeUrl }, false)).status).toBe(401);
    expect((await draft({ youtubeUrl, extra: 1 })).status).toBe(400);
    expect((await draft({ youtubeUrl: '' })).status).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();

    // A line that breaks a rule still reaches the table.
    const data = {
      lines: [{ lineIndex: 1, ...LINE, startMs: -5, endMs: 0, pinyin: null }],
      words: [],
      issues: [{ line: 1, code: 'LINE_TIME_OUT_OF_RANGE' }],
    };
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: { ...data, subtitleDurationMs: 0 },
      meta,
    });
    const response = await draft({ youtubeUrl });
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual(data);
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/videos/subtitles/draft-from-youtube',
      {
        token: 'test-token',
        method: 'POST',
        body: { youtubeUrl },
        timeoutMs: 190_000,
      },
    );

    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 504,
        kind: 'unknown',
        message: 'x',
        retryable: true,
        code: 'VIDEO_SUBTITLE_DRAFT_TIMEOUT',
      }),
    );
    const late = await draft({ youtubeUrl });
    expect(late.status).toBe(504);
    expect((await late.json()).error.code).toBe('VIDEO_SUBTITLE_DRAFT_TIMEOUT');
  });

  it('turns an unexpected backend payload into 503', async () => {
    backendRequest.mockResolvedValue({ success: true, data: {}, meta });
    expect(
      (
        await handleVideoMutation(
          request('POST', '/api/admin/videos', METADATA),
          { kind: 'create' },
        )
      ).status,
    ).toBe(503);
  });
});

describe('handleVideoDictionarySearch', () => {
  it('needs the admin cookie and a 1–64 character query', async () => {
    expect(
      (
        await handleVideoDictionarySearch(
          request('GET', '/api/admin/videos/dictionary?q=学', undefined, {
            cookie: false,
          }),
        )
      ).status,
    ).toBe(401);
    for (const query of ['', '?q=', `?q=${'a'.repeat(65)}`])
      expect(
        (
          await handleVideoDictionarySearch(
            request('GET', `/api/admin/videos/dictionary${query}`),
          )
        ).status,
      ).toBe(400);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('returns public words with the first Vietnamese meaning', async () => {
    backendRequest.mockResolvedValue({
      success: true,
      data: [
        {
          id: 12,
          hanzi: '押金',
          pinyin: 'ya1 jin1',
          pinyinTone: 'yājīn',
          meanings: [
            { en: 'deposit', vi: null },
            { en: null, vi: 'tiền đặt cọc' },
          ],
          level: 'HSK7_9',
        },
      ],
      meta,
    });
    const response = await handleVideoDictionarySearch(
      request('GET', '/api/admin/videos/dictionary?q=%20押金%20'),
    );
    expect(await response.json()).toEqual({
      success: true,
      data: [
        {
          wordId: 12,
          hanzi: '押金',
          pinyin: 'yājīn',
          meaningVi: 'tiền đặt cọc',
          levelCode: 'HSK7_9',
        },
      ],
    });
    expect(backendRequest).toHaveBeenCalledWith(
      `/api/v1/dictionary?query=${encodeURIComponent('押金')}`,
      { token: 'test-token' },
    );
  });
});
