/**
 * M3.4d (Q494): radicals of the HSK 1-9 characters from the Unicode Unihan database (`kRSUnicode`, `kTotalStrokes`) and
 * `CJKRadicals.txt`, Unicode License v3. Only the extract under `content/hanzi/unihan/` is kept in the repo.
 */

/** sha256 of the Unicode 17.0.0 files the extract is built from (SOURCE.md). */
export const UNIHAN_SHA256 = {
  irgSources:
    'd1c817dd7db84295dab0643c277d97c2fa742c245f8824e6736c2a0935095325',
  cjkRadicals:
    '826f83be25cd18fb8a5015a514704504e1982e840ea14d058bf583e1cc620c83',
} as const;

export type RadicalRow = { code: string; hanzi: string; strokeCount: number };
export type UnihanCharacterRow = { hanzi: string; radicalCode: string };

/**
 * Radicals whose Unihan ideograph or stroke count is not what simplified characters have. CJKRadicals.txt gives 戶, 靑,
 * 黃, and 匸, 夊, 艸, 辵, 邑, 阜, which no simplified character contains; kTotalStrokes counts 骨 (10) and 廴 (3) the Taiwan way,
 * mainland writing and the stroke data of the app have 9 and 2. A radical with several forms: `radical-forms.ts`.
 */
const MAINLAND: Record<string, { hanzi: string; strokes: string }> = {
  '23': { hanzi: '匚', strokes: '2' },
  '35': { hanzi: '夂', strokes: '3' },
  '54': { hanzi: '廴', strokes: '2' },
  '63': { hanzi: '户', strokes: '4' },
  '140': { hanzi: '艹', strokes: '3' },
  '162': { hanzi: '辶', strokes: '3' },
  '163': { hanzi: '阝', strokes: '2' },
  '170': { hanzi: '阝', strokes: '2' },
  '174': { hanzi: '青', strokes: '8' },
  '188': { hanzi: '骨', strokes: '9' },
  '201': { hanzi: '黄', strokes: '11' },
};

const RADICAL_CODE = /^[1-9]\d{0,2}'{0,3}$/u;
const HAN = /^\p{Script=Han}$/u;

const fromHex = (hex: string) => String.fromCodePoint(parseInt(hex, 16));
const byCodePoint = (a: string, b: string) =>
  a.codePointAt(0)! - b.codePointAt(0)!;
const byRadicalCode = (a: string, b: string) =>
  parseInt(a, 10) - parseInt(b, 10) || a.length - b.length;

/** One `field` of a Unihan text file: character -> raw value. */
function unihanField(text: string, field: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split('\n')) {
    if (!line.startsWith('U+')) continue;
    const [code, name, value] = line.split('\t');
    if (name === field) values.set(fromHex(code.slice(2)), value.trim());
  }
  return values;
}

/** The two extract files, sorted, newline-terminated. Throws when a character has no radical. */
export function buildUnihanSubset(
  irgSources: string,
  cjkRadicals: string,
  chars: Set<string>,
): { characters: string; radicals: string } {
  const radicalStroke = unihanField(irgSources, 'kRSUnicode');
  const totalStrokes = unihanField(irgSources, 'kTotalStrokes');
  const ideograph = new Map<string, string>();
  for (const line of cjkRadicals.split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;
    const [code, , unified] = line.split(';').map((part) => part.trim());
    ideograph.set(code, fromHex(unified));
  }
  const sorted = [...chars].sort(byCodePoint);
  const missing = sorted.filter((c) => !radicalStroke.has(c));
  if (missing.length > 0)
    throw new Error(`Unihan thiếu kRSUnicode của: ${missing.join('')}`);
  // UAX #38: several values are separated by spaces, the first is the preferred one.
  const codeOf = (c: string) =>
    radicalStroke.get(c)!.split(' ')[0].split('.')[0];
  const codes = [...new Set(sorted.map(codeOf))].sort(byRadicalCode);
  return {
    characters: sorted.map((c) => `${c}\t${codeOf(c)}\n`).join(''),
    radicals: codes
      .map((code) => {
        const own = MAINLAND[code];
        const hanzi = own?.hanzi ?? ideograph.get(code);
        const strokes =
          own?.strokes ?? (hanzi && totalStrokes.get(hanzi)?.split(' ')[0]);
        if (!strokes) throw new Error(`Thiếu chữ hay số nét của bộ ${code}`);
        return `${code}\t${hanzi}\t${strokes}\n`;
      })
      .join(''),
  };
}

/** Rows of a TSV extract with exactly `columns` cells and a unique first cell. */
function tsvRows(
  text: string,
  columns: number,
): { at: string; cells: string[] }[] {
  const seen = new Set<string>();
  return text
    .split('\n')
    .map((line, index) => ({ at: `dòng ${index + 1}`, line }))
    .filter(({ line }) => line !== '')
    .map(({ at, line }) => {
      const cells = line.split('\t');
      if (cells.length !== columns)
        throw new Error(`${at}: cần ${columns} cột`);
      if (seen.has(cells[0])) throw new Error(`${at}: trùng ${cells[0]}`);
      seen.add(cells[0]);
      return { at, cells };
    });
}

export function parseRadicals(text: string): RadicalRow[] {
  return tsvRows(text, 3).map(({ at, cells: [code, hanzi, strokes] }) => {
    const strokeCount = Number(strokes);
    if (
      !RADICAL_CODE.test(code) ||
      !HAN.test(hanzi) ||
      !Number.isInteger(strokeCount) ||
      strokeCount < 1
    )
      throw new Error(`${at}: bộ thủ sai định dạng`);
    return { code, hanzi, strokeCount };
  });
}

export function parseUnihanCharacters(
  text: string,
  radicals: readonly RadicalRow[],
): UnihanCharacterRow[] {
  const codes = new Set(radicals.map((radical) => radical.code));
  return tsvRows(text, 2).map(({ at, cells: [hanzi, radicalCode] }) => {
    if (!HAN.test(hanzi)) throw new Error(`${at}: cần đúng một chữ Hán`);
    if (!codes.has(radicalCode))
      throw new Error(`${at}: ${hanzi} trỏ tới bộ lạ ${radicalCode}`);
    return { hanzi, radicalCode };
  });
}
