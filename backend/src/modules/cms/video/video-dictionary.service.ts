import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  buildLevelLexicon,
  HskLevel,
  parseHskLevel,
} from '../../content-levels/level-vocabulary';
import { PrismaService } from '../../../prisma/prisma.service';
import { classifyCmsPersistenceError } from '../cms-workflow';

import {
  SegmentedVideoWord,
  segmentVideoLines,
  VideoDictionary,
  VideoWordEntry,
} from './video-segmentation';

/** Hanzi per `= ANY($1)` query: a few queries per 400-line request. */
export const VIDEO_DICTIONARY_BATCH_SIZE = 10_000;

/**
 * Dictionary for video segmentation, read from published, non-deleted `Word`
 * rows on every request (no cache, M3.8a A1). Queries per request: one for
 * the HSK lexicon, one per batch of candidate substrings, one for details.
 */
@Injectable()
export class VideoDictionaryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Segments lines against the dictionary in one transaction, so `SET LOCAL`
   * applies to every query. Timeouts and lost connections become 503 as in
   * the CMS mutations; other errors propagate.
   */
  async segment(
    lines: readonly { hanzi: string }[],
  ): Promise<SegmentedVideoWord[]> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Generic plans cannot hash `= ANY($1)`: preview p95 17 s → 205 ms (M3.8a A2 Phần 1, runbook §43).
          await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
          return segmentVideoLines(lines, await this.load(tx));
        },
        { maxWait: 5_000, timeout: 15_000 },
      );
    } catch (error: unknown) {
      const kind = classifyCmsPersistenceError(error);
      if (kind === 'timeout' || kind === 'connection') {
        throw new ServiceUnavailableException(
          'Dictionary lookup is temporarily unavailable; retry the request.',
        );
      }
      throw error;
    }
  }

  private async load(tx: Prisma.TransactionClient): Promise<VideoDictionary> {
    const rows = await tx.$queryRaw<
      Array<{ hanzi: string; code: string }>
    >(Prisma.sql`
      SELECT DISTINCT w."hanzi", l."code"
      FROM "Word" w
      JOIN "WordLevel" wl ON wl."wordId" = w."id"
      JOIN "Level" l ON l."id" = wl."levelId" AND l."deletedAt" IS NULL
      WHERE w."status" = 'published' AND w."deletedAt" IS NULL`);
    const lists: Partial<Record<HskLevel, string[]>> = {};
    for (const row of rows) {
      const level = parseHskLevel(row.code);
      if (level) (lists[level] ??= []).push(row.hanzi);
    }
    return {
      lexicon: buildLevelLexicon(lists),
      existing: (candidates) => existing(tx, candidates),
      entries: (hanzi) => entries(tx, hanzi),
    };
  }
}

async function existing(
  tx: Prisma.TransactionClient,
  candidates: readonly string[],
): Promise<ReadonlySet<string>> {
  const found = new Set<string>();
  for (const batch of batches(candidates)) {
    const rows = await tx.$queryRaw<Array<{ hanzi: string }>>(
      Prisma.sql`
          SELECT DISTINCT "hanzi" FROM "Word"
          WHERE "hanzi" = ANY(${batch}::text[])
            AND "status" = 'published' AND "deletedAt" IS NULL`,
    );
    for (const row of rows) found.add(row.hanzi);
  }
  return found;
}

async function entries(
  tx: Prisma.TransactionClient,
  hanzi: readonly string[],
): Promise<Map<string, VideoWordEntry[]>> {
  const map = new Map<string, VideoWordEntry[]>();
  for (const batch of batches(hanzi)) {
    const rows = await tx.$queryRaw<VideoWordEntry[]>(Prisma.sql`
        SELECT w."id" AS "wordId", w."hanzi", w."pinyin",
          (SELECT m."meaningVi" FROM "WordMeaning" m
            WHERE m."wordId" = w."id" AND btrim(coalesce(m."meaningVi", '')) <> ''
            ORDER BY m."meaningOrder" LIMIT 1) AS "meaningVi",
          l."id" AS "levelId", l."code" AS "levelCode", l."orderIndex" AS "levelOrder"
        FROM "Word" w
        LEFT JOIN "WordLevel" wl ON wl."wordId" = w."id"
        LEFT JOIN "Level" l ON l."id" = wl."levelId" AND l."deletedAt" IS NULL
        WHERE w."hanzi" = ANY(${batch}::text[])
          AND w."status" = 'published' AND w."deletedAt" IS NULL`);
    for (const row of rows)
      map.set(row.hanzi, [...(map.get(row.hanzi) ?? []), row]);
  }
  return map;
}

function* batches(values: readonly string[]): Generator<string[]> {
  for (let i = 0; i < values.length; i += VIDEO_DICTIONARY_BATCH_SIZE)
    yield values.slice(i, i + VIDEO_DICTIONARY_BATCH_SIZE);
}
