/** M7.5a (Q419): the on-device handwriting matcher, on a few hand-made characters. */
import { cheapestPairing, createRecognizer, handwritingRecognizer } from '../handwriting/recognize';
import { packMedians, resample, unpackMedians } from '../handwriting/pack';
import { seeded } from '../handwriting/synthetic';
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

describe('strokes in any order (Q513)', () => {
  // Four level lines each; the two in the middle tell the characters apart.
  const level = (y: number): Point[] => [[100, y], [500, y], [900, y]];
  const ladder = (a: number, b: number) => [level(900), level(a), level(b), level(100)];
  const ladders = createRecognizer(
    unpackMedians(packMedians([{ character: '近', medians: ladder(400, 500) }, { character: '远', medians: ladder(400, 692) }])),
  );

  it('pairs all strokes at the lowest total, not the closest two first', () => {
    // Drawn 90 too high at 490 and 590: 90 + 90 off 近, 90 + 102 off 远. Closest first takes 490 for 500, leaves 590
    // for 400 (190 off) and reads 远.
    expect(ladders.recognize(draw([level(590), level(100), level(490), level(900)]))[0]).toBe('近');
  });

  it('takes a stroke too many, one too few, and one drawn backwards, out of order', () => {
    const near = ladder(400, 500);
    const [top, upper, lower, bottom] = near;
    expect(ladders.recognize(draw([bottom, upper, [[480, 600], [520, 560]], top, lower]))[0]).toBe('近');
    expect(ladders.recognize(draw([lower, bottom, top]))[0]).toBe('近');
    expect(ladders.recognize(draw([lower, [...bottom].reverse(), upper, top]))[0]).toBe('近');
  });
});

// As the PO drew it (Q562), in screen points: 币 with its 𠃌 in one stroke (`turn`) or in two (`long`, `right`).
describe('a bent stroke drawn as two (Q562), over all packed characters', () => {
  const top: Point[] = [[268, 422], [330, 418], [380, 409], [430, 407]];
  const long: Point[] = [[205, 480], [350, 479], [500, 478]];
  const mid: Point[] = [[352, 420], [360, 560], [370, 690]];
  const left: Point[] = [[210, 480], [211, 520], [212, 562]];
  const right: Point[] = [[505, 480], [507, 562], [468, 558]];
  const turn: Point[] = [[205, 480], [350, 479], [505, 480], [507, 562], [468, 558]];

  it.each([
    ['干 first, then the two sides', [top, long, mid, left, right]],
    ['in the printed order', [top, left, long, right, mid]],
    ['the bent stroke whole, out of order', [top, turn, mid, left]],
    ['as printed', [top, left, turn, mid]],
  ])('reads 币 drawn with %s', (_how, strokes) => {
    expect(handwritingRecognizer().recognize(strokes)[0]).toBe('币');
  });

  it('still reads 干 when only 干 is drawn', () => {
    expect(handwritingRecognizer().recognize([top, long, mid])[0]).toBe('干');
  });
});

describe('cheapestPairing', () => {
  /** Every way to give each row its own column. */
  function tryAll(costs: ArrayLike<number>, rows: number, cols: number, row = 0, taken = new Set<number>()): number {
    if (row === rows) return 0;
    let best = Infinity;
    for (let col = 0; col < cols; col++) {
      if (taken.has(col)) continue;
      best = Math.min(best, costs[row * cols + col] + tryAll(costs, rows, cols, row + 1, new Set([...taken, col])));
    }
    return best;
  }

  it('finds the known best of a small table', () => {
    // 1 + 2 + 2; the closest first would take the 0 and end at 0 + 4 + 3.
    expect(cheapestPairing(Float64Array.from([1, 0, 9, 9, 2, 4, 3, 8, 2]), 3, 3)).toBe(5);
    expect(cheapestPairing(Float64Array.from([7]), 1, 1)).toBe(7);
  });

  it('leaves the dearest columns out when there are more of them', () => {
    expect(cheapestPairing(Float64Array.from([5, 1, 4, 2, 1, 9]), 2, 3)).toBe(3);
  });

  it('agrees with trying every pairing, up to 6 rows and 7 columns', () => {
    const random = seeded(5);
    for (let rows = 1; rows <= 6; rows++) {
      for (let cols = rows; cols <= Math.min(rows + 2, 7); cols++) {
        for (let run = 0; run < 8; run++) {
          const costs = Float64Array.from({ length: rows * cols }, () => Math.round(random.next() * 1000));
          expect(cheapestPairing(costs, rows, cols)).toBe(tryAll(costs, rows, cols));
        }
      }
    }
  });
});
