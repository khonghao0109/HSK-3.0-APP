import type { PrismaClient } from '@prisma/client';

import { normalizePinyin } from '../../common/utils/normalize-pinyin';

/**
 * M2.9b (Q494): measure words of HSK words from the `CL:` notes of CC-CEDICT (`CL:本[ben3],冊|册[ce4]`), the dictionary
 * the words come from. Both ends are `Word` rows; a measure word without a row is reported, not created.
 */
export const CEDICT_SOURCE_CODE = 'CC_CEDICT_2026_05_04';

export type MeasureWord = { hanzi: string; pinyinTone: string };
/** Simplified form -> its entries, also those without `CL:` (they decide which tone a word follows). */
export type CedictEntries = Map<
  string,
  { pinyinTone: string; measureWords: MeasureWord[] }[]
>;

const LINE = /^\S+ (\S+) \[(.+?)\] \/(.+)\//u;
/** A list is a sense of its own (`/CL:本[ben3],冊|册[ce4]/`) or a note inside one (`/cat (CL:隻|只[zhi1])/`). */
const LIST = /CL:((?:[^,;()/[\]\s]+\[[^\]]+\],?)+)/gu;
const ITEM = /(?:[^,|[\]]+\|)?([^,|[\]]+)\[([^\]]+)\]/gu;

export function parseCedictMeasureWords(text: string): CedictEntries {
  const entries: CedictEntries = new Map();
  for (const line of text.split('\n')) {
    const match = line.startsWith('#') ? null : LINE.exec(line);
    if (!match) continue;
    const [, hanzi, pinyin, senses] = match;
    const measureWords = [...senses.matchAll(LIST)].flatMap(([, list]) =>
      [...list.matchAll(ITEM)].map(([, form, tone]) => ({
        hanzi: form,
        pinyinTone: tone.toLowerCase(),
      })),
    );
    const own = entries.get(hanzi) ?? [];
    own.push({ pinyinTone: pinyin.toLowerCase(), measureWords });
    entries.set(hanzi, own);
  }
  return entries;
}

type ReadWord = { hanzi: string; pinyin: string; pinyinTone: string | null };

const toneless = (pinyin: string) => normalizePinyin(pinyin).replace(/ /g, '');

/** Measure words of `word` in CC-CEDICT order: the entry with the same tones, else the same toneless reading. */
export function measureWordsOf(
  word: ReadWord,
  entries: CedictEntries,
): MeasureWord[] {
  const own = entries.get(word.hanzi) ?? [];
  const exact = own.filter(
    (entry) => entry.pinyinTone === word.pinyinTone?.toLowerCase(),
  );
  const key = toneless(word.pinyinTone ?? word.pinyin);
  const chosen =
    exact.length > 0
      ? exact
      : own.filter((entry) => toneless(entry.pinyinTone) === key);
  const seen = new Set<string>();
  return chosen
    .flatMap((entry) => entry.measureWords)
    .filter((m) => {
      const id = `${m.hanzi}[${m.pinyinTone}]`;
      return seen.has(id) ? false : seen.add(id);
    });
}

export type MeasureWordImportResult = {
  /** HSK words that end with at least one measure word of this source. */
  words: number;
  created: number;
  updated: number;
  removed: number;
  unchanged: number;
  /** Measure words of CC-CEDICT that are not a `Word`. */
  missing: string[];
};

/** Idempotent; rows of another source are never changed. */
export async function importMeasureWords(
  prisma: PrismaClient,
  entries: CedictEntries,
): Promise<MeasureWordImportResult> {
  const source = await prisma.dataSource.findUnique({
    where: { code: CEDICT_SOURCE_CODE },
    select: { id: true },
  });
  if (!source)
    throw new Error(`Thiếu DataSource ${CEDICT_SOURCE_CODE} (chạy migrate)`);
  const read = { id: true, hanzi: true, pinyin: true, pinyinTone: true };
  const words = await prisma.word.findMany({
    where: { wordLevels: { some: {} }, deletedAt: null },
    select: { ...read, measureWords: true },
    orderBy: { id: 'asc' },
  });
  const wanted = words.map((word) => ({
    word,
    measureWords: measureWordsOf(word, entries),
  }));
  const candidates = await prisma.word.findMany({
    where: {
      hanzi: {
        in: [
          ...new Set(wanted.flatMap((w) => w.measureWords.map((m) => m.hanzi))),
        ],
      },
      deletedAt: null,
    },
    select: read,
    orderBy: { id: 'asc' },
  });
  const resolve = (m: MeasureWord): number | undefined => {
    const same = candidates.filter((row) => row.hanzi === m.hanzi);
    return (
      same.find((row) => row.pinyinTone?.toLowerCase() === m.pinyinTone) ??
      same.find(
        (row) =>
          toneless(row.pinyinTone ?? row.pinyin) === toneless(m.pinyinTone),
      )
    )?.id;
  };

  // A word that left HSK or was deleted keeps no row of this source.
  const orphans = await prisma.wordMeasureWord.deleteMany({
    where: {
      dataSourceId: source.id,
      word: {
        OR: [{ deletedAt: { not: null } }, { wordLevels: { none: {} } }],
      },
    },
  });

  const result: MeasureWordImportResult = {
    words: 0,
    created: 0,
    updated: 0,
    removed: orphans.count,
    unchanged: 0,
    missing: [],
  };
  const missing = new Set<string>();
  for (const { word, measureWords } of wanted) {
    const ids: number[] = [];
    for (const m of measureWords) {
      const id = resolve(m);
      if (id === undefined) missing.add(`${m.hanzi}[${m.pinyinTone}]`);
      // 个 is no measure word of itself (CHECK WordMeasureWord_not_self_check).
      else if (id !== word.id && !ids.includes(id)) ids.push(id);
    }
    if (ids.length > 0) result.words += 1;
    const stale = word.measureWords.filter(
      (row) =>
        row.dataSourceId === source.id && !ids.includes(row.measureWordId),
    );
    if (stale.length > 0) {
      await prisma.wordMeasureWord.deleteMany({
        where: { id: { in: stale.map((row) => row.id) } },
      });
      result.removed += stale.length;
    }
    for (const [orderIndex, measureWordId] of ids.entries()) {
      const current = word.measureWords.find(
        (row) => row.measureWordId === measureWordId,
      );
      if (!current) {
        await prisma.wordMeasureWord.create({
          data: {
            wordId: word.id,
            measureWordId,
            orderIndex,
            dataSourceId: source.id,
          },
        });
        result.created += 1;
      } else if (
        current.dataSourceId === source.id &&
        current.orderIndex !== orderIndex
      ) {
        await prisma.wordMeasureWord.update({
          where: { id: current.id },
          data: { orderIndex },
        });
        result.updated += 1;
      } else result.unchanged += 1;
    }
  }
  result.missing = [...missing];
  return result;
}
