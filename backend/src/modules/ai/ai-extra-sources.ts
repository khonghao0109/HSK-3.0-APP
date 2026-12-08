import { Prisma } from '@prisma/client';

import {
  AI_WORD_HAS_MEANING_WHERE,
  AI_WORD_SELECT,
  aiWordSource,
} from '../ai-export/ai-content-export';
import {
  classifyDictionaryQuery,
  PINYIN_RANK_SQL,
  pinyinToneMatchSql,
} from '../dictionary/dictionary-search-query';
import {
  MIN_PUBLIC_LEVEL_ORDER_SQL,
  PUBLIC_WORD_SQL,
  PUBLIC_WORD_WHERE,
} from '../dictionary/public-word.policy';
import type { RagExtraSource } from './ai-rag-payload';

/**
 * chat-spec §3.1: dictionary entries the learner's message names exactly, sent
 * along as context because most of the dictionary is not in the ingest.
 */
export type ExtraSourceCandidate =
  | { kind: 'hanzi'; hanzi: string }
  | { kind: 'pinyin'; key: string; tonePattern: string };

const MAX_WORDS = 5;
const WORDS_PER_PINYIN = 2;
/**
 * shortcut: only the first twenty candidates of a message are looked up (one
 * subquery each), upgrade if learners paste whole word lists.
 */
const MAX_CANDIDATES = 20;

// A colon always ends a token: "vi du:ma3" names ma3, and "u:" is not a way
// to write ü here ("nü3" and "nv3" are; lead, M7.4c5b).
const TOKEN = /\p{Script=Han}+|[\p{Script=Latin}\p{M}\d']+/gu;
const HAN = /^\p{Script=Han}/u;
// A macron or a caron on a vowel (over the diaeresis of ü too), as NFD marks:
// Vietnamese has neither. Acute and grave are Vietnamese tone marks too, so
// "bà" and "má" are never pinyin.
const SURELY_PINYIN_MARK = /[aeiou]\u0308?[\u0304\u030c]/iu;
// "xi3huan1", "xi1'an1", "nv3": every syllable has a vowel and ends in its
// tone number, so "HSK3" and "B1" are not pinyin. One letter and one digit
// ("A2", "a1", "e4", "ü4", "v4") is a level name, never a syllable (lead,
// M7.4c5b).
// shortcut: "ipad3", "level5" and the like still read as numbered pinyin (one
// lookup that matches no word), upgrade if they ever pull a word in.
const NUMBERED_PINYIN = /^(?!.[1-5]$)(?:[a-zü]*[aeiouüv][a-zü]*[1-5]'?)+$/iu;
// What `pinyinCompact` holds (ü as "u:"); a key with anything else matches no
// word.
const PINYIN_KEY = /^[a-z:]+$/u;

/** Pure: what to look up, in order of first appearance, each once. */
export function extraSourceCandidates(message: string): ExtraSourceCandidate[] {
  const found = new Map<string, ExtraSourceCandidate>();
  for (const [raw] of message.normalize('NFC').matchAll(TOKEN)) {
    if (HAN.test(raw)) {
      found.set(`hanzi ${raw}`, { kind: 'hanzi', hanzi: raw });
      continue;
    }
    const token = raw.replace(/^'+|'+$/gu, '');
    if (
      !SURELY_PINYIN_MARK.test(token.normalize('NFD')) &&
      !NUMBERED_PINYIN.test(token)
    )
      continue;
    // The dictionary's own reading of a pinyin query: key and tones.
    const query = classifyDictionaryQuery(token);
    if (
      query.kind === 'latin' &&
      query.pinyinPrefix &&
      PINYIN_KEY.test(query.pinyinPrefix) &&
      query.pinyinTonePattern !== null
    )
      found.set(`pinyin ${query.pinyinPrefix} ${query.pinyinTonePattern}`, {
        kind: 'pinyin',
        key: query.pinyinPrefix,
        tonePattern: query.pinyinTonePattern,
      });
  }
  return [...found.values()].slice(0, MAX_CANDIDATES);
}

/** The two reads of the lookup; the Prisma client fits. */
export type ExtraSourceDb = {
  $queryRaw<T>(sql: Prisma.Sql): PromiseLike<T>;
  word: {
    findMany(args: {
      where: Prisma.WordWhereInput;
      select: typeof AI_WORD_SELECT;
    }): PromiseLike<Parameters<typeof aiWordSource>[0][]>;
  };
};

/** `AI_WORD_HAS_MEANING_WHERE` over `"Word" w`: keep both in step. */
const AI_WORD_HAS_MEANING_SQL = Prisma.sql`EXISTS (SELECT 1 FROM "WordMeaning" am WHERE am."wordId" = w."id" AND am."meaningVi" IS NOT NULL)`;

/** Ids of the public words the candidates name, best first per candidate. */
function lookupSql(candidates: ExtraSourceCandidate[]): Prisma.Sql {
  const one = (
    position: number,
    match: Prisma.Sql,
    rank: Prisma.Sql,
    limit: number,
  ) => Prisma.sql`(
    SELECT ${position}::int AS "position", w."id",
      (row_number() OVER (ORDER BY ${rank}))::int AS "rank"
    FROM "Word" w
    WHERE ${PUBLIC_WORD_SQL} AND ${AI_WORD_HAS_MEANING_SQL} AND ${match}
    ORDER BY "rank" LIMIT ${limit})`;
  // Wrapped: one parenthesised SELECT may not be ordered a second time.
  return Prisma.sql`SELECT "id" FROM (${Prisma.join(
    candidates.map((candidate, position) =>
      candidate.kind === 'hanzi'
        ? one(
            position,
            Prisma.sql`w."hanzi" = ${candidate.hanzi}`,
            // What the search's hanzi ranking is among equal spellings.
            Prisma.sql`${MIN_PUBLIC_LEVEL_ORDER_SQL} ASC NULLS LAST, w."id"`,
            MAX_WORDS,
          )
        : one(
            position,
            // The whole key, and every tone the learner gave.
            Prisma.sql`w."pinyinCompact" = ${candidate.key} AND ${pinyinToneMatchSql(candidate.tonePattern)}`,
            PINYIN_RANK_SQL,
            WORDS_PER_PINYIN,
          ),
    ),
    ' UNION ALL ',
  )}) AS matched ORDER BY "position", "rank"`;
}

/**
 * At most five entries, in the order the message names them. Two queries at
 * most, none when the message names nothing (learner messages in Vietnamese
 * mostly do not).
 */
export async function loadExtraSources(
  prisma: ExtraSourceDb,
  message: string,
): Promise<RagExtraSource[]> {
  const candidates = extraSourceCandidates(message);
  if (candidates.length === 0) return [];
  const matches = await prisma.$queryRaw<{ id: number }[]>(
    lookupSql(candidates),
  );
  const ids = [...new Set(matches.map(({ id }) => id))].slice(0, MAX_WORDS);
  if (ids.length === 0) return [];
  const words = await prisma.word.findMany({
    // AND, not spread: the public policy is checked again where the text is read.
    where: {
      AND: [PUBLIC_WORD_WHERE, AI_WORD_HAS_MEANING_WHERE, { id: { in: ids } }],
    },
    select: AI_WORD_SELECT,
  });
  const byId = new Map(words.map((word) => [word.id, word]));
  return ids.flatMap((id) => {
    const word = byId.get(id);
    return word ? [{ key: `word:${String(id)}`, ...aiWordSource(word) }] : [];
  });
}
