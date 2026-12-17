import { parseExpectedPinyin } from '../../common/utils/dictation-pinyin';

export type ExpectedTone = {
  char: string;
  /** Place among the Han characters of the text. */
  index: number;
  /** As written; 5 is neutral. */
  tone: number;
  /** Letters without the tone, as `parseExpectedPinyin` writes them. */
  base: string;
  /** The tone to say after sandhi. */
  spoken: number;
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
  return spoken.map(({ char, index, base, tone }, i) => {
    const said = sandhi(char, tone, spoken[i + 1]?.tone);
    // 一 and 不 also count in their dictionary tone.
    const own = tone === 5 ? tone : ({ 一: 1, 不: 4 }[char] ?? tone);
    const accepted = [...new Set([tone, own, said])];
    const ordinal = char === '一' && ORDINAL.includes(spoken[i + 1]?.char);
    return {
      char,
      index,
      base,
      tone,
      // 一 or 不 written in another tone (bú shi): the pinyin already shows the sandhi.
      spoken: ordinal || tone !== own ? tone : said,
      accepted,
    };
  });
}

/** Before these 一 is an ordinal or a digit (一月, 一流), said as written; the sandhi tone still counts. */
const ORDINAL = '一二月号楼级等流';

function sandhi(char: string, tone: number, next?: number): number {
  if (char === '一' && tone !== 5) {
    if (next === undefined) return 1;
    // 一个, 一下: tone 2 when the neutral syllable comes from a fourth tone, which pinyin does not show.
    return next === 4 || next === 5 ? 2 : 4;
  }
  if (char === '不' && tone !== 5) return next === 4 ? 2 : 4;
  return tone === 3 && next === 3 ? 2 : tone;
}
