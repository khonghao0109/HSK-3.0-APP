import {
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { PaginationMeta } from '../../common/interfaces/api-response.interface';
import { escapeLike } from '../../common/utils/sql-pattern';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertIdempotencyKeyWithinTtl,
  parseIdempotencyKey,
} from '../learning/activity/lesson-activity-idempotency';
import { classifyLessonActivityPersistenceError } from '../learning/activity/lesson-activity-persistence';
import { SM2_V1_POLICY } from '../learning/srs';
import type {
  DictionaryRelatedWordDto,
  DictionaryWordFullDetailDto,
  DictionaryWordSavedDto,
  DictionaryWordSaveResultDto,
} from './dto/dictionary-word-response.dto';
import {
  CHARACTER_INFO_SELECT,
  characterEntriesSql,
  characterNotFound,
  characterWordsSql,
  hanCharacters,
  parseCharacterParam,
  toWordCharacters,
} from './character-detail';
import type { DictionaryCharacterDetailDto } from './dto/character-detail-response.dto';
import {
  parseStrokesHanzi,
  toCharacterStrokesResponse,
} from './character-strokes';
import {
  classifyDictionaryQuery,
  meaningColumnMatchSql,
  PINYIN_RANK_SQL,
  pinyinToneMatchSql,
} from './dictionary-search-query';
import { toWordFullDetail, WORD_FULL_INCLUDE } from './dictionary-word.mapper';
import type { SavedWordDto, SavedWordsQueryDto } from './dto/saved-words.dto';
import {
  rankRelatedWords,
  relatedCandidatesSql,
  type RelatedWordCandidate,
} from './related-words';
import {
  SAVED_WORD_SELECT,
  savedWordsFromSql,
  toSavedWord,
} from './saved-words';
import {
  MIN_PUBLIC_LEVEL_ORDER_SQL,
  projectPublicWordAudio,
  PUBLIC_WORD_AUDIO_SELECT,
  PUBLIC_WORD_LEVELS,
  PUBLIC_WORD_SQL,
  PUBLIC_WORD_WHERE,
} from './public-word.policy';

const WORD_RESOURCE_TYPE = 'word';

const SEARCH_LIMIT = 20;

type MeaningRow = { id: number; exact: boolean };

const STROKE_SOURCE_SELECT = {
  code: true,
  name: true,
  version: true,
  license: true,
  attribution: true,
  referenceUrl: true,
} as const satisfies Prisma.DataSourceSelect;

const SEARCH_WORD_INCLUDE = {
  meanings: { orderBy: { meaningOrder: 'asc' } },
  wordLevels: PUBLIC_WORD_LEVELS,
} as const satisfies Prisma.WordInclude;

/**
 * Meaning matches of a Latin query, `exact` first: words with a meaning
 * column that matches at a word start (A.5), or that matches `compact` once
 * its hyphens are dropped (Q566), then words with a public Level, then the
 * shortest matching meaning, then id. `exactOnly` keeps the exact matches,
 * which the btree indexes on the normalized columns find cheaply.
 */
function meaningSearchSql(
  meaning: string,
  legacyMeaning: string | null,
  compact: string | null,
  limit: number,
  exactOnly = false,
): Prisma.Sql {
  const matches = meaningColumnMatchSql;
  const vi = Prisma.sql`m."meaningViNormalized"`;
  const en = Prisma.sql`m."meaningEnNormalized"`;
  const exactValues = [meaning, `to ${meaning}`];

  // Same expression as the *_nohyphen_trgm_idx indexes, so the LIKE uses them.
  const noHyphen = (column: Prisma.Sql) =>
    Prisma.sql`replace(${column}, '-', '')`;
  const orCompact = (match: Prisma.Sql, column: Prisma.Sql) =>
    compact
      ? Prisma.sql`(${match} OR ${matches(noHyphen(column), compact)})`
      : match;
  const viMatch = orCompact(matches(vi, meaning), vi);
  const enMatch = orCompact(matches(en, meaning), en);
  // shortcut: rows normalized by the P0 backfill keep their accents and only
  // match an accented query; backfill them with normalizeMeaning when M1.2a
  // imports Vietnamese meanings.
  const legacyMatch = legacyMeaning ? matches(vi, legacyMeaning) : null;
  const anyMatch = legacyMatch
    ? Prisma.sql`(${viMatch} OR ${enMatch} OR ${legacyMatch})`
    : Prisma.sql`(${viMatch} OR ${enMatch})`;
  const exact = legacyMatch
    ? Prisma.sql`(${vi} = ANY(${exactValues}) OR ${en} = ANY(${exactValues}) OR ${vi} = ${legacyMeaning})`
    : Prisma.sql`(${vi} = ANY(${exactValues}) OR ${en} = ANY(${exactValues}))`;
  const matchedLength = Prisma.sql`LEAST(
    CASE WHEN ${legacyMatch ? Prisma.sql`(${viMatch} OR ${legacyMatch})` : viMatch} THEN length(${vi}) END,
    CASE WHEN ${enMatch} THEN length(${en}) END)`;

  return Prisma.sql`
    WITH matched AS (
      SELECT m."wordId", bool_or(COALESCE(${exact}, false)) AS exact, min(${matchedLength}) AS len
      FROM "WordMeaning" m
      WHERE ${exactOnly ? exact : anyMatch}
      GROUP BY m."wordId"
    )
    SELECT w."id", matched.exact FROM matched
    JOIN "Word" w ON w."id" = matched."wordId"
    WHERE ${PUBLIC_WORD_SQL}
    ORDER BY matched.exact DESC, ${MIN_PUBLIC_LEVEL_ORDER_SQL} ASC NULLS LAST, matched.len, w."id"
    LIMIT ${limit}`;
}

/**
 * Words whose numbered `pinyinTone` carries the tones the query gives come
 * first after a whole-key match (R6): "mai4" lists 卖 before 买. Empty when
 * the query has no tone, so toneless queries keep their order.
 */
function toneOrderSql(pattern: string | null): Prisma.Sql {
  return pattern
    ? Prisma.sql`${pinyinToneMatchSql(pattern)} DESC,`
    : Prisma.empty;
}

const SAVE_EVENT_SELECT = {
  id: true,
  type: true,
  resourceType: true,
  resourceId: true,
  occurredAt: true,
  createdAt: true,
} as const;

function wordNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'WORD_NOT_FOUND',
    message: 'Word not found.',
  });
}

@Injectable()
export class DictionaryService {
  constructor(private prisma: PrismaService) {}

  async search(rawQuery: unknown) {
    const query = classifyDictionaryQuery(rawQuery);
    if (query.kind === 'invalid') return [];

    let ids: number[];
    if (query.kind === 'hanzi') {
      // R6: exact > prefix; a contains match (pg_trgm GIN) only when neither hits.
      ids = await this.searchIds(Prisma.sql`
        SELECT w."id" FROM "Word" w
        WHERE ${PUBLIC_WORD_SQL}
          AND w."hanzi" LIKE ${`${escapeLike(query.prefix)}%`}
        ORDER BY (w."hanzi" = ${query.prefix}) DESC,
          ${MIN_PUBLIC_LEVEL_ORDER_SQL} ASC NULLS LAST, length(w."hanzi"), w."hanzi", w."id"
        LIMIT ${SEARCH_LIMIT}`);
      if (ids.length === 0) {
        ids = await this.searchIds(Prisma.sql`
          SELECT w."id" FROM "Word" w
          WHERE ${PUBLIC_WORD_SQL}
            AND w."hanzi" LIKE ${`%${escapeLike(query.prefix)}%`}
          ORDER BY ${MIN_PUBLIC_LEVEL_ORDER_SQL} ASC NULLS LAST, length(w."hanzi"), w."hanzi", w."id"
          LIMIT ${SEARCH_LIMIT}`);
      }
    } else {
      // Q566: words with an exact meaning come first; then group 1 (R6):
      // exact > prefix on the compact pinyin key, then Level and length;
      // the other meaning matches (A.5) fill the rest; a trigram match only
      // when nothing else hits (typo rescue). When pinyin fills the limit,
      // only exact meanings are looked up (btree), so a short query like
      // "ma" still skips the word-start meaning scan.
      const key = query.pinyinPrefix;
      const pinyinIds = key
        ? await this.searchIds(Prisma.sql`
            SELECT w."id" FROM "Word" w
            WHERE ${PUBLIC_WORD_SQL}
              AND w."pinyinCompact" LIKE ${`${escapeLike(key)}%`}
            ORDER BY (w."pinyinCompact" = ${key}) DESC,
              ${toneOrderSql(query.pinyinTonePattern)}
              ${PINYIN_RANK_SQL}
            LIMIT ${SEARCH_LIMIT}`)
        : [];
      // Twice the limit: up to 20 rows shared with pinyin still leave enough.
      const meaningRows = query.meaning
        ? await this.prisma.$queryRaw<MeaningRow[]>(
            meaningSearchSql(
              query.meaning,
              query.legacyMeaning,
              query.meaningCompact,
              2 * SEARCH_LIMIT,
              pinyinIds.length >= SEARCH_LIMIT,
            ),
          )
        : [];
      const exactIds = meaningRows
        .filter((row) => row.exact)
        .map((row) => row.id);
      ids = [
        ...new Set([
          ...exactIds,
          ...pinyinIds,
          ...meaningRows.map((row) => row.id),
        ]),
      ].slice(0, SEARCH_LIMIT);
      if (key && key.length >= 3 && ids.length === 0) {
        ids = await this.searchIds(Prisma.sql`
          SELECT w."id" FROM "Word" w
          WHERE ${PUBLIC_WORD_SQL} AND w."pinyinCompact" % ${key}
          ORDER BY similarity(w."pinyinCompact", ${key}) DESC,
            ${PINYIN_RANK_SQL}
          LIMIT ${SEARCH_LIMIT}`);
      }
    }
    return this.summaries(ids);
  }

  /** Search-shaped rows for `ids`, in the order of `ids`. */
  private async summaries(ids: number[]): Promise<DictionaryRelatedWordDto[]> {
    if (ids.length === 0) return [];
    const found = await this.prisma.word.findMany({
      where: { id: { in: ids } },
      include: SEARCH_WORD_INCLUDE,
    });
    const byId = new Map(found.map((word) => [word.id, word]));
    return ids.flatMap((id) => {
      const w = byId.get(id);
      if (!w) return [];
      return [
        {
          id: w.id,
          hanzi: w.hanzi,
          pinyin: w.pinyin,
          pinyinTone: w.pinyinTone,
          meanings: w.meanings.map((m) => ({
            en: m.meaningEn,
            vi: m.meaningVi ?? null,
          })),
          level: w.wordLevels[0]?.level?.name ?? null,
        },
      ];
    });
  }

  private async searchIds(sql: Prisma.Sql): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<Array<{ id: number }>>(sql);
    return rows.map((row) => row.id);
  }

  async getCharacterStrokes(rawHanzi: unknown) {
    const hanzi = parseStrokesHanzi(rawHanzi);
    const rows = await this.prisma.character.findMany({
      where: { hanzi: { in: hanzi } },
      select: {
        hanzi: true,
        strokeCount: true,
        strokeData: true,
        dataSource: { select: STROKE_SOURCE_SELECT },
      },
    });
    return toCharacterStrokesResponse(hanzi, rows);
  }

  /** M3.4d: the Hán tự page. A character without a `Character` row is 404. */
  async getCharacter(rawHanzi: unknown): Promise<DictionaryCharacterDetailDto> {
    const hanzi = parseCharacterParam(rawHanzi);
    const row = await this.prisma.character.findUnique({
      where: { hanzi },
      select: {
        ...CHARACTER_INFO_SELECT,
        strokeData: true,
        dataSource: { select: STROKE_SOURCE_SELECT },
      },
    });
    if (!row) throw characterNotFound();
    const [entryIds, wordIds] = await Promise.all([
      this.searchIds(characterEntriesSql(hanzi)),
      this.searchIds(characterWordsSql(hanzi)),
    ]);
    const [summaries, audio] = await Promise.all([
      this.summaries([...entryIds, ...wordIds]),
      this.prisma.word.findMany({
        where: { id: { in: entryIds } },
        select: { id: true, audio: { select: PUBLIC_WORD_AUDIO_SELECT } },
      }),
    ]);
    const audioOf = new Map(audio.map((word) => [word.id, word.audio]));
    const own = new Set(entryIds);
    const strokes = toCharacterStrokesResponse([hanzi], [row]);
    const [{ strokeCount, strokes: paths, medians }] = strokes.characters;
    return {
      ...toWordCharacters(hanzi, [row])[0],
      strokeCount: strokeCount ?? row.strokeCount,
      strokes: paths,
      medians,
      strokeSource: strokes.sources[0] ?? null,
      entries: summaries
        .filter((word) => own.has(word.id))
        .map((word) => ({
          ...word,
          audio: projectPublicWordAudio(audioOf.get(word.id)),
        })),
      words: summaries.filter((word) => !own.has(word.id)),
    };
  }

  async getWord(wordId: number): Promise<DictionaryWordFullDetailDto> {
    const word = await this.prisma.word.findFirst({
      where: { id: wordId, ...PUBLIC_WORD_WHERE },
      include: WORD_FULL_INCLUDE,
    });
    if (!word) throw wordNotFound();
    const candidates = await this.prisma.$queryRaw<RelatedWordCandidate[]>(
      relatedCandidatesSql(word.id, word.hanzi),
    );
    const related = rankRelatedWords(
      {
        id: word.id,
        hanzi: word.hanzi,
        levelOrder: word.wordLevels[0]?.level.orderIndex ?? null,
      },
      candidates,
    );
    const [summaries, characters] = await Promise.all([
      this.summaries(related),
      this.prisma.character.findMany({
        where: { hanzi: { in: hanCharacters(word.hanzi) } },
        select: CHARACTER_INFO_SELECT,
      }),
    ]);
    return toWordFullDetail(
      word,
      summaries,
      toWordCharacters(word.hanzi, characters),
    );
  }

  /**
   * Q481 Sổ từ: the learner's saved public words, newest save first. Three
   * reads: the page of ids, the count, then the words of that page.
   */
  async listSavedWords(userId: number, query: SavedWordsQueryDto) {
    const from = savedWordsFromSql(userId, query.levelCode, query.q);
    const [page, [{ total }]] = await this.prisma.$transaction([
      this.prisma.$queryRaw<Array<{ wordId: number; savedAt: Date }>>`
        SELECT uw."wordId", uw."createdAt" AS "savedAt" ${from}
        ORDER BY uw."createdAt" DESC, uw."id" DESC
        LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`,
      this.prisma.$queryRaw<Array<{ total: number }>>`
        SELECT count(*)::int AS "total" ${from}`,
    ]);
    const words =
      page.length === 0
        ? []
        : await this.prisma.word.findMany({
            where: { id: { in: page.map((row) => row.wordId) } },
            select: SAVED_WORD_SELECT,
          });
    const byId = new Map(words.map((word) => [word.id, word]));
    const data: SavedWordDto[] = page.flatMap((row) => {
      const word = byId.get(row.wordId);
      return word ? [toSavedWord(word, row.savedAt)] : [];
    });
    const meta: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
    return { success: true as const, data, meta };
  }

  /**
   * A saved word stays readable here after it stops being public, so the
   * learner can still unsave it (Q62).
   */
  async getSaved(
    userId: number,
    wordId: number,
  ): Promise<DictionaryWordSavedDto> {
    const saved = await this.prisma.userWord.findUnique({
      where: { userId_wordId: { userId, wordId } },
      select: { id: true },
    });
    if (saved) return { wordId, saved: true };
    await this.requirePublicWord(this.prisma, wordId);
    return { wordId, saved: false };
  }

  async saveWord(
    userId: number,
    wordId: number,
    rawKey: unknown,
  ): Promise<DictionaryWordSaveResultDto> {
    const idempotencyKey = parseIdempotencyKey(rawKey);
    return this.write(userId, async (tx) => {
      const replay = await tx.learningEvent.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: SAVE_EVENT_SELECT,
      });
      if (replay) {
        assertIdempotencyKeyWithinTtl(replay.createdAt);
        if (
          replay.type !== 'word_saved' ||
          replay.resourceType !== WORD_RESOURCE_TYPE ||
          replay.resourceId !== wordId
        ) {
          throw new ConflictException(
            'Idempotency-Key was already used for a different request.',
          );
        }
        return this.saveResult(wordId, replay);
      }

      await this.requirePublicWord(tx, wordId);
      const existing = await tx.userWord.findUnique({
        where: { userId_wordId: { userId, wordId } },
        select: { id: true },
      });
      if (existing) return this.saveResult(wordId, null);

      const now = new Date();
      await tx.userWord.create({ data: { userId, wordId, createdAt: now } });
      // Q251: the first save creates the review card; a card kept from an
      // earlier save keeps its schedule (ON CONFLICT DO NOTHING).
      await tx.reviewCard.createMany({
        data: [
          {
            userId,
            wordId,
            dueAt: now,
            schedulerVersion: SM2_V1_POLICY.version,
          },
        ],
        skipDuplicates: true,
      });
      const event = await tx.learningEvent.create({
        data: {
          userId,
          type: 'word_saved',
          resourceType: WORD_RESOURCE_TYPE,
          resourceId: wordId,
          idempotencyKey,
          occurredAt: now,
        },
        select: SAVE_EVENT_SELECT,
      });
      return this.saveResult(wordId, event);
    });
  }

  /** Unsaving writes no event: `LearningEventType` has no removal type. */
  async unsaveWord(
    userId: number,
    wordId: number,
  ): Promise<DictionaryWordSavedDto> {
    return this.write(userId, async (tx) => {
      await tx.userWord.deleteMany({ where: { userId, wordId } });
      return { wordId, saved: false };
    });
  }

  private async requirePublicWord(
    client: Prisma.TransactionClient,
    wordId: number,
  ): Promise<void> {
    const word = await client.word.findFirst({
      where: { id: wordId, ...PUBLIC_WORD_WHERE },
      select: { id: true },
    });
    if (!word) throw wordNotFound();
  }

  private saveResult(
    wordId: number,
    event: { id: bigint; occurredAt: Date } | null,
  ): DictionaryWordSaveResultDto {
    return {
      wordId,
      saved: true,
      eventId: event ? event.id.toString() : null,
      occurredAt: event ? event.occurredAt : null,
    };
  }

  /**
   * Same shape as the lesson-activity writes: the per-user row lock makes
   * concurrent saves of one learner run one after another, so the second
   * request sees the first one's UserWord instead of racing its insert.
   */
  private async write<T>(
    userId: number,
    callback: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const activeRows = await tx.$queryRaw<Array<{ id: number }>>(
          Prisma.sql`SELECT id FROM "User" WHERE id = ${userId} AND status = 'active' AND "deletedAt" IS NULL FOR UPDATE`,
        );
        if (activeRows.length !== 1) {
          throw new UnauthorizedException('Account is not available.');
        }
        return callback(tx);
      });
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const kind = classifyLessonActivityPersistenceError(error);
      if (kind === 'unique_conflict' || kind === 'concurrent_retry') {
        throw new ConflictException(
          'Saved word update conflicted with a concurrent request; retry the request.',
        );
      }
      if (kind === 'timeout' || kind === 'connection_error') {
        throw new ServiceUnavailableException(
          'Saved word storage is unavailable; retry the request.',
        );
      }
      throw new InternalServerErrorException('Unable to update saved word.');
    }
  }
}
