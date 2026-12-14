import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadHanziInfo } from './hanzi-info-files';
import { HSK_WORD_LISTS, hskCharacters } from './hanzi-graphics-subset';
import {
  buildUnihanSubset,
  parseRadicals,
  parseUnihanCharacters,
} from './unihan-subset';

const IRG = [
  '# comment',
  'U+5B66\tkRSUnicode\t39.5',
  'U+5B66\tkTotalStrokes\t8',
  "U+8BF4\tkRSUnicode\t149'.7",
  'U+5F00\tkRSUnicode\t55.1 1.3',
  'U+5B50\tkTotalStrokes\t3',
  'U+8BA0\tkTotalStrokes\t2',
  'U+5EFE\tkTotalStrokes\t3',
  'U+4E00\tkRSUnicode\t1.0',
].join('\n');
const RADICALS = [
  '# comment',
  '1; 2F00; 4E00',
  '39; 2F26; 5B50',
  '55; 2F36; 5EFE',
  "149'; 2EC8; 8BA0",
].join('\n');

describe('Unihan subset (M3.4d, Q494)', () => {
  it('keeps the first kRSUnicode radical of each character and only the radicals used', () => {
    const built = buildUnihanSubset(IRG, RADICALS, new Set('说学开'));
    expect(built.characters).toBe("学\t39\n开\t55\n说\t149'\n");
    expect(built.radicals).toBe("39\t子\t3\n55\t廾\t3\n149'\t讠\t2\n");
  });

  it('stops when a character or a radical is missing', () => {
    expect(() => buildUnihanSubset(IRG, RADICALS, new Set('学们'))).toThrow(
      '们',
    );
    expect(() =>
      buildUnihanSubset(IRG, RADICALS.replace('39;', '40;'), new Set('学')),
    ).toThrow('39');
  });

  it.each([
    ['two columns', '39\t子\n'],
    ['bad strokes', '39\t子\t0\n'],
    ['bad code', '39a\t子\t3\n'],
    ['duplicate', '39\t子\t3\n39\t子\t3\n'],
  ])('refuses radicals with %s', (_, text) => {
    expect(() => parseRadicals(text)).toThrow(/dòng \d/u);
  });

  it('refuses a character whose radical is unknown', () => {
    const radicals = parseRadicals('39\t子\t3\n');
    expect(() => parseUnihanCharacters('说\t149\n', radicals)).toThrow('149');
  });

  it('the committed extract covers every HSK 1-9 character', () => {
    const root = join(__dirname, '../../..');
    const dir = join(root, 'content/hanzi/unihan');
    const radicals = parseRadicals(
      readFileSync(join(dir, 'radicals.tsv'), 'utf8'),
    );
    const characters = parseUnihanCharacters(
      readFileSync(join(dir, 'characters.tsv'), 'utf8'),
      radicals,
    );
    const hsk = hskCharacters(
      HSK_WORD_LISTS.map((name) =>
        readFileSync(join(root, 'scripts/dictionary/raw', name), 'utf8'),
      ),
    );
    expect(new Set(characters.map((row) => row.hanzi))).toEqual(hsk);
    expect(characters.find((row) => row.hanzi === '学')?.radicalCode).toBe(
      '39',
    );
    expect(radicals.find((row) => row.code === "149'")).toEqual({
      code: "149'",
      hanzi: '讠',
      strokeCount: 2,
    });
  });

  it('gives a radical the stroke count that the app draws for the same character', () => {
    const root = join(__dirname, '../../../content/hanzi');
    const graphics = join(root, 'makemeahanzi/graphics-hsk1-9');
    const drawn = new Map(
      readdirSync(graphics)
        .filter((name) => name.endsWith('.jsonl'))
        .flatMap((name) =>
          readFileSync(join(graphics, name), 'utf8').trim().split('\n'),
        )
        .map((line): [string, number] => {
          const row = JSON.parse(line) as {
            character: string;
            strokes: string[];
          };
          return [row.character, row.strokes.length];
        }),
    );
    const info = loadHanziInfo(
      root,
      (file) => readFileSync(file, 'utf8'),
      (dir) => readdirSync(dir),
    );
    const strokesOf = new Map(
      info.radicals.map((row) => [row.code, row.strokeCount]),
    );
    // A part never has more strokes than the character it is in.
    expect(
      info.characters.filter(
        (row) => strokesOf.get(row.radicalCode)! > drawn.get(row.hanzi)!,
      ),
    ).toEqual([]);
    const radicals = info.radicals.filter((row) => drawn.has(row.hanzi));
    expect(radicals.length).toBeGreaterThan(100);
    expect(
      radicals.filter((row) => drawn.get(row.hanzi) !== row.strokeCount),
    ).toEqual([]);
    for (const hanzi of ['户', '青', '骨', '黄', '王', '月', '母', '川'])
      expect(radicals.map((row) => row.hanzi)).toContain(hanzi);
  });
});
