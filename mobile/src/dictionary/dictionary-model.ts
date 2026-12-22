/** What the dictionary screens show (web learner-dictionary and [id]/page.tsx), M7.7c Pha C. */
import type { CharacterPage, HanziInfo, SearchItem, WordPage, WordSource } from '../api/dictionary-contract';
import type { Point } from '../learn/strokes';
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
    hanViet: word.hanViet,
    characters: word.characters,
  };
}
export type WordView = ReturnType<typeof wordView>;

export type Fact = { label: string; lines: string[] };

/** "子 (tử) · 3 nét"; no brackets while the name of the radical is not approved (web radicalText). */
const radicalLine = ({ hanzi, hanViet, strokeCount }: NonNullable<HanziInfo['radical']>) => `${hanzi}${hanViet ? ` (${hanViet})` : ''} · ${strokeCount} nét`;

/** Âm Hán Việt, Bộ thủ, Số nét (M3.4d, web WordFacts): a row without data is left out; several characters get a line each. */
export function wordFacts(hanViet: string | null, characters: readonly HanziInfo[]): Fact[] {
  const lead = (hanzi: string) => (characters.length > 1 ? `${hanzi}: ` : '');
  return [
    { label: 'Âm Hán Việt', lines: hanViet ? [hanViet] : [] },
    { label: 'Bộ thủ', lines: characters.flatMap(({ hanzi, radical }) => (radical ? [lead(hanzi) + radicalLine(radical)] : [])) },
    { label: 'Số nét', lines: characters.flatMap(({ hanzi, strokeCount }) => (strokeCount === null ? [] : [`${lead(hanzi)}${strokeCount} nét`])) },
  ].filter((fact) => fact.lines.length > 0);
}

/** The API lists every character of a word; one nobody has data for has no Hán tự page (404). */
export const hasHanziPage = (c: HanziInfo) => c.strokeCount !== null || c.radical !== null || c.hanViet !== null;

/** One Han character from the route, or null. */
export const parseHanzi = (raw: string | undefined): string | null => (raw && /^\p{Script=Han}$/u.test(raw) ? raw : null);

/** Chi tiết Hán tự as the web page shows it: every HSK reading, or the first one when none is in HSK. */
export function characterView(page: CharacterPage) {
  const hsk = page.entries.filter((entry) => entry.level !== null);
  const readings = hsk.length ? hsk : page.entries.slice(0, 1);
  const main = readings[0];
  return {
    hanzi: page.hanzi,
    pinyin: [...new Set(readings.map(displayPinyin))].join(', ') || null,
    vietnamese: allVietnamese(readings.flatMap((r) => r.meanings)),
    level: main?.level ?? null,
    mediaId: readings.find((r) => r.audio)?.audio?.mediaId ?? null,
    facts: wordFacts(page.hanViet, [page]),
    strokes: page.strokes,
    // Brush paths for "Phát hoạt hình" (Q570); only when there is one per stroke.
    medians:
      page.medians && page.medians.length === page.strokes?.length ? page.medians.map((m) => m.map(([x, y]): Point => [x!, y!])) : null,
    strokeSource: page.strokeSource ? { ...page.strokeSource, attribution: page.strokeSource.attribution || page.strokeSource.name } : null,
    words: page.words.map(searchRow),
  };
}
export type CharacterView = ReturnType<typeof characterView>;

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
