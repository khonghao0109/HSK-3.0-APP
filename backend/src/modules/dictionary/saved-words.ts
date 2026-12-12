import { Prisma } from '@prisma/client';

import { escapeLike } from '../../common/utils/sql-pattern';
import {
  classifyDictionaryQuery,
  meaningColumnMatchSql,
} from './dictionary-search-query';
import type { SavedWordDto } from './dto/saved-words.dto';
import {
  projectPublicWordAudio,
  PUBLIC_WORD_AUDIO_SELECT,
  PUBLIC_WORD_LEVELS,
  PUBLIC_WORD_SQL,
} from './public-word.policy';

/** Q481: what one Sổ từ item reads of a Word. */
export const SAVED_WORD_SELECT = {
  id: true,
  hanzi: true,
  pinyin: true,
  meanings: {
    orderBy: { meaningOrder: 'asc' },
    select: { meaningVi: true },
  },
  wordLevels: {
    where: PUBLIC_WORD_LEVELS.where,
    orderBy: PUBLIC_WORD_LEVELS.orderBy,
    take: 1,
    select: { level: { select: { code: true } } },
  },
  audio: { select: PUBLIC_WORD_AUDIO_SELECT },
} as const satisfies Prisma.WordSelect;

export type SavedWordRecord = Prisma.WordGetPayload<{
  select: typeof SAVED_WORD_SELECT;
}>;

export function toSavedWord(
  word: SavedWordRecord,
  savedAt: Date,
): SavedWordDto {
  const meaningVi = word.meanings.find(
    (meaning) => (meaning.meaningVi ?? '').trim() !== '',
  );
  return {
    wordId: word.id,
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    meaningVi: meaningVi?.meaningVi ?? null,
    levelCode: word.wordLevels[0]?.level.code ?? null,
    audio: projectPublicWordAudio(word.audio),
    savedAt,
  };
}

/** Code of the first public Level of `"Word" w` by `orderIndex`, as `SAVED_WORD_SELECT` picks it. */
const FIRST_PUBLIC_LEVEL_CODE_SQL = Prisma.sql`(SELECT l."code" FROM "WordLevel" wl JOIN "Level" l ON l."id" = wl."levelId" WHERE wl."wordId" = w."id" AND l."status" = 'published' AND l."deletedAt" IS NULL ORDER BY l."orderIndex" LIMIT 1)`;

/**
 * `q` read like `GET /dictionary?query=` (A.5) but as a filter: hanzi
 * substring, compact pinyin key prefix, or a meaning matched at a word start.
 * A query search rejects filters nothing; a Latin query with no usable key
 * (one letter that is not pinyin) matches nothing, as search returns nothing.
 */
function savedWordQueryFilterSql(rawQuery: unknown): Prisma.Sql {
  const query = classifyDictionaryQuery(rawQuery);
  if (query.kind === 'invalid') return Prisma.empty;
  if (query.kind === 'hanzi') {
    return Prisma.sql`AND w."hanzi" LIKE ${`%${escapeLike(query.prefix)}%`}`;
  }
  const matches: Prisma.Sql[] = [];
  if (query.pinyinPrefix) {
    matches.push(
      Prisma.sql`w."pinyinCompact" LIKE ${`${escapeLike(query.pinyinPrefix)}%`}`,
    );
  }
  if (query.meaning) {
    const meaningMatches = [
      meaningColumnMatchSql(Prisma.sql`m."meaningViNormalized"`, query.meaning),
      meaningColumnMatchSql(Prisma.sql`m."meaningEnNormalized"`, query.meaning),
      ...(query.legacyMeaning
        ? [
            meaningColumnMatchSql(
              Prisma.sql`m."meaningViNormalized"`,
              query.legacyMeaning,
            ),
          ]
        : []),
    ];
    matches.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "WordMeaning" m WHERE m."wordId" = w."id" AND (${Prisma.join(meaningMatches, ' OR ')}))`,
    );
  }
  return matches.length > 0
    ? Prisma.sql`AND (${Prisma.join(matches, ' OR ')})`
    : Prisma.sql`AND FALSE`;
}

/**
 * FROM and WHERE over the learner's `"UserWord" uw` joined to public
 * `"Word" w`: a saved word that stopped being public is left out, not an error.
 */
export function savedWordsFromSql(
  userId: number,
  levelCode: string | undefined,
  rawQuery: unknown,
): Prisma.Sql {
  return Prisma.sql`
    FROM "UserWord" uw
    JOIN "Word" w ON w."id" = uw."wordId"
    WHERE uw."userId" = ${userId} AND ${PUBLIC_WORD_SQL}
      ${levelCode ? Prisma.sql`AND ${FIRST_PUBLIC_LEVEL_CODE_SQL} = ${levelCode}` : Prisma.empty}
      ${savedWordQueryFilterSql(rawQuery)}`;
}
