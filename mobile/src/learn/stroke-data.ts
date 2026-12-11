import { requestJson } from '../api/client';
import { type CharacterStrokes, parseCharacterStrokes } from '../api/stroke-contract';
import type { AuthSession } from '../auth/session';
import type { Point } from './strokes';

export type StrokeCharacter = { hanzi: string; strokes: string[]; medians: Point[][] };

export type StrokeSource = {
  code: string;
  name: string | null;
  license: string | null;
  attribution: string;
  referenceUrl: string | null;
};

export type WordStrokes = { characters: StrokeCharacter[]; sources: StrokeSource[] };

/** null: the word cannot be written (a character without strokes, or a failed read). */
export type StrokeCache = Map<string, Promise<WordStrokes | null>>;

function toCharacter({ hanzi, strokes, medians }: CharacterStrokes['characters'][number]): StrokeCharacter | null {
  if (!strokes?.length || strokes.length !== medians?.length || medians.some((m) => m.length < 2)) return null;
  return { hanzi, strokes, medians: medians.map((m) => m.map(([x, y]): Point => [x!, y!])) };
}

function toSource({ code, name, license, attribution, referenceUrl }: CharacterStrokes['sources'][number]): StrokeSource[] {
  // The board credits the source in its own words; the name when it has none.
  const credit = attribution || name;
  if (!credit) return [];
  const link = referenceUrl && /^https?:\/\//.test(referenceUrl) ? referenceUrl : null;
  return [{ code, name, license, attribution: credit, referenceUrl: link }];
}

/** Every character of `hanzi` has strokes, in word order, or null (Viết stays hidden). */
function toWordStrokes(hanzi: string, data: CharacterStrokes): WordStrokes | null {
  const byHanzi = new Map(data.characters.map((raw) => [raw.hanzi, toCharacter(raw)]));
  const characters: StrokeCharacter[] = [];
  for (const char of hanzi) {
    const character = byHanzi.get(char);
    if (!character) return null;
    characters.push(character);
  }
  return { characters, sources: data.sources.flatMap(toSource) };
}

export const NO_STROKES = 'Chưa có dữ liệu nét cho từ này.';
export const STROKES_FAILED = 'Không tải được nét chữ. Vui lòng thử lại.';

const HAN = /^\p{Script=Han}{1,16}$/u;
/** api.md A.5 answers 400 above 8 distinct characters: such a word has no board. */
const MAX_DISTINCT = 8;

/** null: the word has no (complete) stroke data. A failed read rejects. */
export function readWordStrokes(session: Pick<AuthSession, 'request'>, hanzi: string): Promise<WordStrokes | null> {
  if (!HAN.test(hanzi) || new Set(hanzi).size > MAX_DISTINCT) return Promise.resolve(null);
  return requestJson(session, `/dictionary/characters/strokes?hanzi=${encodeURIComponent(hanzi)}`, parseCharacterStrokes).then((data) =>
    toWordStrokes(hanzi, data),
  );
}

/** One read per word for the whole unit; failures are cached too (no retry loop). */
export function loadWordStrokes(
  session: Pick<AuthSession, 'request'>,
  cache: StrokeCache,
  hanzi: string,
): Promise<WordStrokes | null> {
  const known = cache.get(hanzi);
  if (known) return known;
  const pending = readWordStrokes(session, hanzi).catch(() => null);
  cache.set(hanzi, pending);
  return pending;
}
