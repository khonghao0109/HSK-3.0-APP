import { parseExpectedPinyin } from '../../common/utils/dictation-pinyin';

export type ExpectedTone = {
  char: string;
  /** Place among the Han characters of the text. */
  index: number;
  /** As written; 5 is neutral. */
  tone: number;
  /** Tones that count as right: the written one first, then its sandhi variants (Q500). */
  accepted: number[];
};

/**
 * The tones to say for a text and its pinyin, or null when they do not match. 3-3, 一 and 不 accept
 * both the dictionary tone and the sandhi one. A 儿 that only colours the syllable before it
 * (儿化) has no tone of its own and is left out.
 */
export function expectedTones(
  hanzi: string,
  pinyin: string,
): ExpectedTone[] | null {
  const parsed = parseExpectedPinyin(pinyin, hanzi);
  if (parsed === null) return null;
  const chars = [...hanzi].filter((char) => /\p{Script=Han}/u.test(char));
  const spoken = parsed
    .map(({ base, tone }, index) => ({ char: chars[index], index, base, tone }))
    .filter(
      ({ char, base, tone, index }) =>
        !(index > 0 && char === '儿' && (base === 'r' || tone === 5)),
    );
  return spoken.map(({ char, index, tone }, i) => ({
    char,
    index,
    tone,
    accepted: [
      ...new Set([tone, ...variants(char, tone, spoken[i + 1]?.tone)]),
    ],
  }));
}

function variants(char: string, tone: number, next?: number): number[] {
  if (char === '一' && tone !== 5) {
    if (next === undefined) return [1];
    // 一个, 一下: tone 2 when the neutral syllable comes from a fourth tone, which pinyin does not show.
    if (next === 5) return [1, 2];
    return [1, next === 4 ? 2 : 4];
  }
  if (char === '不' && tone !== 5) return next === 4 ? [4, 2] : [4];
  return tone === 3 && next === 3 ? [2] : [];
}
