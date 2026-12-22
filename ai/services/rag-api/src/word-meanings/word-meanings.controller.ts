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
  type WordMeaningDraft,
} from '../provider/chat-provider';
import type { WordMeaningInput } from '../provider/word-meanings';
import { isRecord } from '../retrieval/retrieve-request';
import { errorClass } from '../retrieval/retrieval.controller';

/** Words per call: the backend sends 50 at a time. */
const MAX_WORDS = 50;
const LIMITS: Record<keyof WordMeaningInput, number> = {
  hanzi: 32,
  pinyin: 200,
  meaningEn: 1000,
  level: 16,
};

type Closable = { on(event: 'close', listener: () => void): unknown };

function readWords(body: unknown): WordMeaningInput[] | null {
  if (
    !isRecord(body) ||
    Object.keys(body).length !== 1 ||
    !Array.isArray(body.words) ||
    body.words.length < 1 ||
    body.words.length > MAX_WORDS
  )
    return null;
  const words: WordMeaningInput[] = [];
  for (const word of body.words as unknown[]) {
    if (
      !isRecord(word) ||
      Object.keys(word).length !== 4 ||
      !Object.entries(LIMITS).every(([key, max]) => {
        const value = word[key];
        return (
          typeof value === 'string' &&
          value.trim().length > 0 &&
          value.length <= max
        );
      })
    )
      return null;
    const { hanzi, pinyin, meaningEn, level } = word as WordMeaningInput;
    words.push({ hanzi, pinyin, meaningEn, level });
  }
  return words;
}

/**
 * `POST /internal/v1/word-meanings/draft` (M1.2c, Q567), behind the shared
 * secret like every route. Only an operator's content script calls it; it
 * carries public dictionary data, no user data. One log line per call with
 * counts and tokens, no word.
 */
@Controller('internal/v1')
export class WordMeaningsController {
  private readonly logger = new Logger(WordMeaningsController.name);

  constructor(@Inject(CHAT_PROVIDER) private readonly provider: ChatProvider) {}

  @Post('word-meanings/draft')
  @HttpCode(200)
  async draft(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Closable,
  ): Promise<
    Pick<WordMeaningDraft, 'items' | 'dropped' | 'missing'> & {
      usage: Pick<
        WordMeaningDraft,
        'attempts' | 'inputTokens' | 'outputTokens'
      >;
    }
  > {
    const words = readWords(body);
    if (!words)
      throw new BadRequestException({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    const started = Date.now();
    // Q571: the position of a fallback key or `model`, never a key.
    const log = (outcome: string, fallback = 'none') =>
      this.logger.log(
        `Meaning draft outcome=${outcome} ms=${Date.now() - started} fallback=${fallback}`,
      );
    try {
      const draft = await this.provider.draftWordMeanings(words, abort.signal);
      const { items, dropped, missing, attempts, inputTokens, outputTokens } =
        draft;
      log(
        `result attempts=${attempts} words=${words.length} items=${items.length} dropped=${dropped} missing=${missing} inputTokens=${inputTokens} outputTokens=${outputTokens}`,
        draft.fallback,
      );
      return {
        items,
        dropped,
        missing,
        usage: { attempts, inputTokens, outputTokens },
      };
    } catch (error) {
      if (error instanceof ProviderError) {
        log(
          `${error.code} attempts=${error.attempts} words=${words.length} upstream=${error.upstream ?? 'none'}`,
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
          503,
        );
      }
      if (abort.signal.aborted) log(`aborted words=${words.length}`);
      else this.logger.error(`Meaning draft failed (${errorClass(error)})`);
      throw new HttpException({ error: { code: 'PROVIDER_UNAVAILABLE' } }, 503);
    }
  }
}
