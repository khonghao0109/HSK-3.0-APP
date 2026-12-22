import { HttpException, Logger } from '@nestjs/common';

import {
  type VideoSubtitleDraftConfig,
  VideoSubtitleDraftService,
} from './video-subtitle-draft.service';
import { VideoSubtitlesService } from './video-subtitles.service';

const ADMIN = { id: 1, role: 'admin' };
const SECRET = 's'.repeat(32);
const URL_IN = 'https://youtu.be/dQw4w9WgXcQ?si=share';
const line = (startMs: number, endMs: number, hanzi = '你好') => ({
  startMs,
  endMs,
  hanzi,
  pinyin: 'nǐ hǎo',
  meaningVi: 'xin chào',
});

describe('VideoSubtitleDraftService (M3.8d, Q561)', () => {
  const segment = jest.fn().mockResolvedValue([]);
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  const logged = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
  const service = (config: Partial<VideoSubtitleDraftConfig> = {}) =>
    new VideoSubtitleDraftService(
      {
        enabled: true,
        ragUrl: 'http://rag.test:3100',
        ragSecret: SECRET,
        timeoutMs: 1000,
        ...config,
      },
      new VideoSubtitlesService({ segment } as never),
    );
  const answer = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
  const refusal = async (
    run: Promise<unknown>,
  ): Promise<{ status: number; code: unknown; retryAfterSeconds: unknown }> => {
    const error: unknown = await run.then(
      () => null,
      (reason: unknown) => reason,
    );
    if (!(error instanceof HttpException)) throw new Error('Expected refusal');
    const body = error.getResponse() as Record<string, unknown>;
    return {
      status: error.getStatus(),
      code: body.code,
      retryAfterSeconds: body.retryAfterSeconds,
    };
  };

  beforeEach(() => {
    fetchMock.mockReset();
    logged.mockClear();
    segment.mockClear();
  });
  afterAll(() => jest.restoreAllMocks());

  it('sends the canonical link with the secret and returns a parse result', async () => {
    answer({ lines: [line(0, 1000), line(1000, 2000, '谢谢')] });
    const result = await service().draft(ADMIN, { youtubeUrl: URL_IN });
    expect(result).toEqual({
      lines: [
        { lineIndex: 1, ...line(0, 1000) },
        { lineIndex: 2, ...line(1000, 2000, '谢谢') },
      ],
      words: [],
      subtitleDurationMs: 2000,
      issues: [],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toEqual(
      new URL('http://rag.test:3100/internal/v1/video-subtitles/draft'),
    );
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: { 'x-internal-secret': SECRET },
      body: JSON.stringify({
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      }),
    });
  });

  it('keeps every rule-breaking line and names it in issues', async () => {
    const lines = [line(0, 5000), line(4000, 6000), line(7000, 7000, ' ')];
    answer({ lines });
    const result = await service().draft(ADMIN, { youtubeUrl: URL_IN });
    expect(result.lines).toHaveLength(3);
    expect(result.issues).toEqual([
      { line: 2, code: 'LINE_OVERLAP' },
      { line: 3, code: 'LINE_END_NOT_AFTER_START' },
      { line: 3, code: 'LINE_TEXT_EMPTY' },
    ]);
  });

  it('reports a video without Chinese speech as NO_LINES', async () => {
    answer({ lines: [] });
    expect(
      await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN })),
    ).toMatchObject({ status: 422, code: 'VIDEO_SUBTITLES_INVALID' });
  });

  it('refuses a learner, a disabled flag and a bad link without a call', async () => {
    const dto = { youtubeUrl: URL_IN };
    expect(
      await refusal(service().draft({ id: 2, role: 'user' }, dto)),
    ).toMatchObject({ status: 403 });
    expect(
      await refusal(service({ enabled: false }).draft(ADMIN, dto)),
    ).toMatchObject({ status: 503, code: 'VIDEO_SUBTITLE_DRAFT_DISABLED' });
    expect(
      await refusal(
        service().draft(ADMIN, { youtubeUrl: 'https://example.com/watch?v=x' }),
      ),
    ).toMatchObject({ status: 422, code: 'VIDEO_URL_INVALID' });
    expect(
      await refusal(service({ ragUrl: undefined }).draft(ADMIN, dto)),
    ).toMatchObject({ status: 503, code: 'AI_PROVIDER_BUSY' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['PROVIDER_RATE_LIMITED', 503, 503, 'AI_PROVIDER_BUSY'],
    ['PROVIDER_QUOTA_EXHAUSTED', 503, 503, 'AI_PROVIDER_BUSY'],
    ['PROVIDER_UNAVAILABLE', 503, 503, 'AI_PROVIDER_BUSY'],
    ['PROVIDER_MISCONFIGURED', 503, 503, 'AI_DISABLED'],
    ['PROVIDER_TIMEOUT', 503, 504, 'VIDEO_SUBTITLE_DRAFT_TIMEOUT'],
    ['PROVIDER_VIDEO_UNSUPPORTED', 422, 422, 'VIDEO_UNSUPPORTED'],
    ['SOMETHING_NEW', 500, 503, 'AI_PROVIDER_BUSY'],
  ])('maps %s to %i %s', async (ragCode, ragStatus, status, code) => {
    answer({ error: { code: ragCode } }, ragStatus);
    expect(
      await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN })),
    ).toEqual({ status, code, retryAfterSeconds: undefined });
  });

  it('passes the wait of a rate limit on in whole seconds', async () => {
    answer(
      { error: { code: 'PROVIDER_RATE_LIMITED', retryAfterMs: 1500 } },
      503,
    );
    expect(
      await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN })),
    ).toMatchObject({ code: 'AI_PROVIDER_BUSY', retryAfterSeconds: 2 });
  });

  it.each([
    ['no lines', {}],
    ['a line that is no object', { lines: [1] }],
    ['a time as text', { lines: [{ ...line(0, 1), startMs: '0' }] }],
    ['a missing meaning', { lines: [{ ...line(0, 1), meaningVi: undefined }] }],
  ])('refuses an answer with %s', async (_name, body) => {
    answer(body);
    expect(
      await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN })),
    ).toMatchObject({ status: 503, code: 'AI_PROVIDER_BUSY' });
  });

  it('times out on its own clock', async () => {
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason as Error),
          );
        }),
    );
    expect(
      await refusal(
        service({ timeoutMs: 10 }).draft(ADMIN, { youtubeUrl: URL_IN }),
      ),
    ).toMatchObject({ status: 504, code: 'VIDEO_SUBTITLE_DRAFT_TIMEOUT' });
  });

  it('logs a refused secret and a failed call without the link or the secret', async () => {
    answer({}, 401);
    await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN }));
    fetchMock.mockRejectedValueOnce(new TypeError(`boom ${SECRET}`));
    await refusal(service().draft(ADMIN, { youtubeUrl: URL_IN }));
    const text = logged.mock.calls.flat().join('\n');
    expect(text).toContain('rag_secret_refused');
    expect(text).toContain('error=TypeError');
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('dQw4w9WgXcQ');
  });
});
