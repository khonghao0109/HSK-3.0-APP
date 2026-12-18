import { describe, expect, it } from 'vitest';

import { gridPoint, nudge, phase, sampleInk } from './landing-hero';

/** RGBA bytes of an image whose listed pixels are opaque. */
function image(width: number, height: number, ink: [number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of ink) data[(y * width + x) * 4 + 3] = 255;
  return data;
}

describe('landing hero maths', () => {
  it('samples targets only from inked pixels, spread over all of them', () => {
    const data = image(4, 3, [
      [1, 0],
      [3, 2],
    ]);
    const { points, inked } = sampleInk(data, 4, 4, () => 0.5);
    expect(inked).toBe(2);
    expect([...points]).toEqual([1.5, 0.5, 1.5, 0.5, 3.5, 2.5, 3.5, 2.5]);
    // Nothing drawn (font missing): the caller keeps the static characters.
    expect(sampleInk(image(4, 3, []), 4, 6, () => 0.5).inked).toBe(0);
  });

  it('maps scroll progress to a 0…1 phase that holds outside its window', () => {
    expect(phase(0.05, 0.1, 0.5)).toBe(0);
    expect(phase(0.3, 0.1, 0.5)).toBeCloseTo(0.5);
    expect(phase(1, 0.1, 0.5)).toBe(1);
  });

  it('pushes a particle away from the pointer, at most 36px and only within 110px', () => {
    expect(nudge(0)).toBe(36);
    expect(nudge(110)).toBe(0);
    expect(nudge(400)).toBe(0);
    // Order is kept: a nearer particle never overtakes a farther one.
    for (let d = 0; d < 110; d += 5) {
      expect(d + 5 + nudge(d + 5)).toBeGreaterThan(d + nudge(d));
    }
  });

  it('puts the last shape in two bands that leave the middle free for the text', () => {
    let seed = 0;
    const random = () => (seed = (seed + 0.137) % 1);
    for (let i = 0; i < 400; i += 1) {
      const [x, y] = gridPoint(1440, 900, random);
      expect(x >= 0 && x <= 1440).toBe(true);
      expect(y > 72 && y < 900).toBe(true); // below the nav
      expect(y < 900 * 0.36 || y > 900 * 0.64).toBe(true);
    }
  });
});
