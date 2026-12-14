import { parseReviewed } from './han-viet';
import type { RadicalRow, UnihanCharacterRow } from './unihan-subset';

export type RadicalForm = RadicalRow & { chars: string[] };

const HAN = /^\p{Script=Han}$/u;

/**
 * M3.4d: how a radical is written in each character: 扌 (3 strokes) in 打 but 手 (4) in 拿. Unihan only has the radical
 * number, so `content/hanzi/radical-forms.tsv` (`code<TAB>form<TAB>strokes<TAB>characters`) is drafted and
 * reviewed like the Hán Việt lots (Q493). A character it does not list keeps the form of `unihan/radicals.tsv`.
 */
export function parseRadicalForms(
  text: string,
  characters: readonly UnihanCharacterRow[],
): RadicalForm[] {
  const codeOf = new Map(characters.map((row) => [row.hanzi, row.radicalCode]));
  const seen = new Set<string>();
  return parseReviewed(text)
    .body.split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [code, hanzi, strokes, list, ...rest] = line.split('\t');
      const strokeCount = Number(strokes);
      if (
        !HAN.test(hanzi) ||
        !Number.isInteger(strokeCount) ||
        strokeCount < 1 ||
        !list ||
        rest.length > 0
      )
        throw new Error(`Dạng bộ thủ sai định dạng: ${line}`);
      const chars = [...list];
      for (const char of chars) {
        if (codeOf.get(char) !== code)
          throw new Error(`${char} không thuộc bộ ${code}`);
        if (seen.has(char)) throw new Error(`${char} có hai dạng bộ`);
        seen.add(char);
      }
      return { code: `${code}:${hanzi}`, hanzi, strokeCount, chars };
    });
}
