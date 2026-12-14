import { join } from 'node:path';

import { parseHanVietLot } from './han-viet';
import type { HanziInfo } from './hanzi-info-import';
import { parseRadicalForms } from './radical-forms';
import { parseRadicals, parseUnihanCharacters } from './unihan-subset';

const LOT_FILE = /^lot-\d{2}\.tsv$/u;

/** Reads and checks every file of `content/hanzi` the import needs; a character may be in one lot only. */
export function loadHanziInfo(
  root: string,
  read: (file: string) => string,
  list: (dir: string) => string[],
): HanziInfo {
  const radicals = parseRadicals(read(join(root, 'unihan/radicals.tsv')));
  const characters = parseUnihanCharacters(
    read(join(root, 'unihan/characters.tsv')),
    radicals,
  );
  const dir = join(root, 'han-viet');
  const known = new Set(characters.map((row) => row.hanzi));
  const readings = new Map<string, string[]>();
  for (const file of list(dir)
    .filter((name) => LOT_FILE.test(name))
    .sort()) {
    for (const [hanzi, values] of parseHanVietLot(read(join(dir, file)))
      .readings) {
      if (!known.has(hanzi))
        throw new Error(`${file}: ${hanzi} không phải chữ HSK`);
      if (readings.has(hanzi)) throw new Error(`${file}: trùng ${hanzi}`);
      readings.set(hanzi, values);
    }
  }
  const names = parseHanVietLot(read(join(dir, 'radicals.tsv'))).readings;
  const forms = parseRadicalForms(
    read(join(root, 'radical-forms.tsv')),
    characters,
  );
  const formOf = new Map(
    forms.flatMap(({ code, chars }) => chars.map((hanzi) => [hanzi, code])),
  );
  return {
    radicals: [
      ...radicals,
      ...forms.map(({ code, hanzi, strokeCount }) => ({
        code,
        hanzi,
        strokeCount,
      })),
    ],
    characters: characters.map(({ hanzi, radicalCode }) => ({
      hanzi,
      radicalCode: formOf.get(hanzi) ?? radicalCode,
    })),
    radicalNames: new Map([
      ...names,
      // "64:扌" has the name of radical 64.
      ...forms.map(({ code }): [string, string[]] => [
        code,
        names.get(code.split(':')[0]) ?? [],
      ]),
    ]),
    readings,
  };
}
