// The syllable inventory is static data owned by the textbook importer (CC-CEDICT readings).
import { syllableKind } from '../../modules/content-pilot/textbook-pinyin-tone';

/**
 * M3.7 (R9, Q455): tolerant comparison of a pinyin dictation answer. Accepts
 * tone marks or numbers (0 and 5 are neutral), v / ü / u: for ü, any case,
 * apostrophes, spaces, hyphens and punctuation between syllables. Accepts the
 * 一 and 不 sandhi tones and a second tone for a third tone before another
 * third tone. Right syllables with a wrong tone is its own outcome; Q455 still
 * marks it wrong. Like the textbook importer, a 儿 may be the `r` joined to the
 * syllable before it (`nǎr`, `nar3`: the tone belongs to that syllable) and
 * `n`/`m`/`ng` with a tone are syllables (嗯 `ńg`). Where the answer has 儿化,
 * the learner may type the joined `r` or a separate `er`, in any tone.
 */
export type PinyinVerdict = 'exact' | 'tone_mismatch' | 'wrong';

export type PinyinSyllable = { base: string; tone: number };

/** Longest dictation answer a learner may send; also bounds the pinyin split work. */
export const DICTATION_MAX_INPUT_LENGTH = 512;

/**
 * Characters the learner types for this pinyin in its longest accepted form:
 * tone numbers and one space between syllables (`ni3 hao3`, a joined `r`).
 */
export function typedPinyinLength(
  syllables: readonly PinyinSyllable[],
): number {
  return syllables.reduce(
    (sum, { base }, i) =>
      sum + (base === 'r' ? 1 : base.length + 1) + (i > 0 ? 1 : 0),
    0,
  );
}

/** Syllables longer than this do not exist (`zhuang`, `chuang`, `shuang`). */
const MAX_SYLLABLE_LENGTH = 6;
/** Splits kept per answer; with the expected-base filter only tone placement can differ. */
const MAX_CUTS = 32;
const NEUTRAL = 5;
const TONE_BY_MARK: Readonly<Record<string, number>> = {
  '̄': 1,
  '́': 2,
  '̌': 3,
  '̀': 4,
};
const HAN = /\p{Script=Han}/u;
const SEPARATOR = /[\s'’‘\-\p{P}]/u;

type Parsed = {
  letters: string[];
  marks: Array<number | undefined>;
  /** Index before which a syllable must end. */
  boundaries: Set<number>;
  /** Boundaries typed as a space or punctuation, not as a tone number. */
  separators: Set<number>;
  /** Tone number typed right after the letter at index - 1. */
  digits: Map<number, number>;
};

type Toned = { base: string; tone: number | undefined };

function parse(text: string): Parsed | null {
  const parsed: Parsed = {
    letters: [],
    marks: [],
    boundaries: new Set(),
    separators: new Set(),
    digits: new Map(),
  };
  const { letters, marks, boundaries, separators, digits } = parsed;
  let prev = '';
  for (const char of text.normalize('NFKC').normalize('NFD').toLowerCase()) {
    const last = letters.length - 1;
    const afterBareU = prev === 'u';
    prev = char;
    if (char in TONE_BY_MARK) {
      if (last < 0 || marks[last] !== undefined) return null;
      marks[last] = TONE_BY_MARK[char];
    } else if (char === '̈') {
      if (letters[last] !== 'u') return null;
      letters[last] = 'v';
    } else if (char === ':' && afterBareU) {
      // Only `u:` right after the letter is ü; any other colon (`qu4：`,
      // `bù：`, `ni3 hao3：`) is punctuation below.
      letters[last] = 'v';
    } else if (/[a-z]/u.test(char)) {
      letters.push(char);
      marks.push(undefined);
    } else if (/[0-5]/u.test(char)) {
      if (last < 0 || digits.has(letters.length)) return null;
      digits.set(letters.length, char === '0' ? NEUTRAL : Number(char));
      boundaries.add(letters.length);
    } else if (SEPARATOR.test(char)) {
      boundaries.add(letters.length);
      separators.add(letters.length);
    } else {
      return null;
    }
  }
  return letters.length === 0 ? null : parsed;
}

/**
 * Ways to split the letters into exactly `count` syllables, at most MAX_CUTS.
 * With `allow`, a syllable must be acceptable at its place, so only candidates
 * for the right answer are counted. A state (position, syllables so far,
 * whether the last syllable has a tone) that once led nowhere is never walked
 * again, so the search is polynomial in the input length.
 */
function cuts(
  parsed: Parsed,
  count: number,
  hanzi: readonly string[],
  allow?: (index: number, base: string) => boolean,
): Toned[][] {
  const { letters, marks, boundaries, separators, digits } = parsed;
  const found: Toned[][] = [];
  const deadEnds = new Set<number>();
  const walk = (start: number, acc: Toned[]): void => {
    if (found.length >= MAX_CUTS || acc.length > count) return;
    if (start === letters.length) {
      if (acc.length === count) found.push(acc.map((s) => ({ ...s })));
      return;
    }
    if (acc.length === count) return;
    const prev = acc[acc.length - 1] as Toned | undefined;
    const state =
      (start * (count + 1) + acc.length) * 2 +
      (prev?.tone === undefined ? 0 : 1);
    if (deadEnds.has(state)) return;
    const before = found.length;
    // `hui4r`: a tone number before the erhua r does not detach it.
    const joined = start > 0 && !separators.has(start);
    const limit = Math.min(letters.length, start + MAX_SYLLABLE_LENGTH);
    for (let end = start + 1; end <= limit; end += 1) {
      // A typed boundary cannot fall inside a syllable.
      if (end > start + 1 && boundaries.has(end - 1)) break;
      const base = letters.slice(start, end).join('');
      const toneMarks = marks
        .slice(start, end)
        .filter((tone) => tone !== undefined);
      const digit = digits.get(end);
      if (toneMarks.length > 1 || (toneMarks.length === 1 && digit)) continue;
      let kind =
        syllableKind(base, toneMarks.length > 0, joined) ??
        (digit === undefined ? null : syllableKind(base, true, joined));
      // Grading only: a toneless n/m/ng where the answer has one is a tone
      // miss (neutral), like any toneless syllable, not a wrong syllable.
      if (
        kind === null &&
        allow &&
        syllableKind(base, true, joined) === 'nasal'
      )
        kind = 'nasal';
      // Grading only: an r after a space or ' may still be the 儿 (`na3 r`);
      // `allow` keeps it to the 儿化 place of the answer.
      if (kind === null && allow && base === 'r' && toneMarks.length === 0)
        kind = 'erhua';
      if (kind === null) continue;
      if (kind === 'erhua' && hanzi[acc.length] !== '儿') continue;
      if (allow && !allow(acc.length, base)) continue;
      if (kind === 'erhua' && prev) {
        // `nar3`: the number after the joined r is the tone of `na`.
        if (digit !== undefined && prev.tone !== undefined) continue;
        if (digit !== undefined) prev.tone = digit;
        acc.push({ base, tone: undefined });
        walk(end, acc);
        acc.pop();
        if (digit !== undefined) prev.tone = undefined;
        continue;
      }
      acc.push({ base, tone: toneMarks[0] ?? digit });
      walk(end, acc);
      acc.pop();
    }
    if (found.length === before) deadEnds.add(state);
  };
  walk(0, []);
  return found;
}

function hanziOf(text: string): string[] {
  return [...text].filter((char) => HAN.test(char));
}

/**
 * The authored pinyin as one toned syllable per hanzi (unmarked = neutral), or
 * null when it is not pinyin, has the wrong syllable count, or splits more than
 * one way (the author must add a space or `'`).
 */
export function parseExpectedPinyin(
  pinyin: string,
  hanzi: string,
): PinyinSyllable[] | null {
  const han = hanziOf(hanzi);
  const parsed = parse(pinyin);
  if (parsed === null || han.length === 0) return null;
  const found = cuts(parsed, han.length, han);
  if (found.length !== 1) return null;
  return found[0].map(({ base, tone }) => ({ base, tone: tone ?? NEUTRAL }));
}

function toneAccepted(
  expected: PinyinSyllable[],
  index: number,
  typed: number,
  hanzi: readonly string[],
): boolean {
  const tone = expected[index].tone;
  if (typed === tone) return true;
  if (hanzi[index] === '一')
    return [1, 2, 4].includes(tone) && [1, 2, 4].includes(typed);
  if (hanzi[index] === '不')
    return [2, 4].includes(tone) && [2, 4].includes(typed);
  // 3-3 sandhi looks past a 儿化 to the next real syllable (哪儿有 nár yǒu).
  let next = index + 1;
  while (next < expected.length && isErhua(expected, next, hanzi)) next += 1;
  return tone === 3 && typed === 2 && expected[next]?.tone === 3;
}

/** A 儿 written as the joined `r`, or as a toneless `er` after a syllable. */
function isErhua(
  expected: readonly PinyinSyllable[],
  index: number,
  hanzi: readonly string[],
): boolean {
  const { base, tone } = expected[index];
  return (
    index > 0 &&
    hanzi[index] === '儿' &&
    (base === 'r' || (base === 'er' && tone === NEUTRAL))
  );
}

const RANK: Record<PinyinVerdict, number> = {
  exact: 2,
  tone_mismatch: 1,
  wrong: 0,
};

export function comparePinyin(
  answer: { hanzi: string; pinyin: string },
  input: string,
): PinyinVerdict {
  const expected = parseExpectedPinyin(answer.pinyin, answer.hanzi);
  const parsed = parse(input);
  if (expected === null || parsed === null) return 'wrong';
  const hanzi = hanziOf(answer.hanzi);
  let best: PinyinVerdict = 'wrong';
  const allow = (index: number, base: string): boolean =>
    base === expected[index].base ||
    (isErhua(expected, index, hanzi) && (base === 'r' || base === 'er'));
  for (const cut of cuts(parsed, expected.length, hanzi, allow)) {
    const verdict = cut.every(
      (syllable, i) =>
        isErhua(expected, i, hanzi) ||
        toneAccepted(expected, i, syllable.tone ?? NEUTRAL, hanzi),
    )
      ? 'exact'
      : 'tone_mismatch';
    if (RANK[verdict] > RANK[best]) best = verdict;
  }
  return best;
}
