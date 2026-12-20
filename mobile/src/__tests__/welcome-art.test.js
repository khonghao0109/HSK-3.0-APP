/** M2.1g: one drawing for web and mobile; vector only, so it stays sharp at any density. JS: reads a file, as r19-config. */
const fs = require('node:fs');
const path = require('node:path');

const { HAN_LO } = require('../ui/han-lo-strokes');
const { WELCOME_ART } = require('../ui/welcome-art');

it('is the SVG of the web, with no raster image or font inside', () => {
  const web = path.join(__dirname, '../../../frontend/public/images/learner/welcome-illustration.svg');
  expect(WELCOME_ART).toBe(fs.readFileSync(web, 'utf8'));
  expect(WELCOME_ART).not.toMatch(/<(image|text|foreignObject|style|script)\b|data:|href=/);
});

it('汉路 has the rows of the stroke data the project ships (Arphic Public License: unchanged)', () => {
  const dir = path.join(__dirname, '../../../backend/content/hanzi/makemeahanzi/graphics-hsk1-9');
  const rows = [1, 2, 3, 4, 5].flatMap((part) => fs.readFileSync(path.join(dir, `part-0${part}.jsonl`), 'utf8').split('\n'));
  for (const { hanzi, strokes, medians } of HAN_LO) {
    expect(JSON.parse(rows.find((row) => row.startsWith(`{"character":"${hanzi}"`)))).toEqual({ character: hanzi, strokes, medians });
  }
  expect(HAN_LO.map(({ hanzi, strokes }) => [hanzi, strokes.length])).toEqual([['汉', 5], ['路', 13]]);
});
