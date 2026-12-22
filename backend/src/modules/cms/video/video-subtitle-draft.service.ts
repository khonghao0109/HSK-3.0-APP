import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';

import { readAiChatConfig } from '../../ai/ai-chat-config';
import { AI_ERROR_CODES } from '../../ai/ai-errors';
import { errorClass } from '../../ai/ai-rag.client';
import { assertAdminActor, CmsActor } from '../cms-workflow';
import {
  DraftVideoSubtitlesDto,
  VideoSubtitlesDraftDto,
} from '../dto/video-subtitles.dto';

import { SubtitleLine, validateSubtitleLines } from './subtitle-lines';
import {
  subtitlesInvalid,
  VideoSubtitlesService,
} from './video-subtitles.service';
import { requireYoutubeVideoId } from './youtube-url';

export const VIDEO_SUBTITLE_DRAFT_CONFIG = Symbol(
  'VIDEO_SUBTITLE_DRAFT_CONFIG',
);

export type VideoSubtitleDraftConfig = {
  /** `VIDEO_SUBTITLE_DRAFT_ENABLED=true` turns the drafts on (default off). */
  enabled: boolean;
  /** The chat's `AI_RAG_URL` and `AI_RAG_SHARED_SECRET`. */
  ragUrl?: string;
  ragSecret?: string;
  timeoutMs: number;
};

/** Read once when the module is built, like `PLACEMENT_ENABLED`. */
export const videoSubtitleDraftConfigProvider = {
  provide: VIDEO_SUBTITLE_DRAFT_CONFIG,
  useFactory: (): VideoSubtitleDraftConfig => {
    const { ragUrl, ragSecret } = readAiChatConfig();
    return {
      enabled: process.env.VIDEO_SUBTITLE_DRAFT_ENABLED === 'true',
      ragUrl,
      ragSecret,
      // Over the 170 s rag-api gives Gemini, so its own error gets here first.
      timeoutMs: 180_000,
    };
  },
};

const refusal = (
  status: number,
  code: string,
  message: string,
  retryAfterSeconds?: number,
) =>
  new HttpException(
    {
      code,
      message,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    },
    status,
  );
const busy = (retryAfterSeconds?: number) =>
  refusal(
    503,
    AI_ERROR_CODES.providerBusy,
    'The AI provider is busy. Try again later.',
    retryAfterSeconds,
  );
const timedOut = () =>
  refusal(
    504,
    'VIDEO_SUBTITLE_DRAFT_TIMEOUT',
    'Drafting the subtitles took too long.',
  );

/** M3.8d (Q561): a subtitle draft from a public YouTube link; writes nothing. */
@Injectable()
export class VideoSubtitleDraftService {
  private readonly logger = new Logger(VideoSubtitleDraftService.name);

  constructor(
    @Inject(VIDEO_SUBTITLE_DRAFT_CONFIG)
    private readonly config: VideoSubtitleDraftConfig,
    private readonly subtitles: VideoSubtitlesService,
  ) {}

  async draft(
    actor: CmsActor,
    dto: DraftVideoSubtitlesDto,
  ): Promise<VideoSubtitlesDraftDto> {
    assertAdminActor(actor);
    if (!this.config.enabled)
      throw refusal(
        503,
        'VIDEO_SUBTITLE_DRAFT_DISABLED',
        'Subtitle drafts are not switched on.',
      );
    const lines = await this.request(requireYoutubeVideoId(dto.youtubeUrl));
    const issues = validateSubtitleLines(lines);
    if (lines.length === 0) throw subtitlesInvalid(issues);
    return { ...(await this.subtitles.segment(lines)), issues };
  }

  private async request(videoId: string): Promise<SubtitleLine[]> {
    const { ragUrl, ragSecret, timeoutMs } = this.config;
    if (ragUrl === undefined || ragSecret === undefined) {
      this.logger.error('Subtitle draft failed (code=rag_not_configured)');
      throw busy();
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    let status: number;
    let body: unknown;
    try {
      const response = await fetch(
        new URL('/internal/v1/video-subtitles/draft', ragUrl),
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-internal-secret': ragSecret,
          },
          body: JSON.stringify({
            youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
          }),
          signal: timeout,
          // A redirect would send the secret somewhere else.
          redirect: 'error',
        },
      );
      status = response.status;
      body = await response.json();
    } catch (error) {
      if (timeout.aborted) throw timedOut();
      this.logger.error(
        `Subtitle draft failed (code=rag_call_failed error=${errorClass(error)})`,
      );
      throw busy();
    }
    if (status !== 200) throw this.refused(status, body);
    const lines = readLines(body);
    if (!lines) {
      this.logger.error('Subtitle draft failed (code=rag_answer_invalid)');
      throw busy();
    }
    return lines;
  }

  private refused(status: number, body: unknown): HttpException {
    const error = isRecord(body) && isRecord(body.error) ? body.error : {};
    switch (error.code) {
      case 'PROVIDER_VIDEO_UNSUPPORTED':
        return refusal(
          422,
          'VIDEO_UNSUPPORTED',
          'The AI cannot read this video: it may be private, unavailable or too long.',
        );
      case 'PROVIDER_TIMEOUT':
        return timedOut();
      case 'PROVIDER_MISCONFIGURED':
        return refusal(
          503,
          AI_ERROR_CODES.disabled,
          'The AI provider is not set up correctly.',
        );
    }
    // The backend's own secret is wrong: the operator's to fix.
    if (status === 401 || status === 403)
      this.logger.error(
        `rag-api refused the shared secret (code=rag_secret_refused status=${String(status)})`,
      );
    return busy(
      typeof error.retryAfterMs === 'number'
        ? Math.ceil(error.retryAfterMs / 1000)
        : undefined,
    );
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isTextOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

/** `null` for any other shape; the rules of a line are `validateSubtitleLines`'. */
function readLines(body: unknown): SubtitleLine[] | null {
  if (!isRecord(body) || !Array.isArray(body.lines)) return null;
  const lines: SubtitleLine[] = [];
  for (const line of body.lines as unknown[]) {
    if (
      !isRecord(line) ||
      typeof line.startMs !== 'number' ||
      typeof line.endMs !== 'number' ||
      typeof line.hanzi !== 'string' ||
      !isTextOrNull(line.pinyin) ||
      !isTextOrNull(line.meaningVi)
    )
      return null;
    const { startMs, endMs, hanzi, pinyin, meaningVi } = line;
    lines.push({ startMs, endMs, hanzi, pinyin, meaningVi });
  }
  return lines;
}
