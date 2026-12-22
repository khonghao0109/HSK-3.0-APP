/** The drawings the handwriting matcher is measured on (M7.5a step B1): the measure must not drift under the numbers. */
import { DISTORTIONS, seeded, synthesize } from '../handwriting/synthetic';
import type { Point } from '../learn/strokes';

const CHARACTER: Point[][] = [
  [[150, 700], [500, 720], [870, 700]],
  [[512, 880], [505, 500], [512, 140]],
  [[300, 420], [220, 300], [120, 200]],
  [[620, 420], [760, 300], [900, 180]],
];
const draw = (kind: (typeof DISTORTIONS)[number], seed = 7) => synthesize(CHARACTER, kind, seeded(seed));
const length = (stroke: Point[]) => stroke.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - stroke[i][0], y - stroke[i][1]), 0);

/** One number for a run of drawings from one generator: it moves if any point or the number of random draws changes. */
function fingerprint(kind: (typeof DISTORTIONS)[number], character = CHARACTER): string {
  const random = seeded(20261211);
  let hash = 0;
  for (let run = 0; run < 20; run++) {
    for (const stroke of synthesize(character, kind, random)) {
      for (const value of stroke.flat()) hash = (hash * 31 + Math.round(value * 1000)) % 1_000_000_007;
    }
  }
  return `${hash}/${random.next().toFixed(9)}`;
}

describe('synthetic drawings', () => {
  // The first five read from the code at 16e03226, the other two from before `sloppy-shuffle` was added.
  it.each([
    ['clean', '-464797646/0.616019368'],
    ['reverse', '-793215381/0.616019368'],
    ['swap', '-104641441/0.616019368'],
    ['join', '-464797646/0.616019368'],
    ['drop', '-951420563/0.616019368'],
    ['shuffle', '-235180023/0.249435782'],
    ['sloppy', '-839772003/0.600335836'],
  ] as const)('%s is the drawing it was', (kind, expected) => {
    expect(fingerprint(kind)).toBe(expected);
  });

  it('shuffle keeps every stroke and always changes the order', () => {
    const key = (stroke: Point[]) => JSON.stringify(stroke);
    for (let seed = 1; seed <= 60; seed++) {
      const clean = draw('clean', seed).map(key);
      const shuffled = draw('shuffle', seed).map(key);
      expect([...shuffled].sort()).toEqual([...clean].sort());
      expect(shuffled).not.toEqual(clean);
    }
  });

  it('shuffle leaves a one-stroke character alone', () => {
    expect(synthesize([CHARACTER[0]], 'shuffle', seeded(3))).toEqual(synthesize([CHARACTER[0]], 'clean', seeded(3)));
  });

  it('sloppy keeps the strokes and their order, but bends, stretches and moves each', () => {
    let longer = 0;
    let shorter = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const clean = draw('clean', seed);
      const sloppy = draw('sloppy', seed);
      expect(sloppy.map((stroke) => stroke.length)).toEqual(clean.map((stroke) => stroke.length));
      sloppy.forEach((stroke, i) => {
        expect(stroke).not.toEqual(clean[i]);
        // Still that stroke: no point ends up a quarter of the box away.
        stroke.forEach(([x, y], p) => expect(Math.hypot(x - clean[i][p][0], y - clean[i][p][1])).toBeLessThan(256));
        if (length(stroke) > length(clean[i])) longer++;
        else shorter++;
      });
    }
    expect(Math.min(longer, shorter)).toBeGreaterThan(60);
  });

  it('split draws one bent stroke as two that meet at its corner, and leaves straight strokes alone', () => {
    const bent: Point[] = [[200, 700], [500, 700], [800, 700], [800, 450], [790, 200]];
    const character = [CHARACTER[0], bent, CHARACTER[1]];
    const clean = synthesize(character, 'clean', seeded(7));
    const split = synthesize(character, 'split', seeded(7));
    expect(split).toEqual([clean[0], clean[1].slice(0, 3), clean[1].slice(2), clean[2]]);
    expect(draw('split')).toEqual(draw('clean'));
    expect(fingerprint('split', character)).toBe('-264109924/0.053255796');
  });

  it('sloppy-shuffle is the sloppy drawing in another order', () => {
    const key = (stroke: Point[]) => JSON.stringify(stroke);
    for (let seed = 1; seed <= 60; seed++) {
      const sloppy = draw('sloppy', seed).map(key);
      const both = draw('sloppy-shuffle', seed).map(key);
      expect([...both].sort()).toEqual([...sloppy].sort());
      expect(both).not.toEqual(sloppy);
    }
  });
});
