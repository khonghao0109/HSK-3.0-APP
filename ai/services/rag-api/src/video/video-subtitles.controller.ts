import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  Inject,
  Logger,
  Post,
  Res,
} from '@nestjs/common';

import {
  CHAT_PROVIDER,
  type ChatProvider,
  ProviderError,
  type VideoSubtitleDraftLine,
} from '../provider/chat-provider';
import { isRecord } from '../retrieval/retrieve-request';
import { errorClass } from '../retrieval/retrieval.controller';

/** The only link the backend sends: it rebuilds it from the video id. */
const YOUTUBE_URL =
  /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/u;

/** The part of the HTTP response this route needs: when the caller is gone. */
type Closable = { on(event: 'close', listener: () => void): unknown };

/**
 * `POST /internal/v1/video-subtitles/draft` (M3.8d, Q561), behind the shared
 * secret and the identity backstop (src/security). One log line per call:
 * neither the link nor any subtitle text.
 */
@Controller('internal/v1')
export class VideoSubtitlesController {
  private readonly logger = new Logger(VideoSubtitlesController.name);

  constructor(@Inject(CHAT_PROVIDER) private readonly provider: ChatProvider) {}

  @Post('video-subtitles/draft')
  @HttpCode(200)
  async draft(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Closable,
  ): Promise<{ lines: VideoSubtitleDraftLine[] }> {
    if (
      !isRecord(body) ||
      Object.keys(body).length !== 1 ||
      typeof body.youtubeUrl !== 'string' ||
      !YOUTUBE_URL.test(body.youtubeUrl)
    )
      throw new BadRequestException({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    // Stops the provider call when the caller hangs up.
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    const started = Date.now();
    // Q571: the position of a fallback key or `model`, never a key.
    const log = (outcome: string, fallback = 'none') =>
      this.logger.log(
        `Subtitle draft outcome=${outcome} ms=${Date.now() - started} fallback=${fallback}`,
      );
    try {
      const { lines, droppedLines, attempts, fallback } =
        await this.provider.draftVideoSubtitles(body.youtubeUrl, abort.signal);
      log(
        `result attempts=${attempts} lines=${lines.length} dropped=${droppedLines}`,
        fallback,
      );
      return { lines };
    } catch (error) {
      if (error instanceof ProviderError) {
        log(
          `${error.code} attempts=${error.attempts} lines=0 upstream=${error.upstream ?? 'none'}`,
          error.fallback,
        );
        throw new HttpException(
          {
            error: {
              code: `PROVIDER_${error.code.toUpperCase()}`,
              ...(error.retryAfterMs === undefined
                ? {}
                : { retryAfterMs: Math.ceil(error.retryAfterMs) }),
            },
          },
          error.code === 'video_unsupported' ? 422 : 503,
        );
      }
      // The class only, as in retrieval.controller.ts.
      if (abort.signal.aborted) log('aborted attempts=1 lines=0');
      else this.logger.error(`Subtitle draft failed (${errorClass(error)})`);
      throw new HttpException({ error: { code: 'PROVIDER_UNAVAILABLE' } }, 503);
    }
  }
}
