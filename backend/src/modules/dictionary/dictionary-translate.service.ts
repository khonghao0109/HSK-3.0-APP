import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import {
  parseGoogleTranslation,
  segmentChinese,
  translateRequest,
  TranslationCache,
  type TranslateWord,
  type TranslateWordEntry,
} from './dictionary-translate';
import {
  MIN_PUBLIC_LEVEL_ORDER_SQL,
  PUBLIC_WORD_SQL,
} from './public-word.policy';

// Unofficial keyless endpoint: Google may block it at any time; the card then hides (Q569).
const GOOGLE_TRANSLATE_URL =
  'https://translate.googleapis.com/translate_a/single';
const TIMEOUT_MS = 3_000;
const CACHE_CAPACITY = 2_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1_000;

export type DictionaryTranslation = {
  source: string;
  target: string;
  /** Language Google detected in `source`; null when it named none. */
  sourceLang: string | null;
  targetLang: 'zh-CN' | 'vi';
  /** Pinyin of the Chinese translation from the app dictionary; null for `vi`. */
  pinyin: string | null;
  /** Public dictionary words of the Chinese side, in reading order. */
  words: TranslateWord[];
};

@Injectable()
export class DictionaryTranslateService {
  private readonly logger = new Logger(DictionaryTranslateService.name);
  // Only Google's answer: words are read again, so an unpublished word never lingers.
  private readonly cache = new TranslationCache<{
    text: string;
    detected: string | null;
  }>(CACHE_CAPACITY, CACHE_TTL_MS);

  constructor(private readonly prisma: PrismaService) {}

  async translate(rawQuery: unknown): Promise<DictionaryTranslation> {
    const request = translateRequest(rawQuery);
    if (!request)
      throw new BadRequestException({
        code: 'DICTIONARY_TRANSLATE_QUERY_INVALID',
        message: 'The query cannot be translated.',
      });
    const key = `${request.targetLang}\u0000${request.query}`;
    let google = this.cache.get(key);
    if (!google) {
      google = await this.callGoogle(request.query, request.targetLang);
      this.cache.set(key, google);
    }
    const { text, detected } = google;
    const chinese = request.targetLang === 'zh-CN' ? text : request.query;
    const { pinyin, words } = await segmentChinese(chinese, (candidates) =>
      this.publicWords(candidates),
    );
    return {
      source: request.query,
      target: text,
      sourceLang: detected,
      targetLang: request.targetLang,
      pinyin: request.targetLang === 'zh-CN' ? pinyin : null,
      words,
    };
  }

  /** Only the query leaves: no cookie, no header of ours, no user id. */
  private async callGoogle(query: string, targetLang: string) {
    const url = new URL(
      process.env.DICTIONARY_TRANSLATE_URL || GOOGLE_TRANSLATE_URL,
    );
    url.search = new URLSearchParams({
      client: 'gtx',
      sl: 'auto',
      tl: targetLang,
      dt: 't',
      q: query,
    }).toString();
    let reason: string;
    try {
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return parseGoogleTranslation(await response.json());
      reason = `status_${response.status}`;
    } catch (error) {
      // The error class only: a message may echo the URL, and so the query.
      reason = error instanceof Error ? error.name : 'unknown';
    }
    this.logger.warn(
      `Dictionary translate failed (code=upstream_${reason} target=${targetLang})`,
    );
    throw new ServiceUnavailableException({
      code: 'DICTIONARY_TRANSLATE_UNAVAILABLE',
      message: 'Machine translation is unavailable right now.',
    });
  }

  private publicWords(
    candidates: readonly string[],
  ): Promise<TranslateWordEntry[]> {
    return this.prisma.$queryRaw<TranslateWordEntry[]>(Prisma.sql`
      SELECT w."id", w."hanzi", COALESCE(w."pinyinTone", w."pinyin") AS "pinyin", ${MIN_PUBLIC_LEVEL_ORDER_SQL} AS "levelOrder"
      FROM "Word" w
      WHERE ${PUBLIC_WORD_SQL} AND w."hanzi" = ANY(${[...candidates]}::text[])`);
  }
}
