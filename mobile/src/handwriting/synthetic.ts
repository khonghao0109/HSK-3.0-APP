/**
 * M7.5a: drawings made from stroke medians, to measure the handwriting matcher without people drawing (Pha 0 §4.3):
 * in Jest (handwriting-accuracy.test.js) and on a device (dev-handwriting, development variant only).
 * Each drawing: rotation ±7°, scale 0.85-1.15 per axis, Gaussian jitter σ = 18/1024, then one distortion.
 */
import type { Point } from '../learn/strokes';

export const DISTORTIONS = ['clean', 'reverse', 'swap', 'join', 'drop', 'shuffle', 'sloppy', 'sloppy-shuffle', 'split'] as const;
export type Distortion = (typeof DISTORTIONS)[number];

// `sloppy`, a beginner's hand. Between neighbouring printed strokes there is often only a tenth of the box, so larger
// slips would make another character; smaller ones are what `clean` already has.
// Picked by hand, not yet calibrated on real handwriting (step B2 will).
const STRETCH = 0.25; // a stroke up to a quarter longer or shorter
const BOW = 0.12; // its middle off the straight line, as a share of its length
const SHIFT = 36; // σ of where the whole stroke sits, in 1/1024 of the box: twice the jitter of a point

// `split` (Q562): a printed stroke counts as bent when a point lies this far off the line between its ends, as a share of
// that line. 𠃌, ㇆ and 乚 are far over it; the bow of ㇒ or ㇏ and the hook of ㇚ are under it.
// The matcher draws the same line (recognize.ts), so a bend under it is not measured here.
const BENT = 0.3;

/** A small deterministic generator (LCG), so a run is the same everywhere. */
export function seeded(seed: number) {
  let state = seed;
  const next = () => (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const gauss = () => Math.sqrt(-2 * Math.log(next() + 1e-9)) * Math.cos(2 * Math.PI * next());
  return { next, gauss };
}

/** A drawing in screen space (y down) from medians in the stroke box (y up). */
export function synthesize(medians: readonly (readonly Point[])[], kind: Distortion, random: ReturnType<typeof seeded>): Point[][] {
  const angle = (random.next() - 0.5) * 0.24;
  const sx = 0.85 + random.next() * 0.3;
  const sy = 0.85 + random.next() * 0.3;
  const strokes = medians.map((median) =>
    median.map(([x, y]): Point => {
      const X = x - 512;
      const Y = 1024 - y - 512;
      return [(X * Math.cos(angle) - Y * Math.sin(angle)) * sx + random.gauss() * 18, (X * Math.sin(angle) + Y * Math.cos(angle)) * sy + random.gauss() * 18];
    }),
  );
  const n = strokes.length;
  const i = Math.floor(random.next() * Math.max(1, n - 1));
  if (kind === 'reverse') strokes[i] = [...strokes[i]].reverse();
  if (kind === 'swap' && n > 1) [strokes[i], strokes[i + 1]] = [strokes[i + 1], strokes[i]];
  if (kind === 'join' && n > 1) strokes.splice(i, 2, [...strokes[i], ...strokes[i + 1]]);
  if (kind === 'drop' && n > 2) strokes.splice(i, 1);
  if (kind === 'sloppy' || kind === 'sloppy-shuffle') strokes.forEach((stroke, k) => (strokes[k] = slip(stroke, random)));
  if ((kind === 'shuffle' || kind === 'sloppy-shuffle') && n > 1) {
    const before = [...strokes];
    for (let k = n - 1; k > 0; k--) {
      const other = Math.floor(random.next() * (k + 1));
      [strokes[k], strokes[other]] = [strokes[other], strokes[k]];
    }
    if (strokes.every((stroke, k) => stroke === before[k])) strokes.push(strokes.shift()!);
  }
  if (kind === 'split') {
    const bent = medians.map(corner).flatMap((at, k) => (at > 0 ? [{ at, k }] : []));
    // A character without a bent stroke stays as `clean`.
    if (bent.length > 0) {
      const { at, k } = bent[Math.floor(random.next() * bent.length)];
      strokes.splice(k, 1, strokes[k].slice(0, at + 1), strokes[k].slice(at));
    }
  }
  return strokes;
}

/** Where a bent stroke turns: its point farthest from the line between its ends; 0 for a stroke that is not bent. */
function corner(median: readonly Point[]): number {
  const [ax, ay] = median[0];
  const [bx, by] = median[median.length - 1];
  const chord = Math.hypot(bx - ax, by - ay) || 1;
  let at = 0;
  let farthest = BENT * chord;
  median.forEach(([x, y], p) => {
    const off = Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / chord;
    if (off > farthest) {
      farthest = off;
      at = p;
    }
  });
  return at;
}

function slip(stroke: Point[], random: ReturnType<typeof seeded>): Point[] {
  const [ax, ay] = stroke[0];
  const [bx, by] = stroke[stroke.length - 1];
  const stretch = 1 + (random.next() - 0.5) * 2 * STRETCH;
  const bow = (random.next() - 0.5) * 2 * BOW;
  const dx = random.gauss() * SHIFT;
  const dy = random.gauss() * SHIFT;
  return stroke.map(([x, y], p): Point => {
    const bend = bow * Math.sin((Math.PI * p) / Math.max(1, stroke.length - 1));
    return [(ax + bx) / 2 + (x - (ax + bx) / 2) * stretch - (by - ay) * bend + dx, (ay + by) / 2 + (y - (ay + by) / 2) * stretch + (bx - ax) * bend + dy];
  });
}
