/** What the dictionary screens show (web learner-dictionary and [id]/page.tsx), M7.7c Pha C. */
import type { SearchItem, WordPage, WordSource } from '../api/dictionary-contract';
import { allVietnamese, displayPinyin, firstVietnamese, vietnameseMeanings } from '../learn/pinyin';

export const NO_VIETNAMESE = 'Chưa có nghĩa tiếng Việt';
export const SEARCH_QUERY_MAX_LENGTH = 64;

/** The query to send, or null for nothing to search. The server does the rest of the validation (A.5). */
export function normalizeSearchQuery(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= SEARCH_QUERY_MAX_LENGTH ? trimmed : null;
}

/** A word id from the route: a positive PostgreSQL int, written plainly. */
export function parseWordId(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= 2_147_483_647 ? id : null;
}

export type WordRow = { id: number; hanzi: string; pinyin: string; meaning: string | null; level: string | null };

export const searchRow = (item: SearchItem): WordRow => ({
  id: item.id,
  hanzi: item.hanzi,
  pinyin: displayPinyin(item),
  meaning: firstVietnamese(item.meanings),
  level: item.level,
});

export const rowLabel = (row: WordRow) => `${row.hanzi} ${row.pinyin}: ${row.meaning ?? NO_VIETNAMESE}${row.level ? `, ${row.level}` : ''}`;

/** Sources of the shown examples, once each (Q-C). */
function uniqueSources(sources: readonly WordSource[]): WordSource[] {
  const seen = new Map(sources.map((source) => [JSON.stringify([source.name, source.version]), source]));
  return [...seen.values()];
}

export function wordView(word: WordPage) {
  const source = word.sources[0] ?? null;
  return {
    id: word.id,
    hanzi: word.hanzi,
    /** Only when it differs from `hanzi` (Q68). */
    traditional: word.traditional !== null && word.traditional !== word.hanzi ? word.traditional : null,
    pinyin: displayPinyin(word),
    vietnamese: allVietnamese(word.meanings),
    meanings: vietnameseMeanings(word.meanings),
    level: word.levels[0]?.name ?? null,
    mediaId: word.audio?.mediaId ?? null,
    source,
    // Q311: the old single `example` only when there are no examples. Q315: Vietnamese only under them.
    examples: word.examples.length
      ? word.examples.map((example) => ({ hanzi: example.hanzi, vi: example.vi?.trim() || null }))
      : word.example
        ? [{ hanzi: word.example, vi: null }]
        : [],
    exampleSources: word.examples.length ? uniqueSources(word.examples.map((example) => example.source)) : source ? [source] : [],
    related: word.related.map(searchRow),
  };
}
export type WordView = ReturnType<typeof wordView>;

/** Only licences the data really carries have a deed (web LICENSE_DEEDS, Q196). */
const LICENSE_DEEDS: Readonly<Record<string, string>> = {
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};

/** "Tên · attribution · giấy phép" when the licence has a deed, else the name alone. */
export function sourceLine(source: WordSource): { text: string; license: { name: string; url: string } | null } {
  const url = source.license ? LICENSE_DEEDS[source.license] : undefined;
  if (!url || !source.license) return { text: source.name, license: null };
  return { text: source.attribution ? `${source.name} · ${source.attribution}` : source.name, license: { name: source.license, url } };
}
