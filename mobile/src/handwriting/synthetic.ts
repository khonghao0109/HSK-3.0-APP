/**
 * M7.5a: drawings made from stroke medians, to measure the handwriting matcher without people drawing (Pha 0 §4.3):
 * in Jest (handwriting-accuracy.test.js) and on a device (dev-handwriting, development variant only).
 * Each drawing: rotation ±7°, scale 0.85-1.15 per axis, Gaussian jitter σ = 18/1024, then one distortion.
 */
import type { Point } from '../learn/strokes';

export const DISTORTIONS = ['clean', 'reverse', 'swap', 'join', 'drop'] as const;
export type Distortion = (typeof DISTORTIONS)[number];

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
  return strokes;
}
