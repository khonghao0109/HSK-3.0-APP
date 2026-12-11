/** M7.5a (Q419): the on-device handwriting matcher, on a few hand-made characters. */
import { createRecognizer } from '../handwriting/recognize';
import { packMedians, resample, unpackMedians } from '../handwriting/pack';
import type { Point } from '../learn/strokes';

// Medians in the stroke box (1024, y up), as Make Me a Hanzi gives them.
const H: Point[] = [[150, 500], [500, 500], [870, 500]];
const V: Point[] = [[512, 880], [512, 500], [512, 140]];
const TOP: Point[] = [[200, 700], [800, 700]];
const BOTTOM: Point[] = [[120, 260], [900, 260]];
const LEFT: Point[] = [[300, 880], [300, 140]];
const rows: { character: string; medians: Point[][] }[] = [
  { character: '一', medians: [H] },
  { character: '十', medians: [H, V] },
  { character: '二', medians: [TOP, BOTTOM] },
  { character: '丨', medians: [V] },
  { character: '卜', medians: [LEFT, [[310, 520], [600, 420]]] },
];
const recognizer = createRecognizer(unpackMedians(packMedians(rows)));
/** As the learner draws it: screen space (y down), anywhere, any size. */
const draw = (strokes: Point[][], scale = 0.3, dx = 40, dy = 90): Point[][] =>
  strokes.map((stroke) => stroke.map(([x, y]): Point => [x * scale + dx, (1024 - y) * scale + dy]));

describe('resample', () => {
  it('spreads the points evenly along the line, ends kept', () => {
    expect(resample([[0, 0], [10, 0], [10, 10]], 5)).toEqual([[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]]);
  });

  it('a tap (one point) stays one point', () => {
    expect(resample([[3, 4]], 3)).toEqual([[3, 4], [3, 4], [3, 4]]);
  });
});

describe('the pack', () => {
  it('keeps the characters, their stroke counts, and the medians within one quantization step', () => {
    const chars = unpackMedians(packMedians(rows));
    expect(chars.map((c) => [c.hanzi, c.strokes.length])).toEqual(rows.map((r) => [r.character, r.medians.length]));
    // Screen space (y down), 6 points per stroke, 4 units per step.
    expect(chars[0].strokes[0][0]).toEqual([152, 524]);
    expect(chars[0].strokes[0][5]).toEqual([872, 524]);
  });
});

describe('recognize', () => {
  it('finds the character drawn, wherever and however large it is drawn', () => {
    expect(recognizer.recognize(draw([H, V]))[0]).toBe('十');
    expect(recognizer.recognize(draw([H, V], 0.9, 5, 5))[0]).toBe('十');
    expect(recognizer.recognize(draw([TOP, BOTTOM]))[0]).toBe('二');
  });

  it('takes a stroke drawn backwards', () => {
    expect(recognizer.recognize(draw([H, [...V].reverse()]))[0]).toBe('十');
  });

  it('takes the strokes in another order', () => {
    expect(recognizer.recognize(draw([V, H]))[0]).toBe('十');
  });

  it('offers at most five characters, best first, and only near stroke counts', () => {
    const offered = recognizer.recognize(draw([H]));
    expect(offered[0]).toBe('一');
    expect(offered.length).toBeLessThanOrEqual(5);
    expect(recognizer.recognize(draw([H]), 2)).toHaveLength(2);
  });

  it('offers nothing for an empty board', () => {
    expect(recognizer.recognize([])).toEqual([]);
    expect(recognizer.recognize([[]])).toEqual([]);
  });
});
