/**
 * M7.5a (Q465): the medians pack in the app is the stroke file of the backend, packed again here and compared. The
 * stroke file is in git (`backend/content/`), so CI has it. JS: reads files, as r19-config.
 */

const { MEDIANS_PACK } = require('../handwriting/medians-pack');
const { packMedians, unpackMedians } = require('../handwriting/pack');

const fs = require('node:fs');
const path = require('node:path');

const { SAMPLE_CHARACTERS } = require('../handwriting/sample-characters');
const { readStrokeRows } = require('../../scripts/stroke-source.cjs');

const rows = readStrokeRows();

describe('the medians pack of the handwriting matcher', () => {
  it('is the stroke file of the backend, packed (regenerate: node scripts/build-handwriting-pack.mjs)', () => {
    expect(MEDIANS_PACK).toBe(packMedians(rows));
  });

  it('holds the 2970 characters of HSK 3.0 levels 1-9 with their stroke counts', () => {
    const chars = unpackMedians(MEDIANS_PACK);
    expect(chars).toHaveLength(2970);
    expect(chars.map((c) => c.hanzi)).toEqual(rows.map((r) => r.character));
    expect(chars.map((c) => c.strokes.length)).toEqual(rows.map((r) => r.medians.length));
  });

  it('stays small: under 0.5 MB of text in the bundle', () => {
    expect(MEDIANS_PACK.length).toBeLessThan(500_000);
  });
});

it('takes every character of the handwriting samples from the HSK 1-2 word lists (Q512)', () => {
  const lists = [1, 2].map((level) => fs.readFileSync(path.resolve(__dirname, `../../../backend/scripts/dictionary/raw/gf0025-hsk${level}.csv`), 'utf8')).join('');
  expect(SAMPLE_CHARACTERS.filter(({ hanzi }) => !lists.includes(hanzi))).toEqual([]);
});
