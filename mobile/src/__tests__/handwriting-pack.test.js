/**
 * M7.5a (Q465): the medians pack in the app is the stroke file of the backend, packed again here and compared. The
 * stroke file is in git (`backend/content/`), so CI has it. JS: reads files, as r19-config.
 */

const { MEDIANS_PACK } = require('../handwriting/medians-pack');
const { packMedians, unpackMedians } = require('../handwriting/pack');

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
