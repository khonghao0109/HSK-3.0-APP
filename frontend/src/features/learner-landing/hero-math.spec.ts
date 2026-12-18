import { describe, expect, it } from 'vitest';

import {
  depthAt,
  edgeFade,
  flowAlpha,
  flowPoint,
  follow,
  laneU,
  lanePoint,
  nudge,
  phase,
  project,
  sampleInk,
  shades,
  viewOf,
} from './hero-math';

const point = () => ({ x: 0, y: 0, k: 1 });

/** RGBA bytes of an image whose listed pixels are opaque. */
function image(width: number, height: number, ink: [number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of ink) data[(y * width + x) * 4 + 3] = 255;
  return data;
}

describe('gathering', () => {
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
});

describe('tilt', () => {
  it('leaves the front view flat and brings near points closer', () => {
    const flat = viewOf(0, 0);
    expect(project(point(), 0.5, -0.2, 0, flat)).toEqual({
      x: 0.5,
      y: -0.2,
      k: 1,
    });
    expect(project(point(), 0.5, 0, 0.4, flat).k).toBeCloseTo(3.4 / 3);
  });

  it('turns towards the pointer: right half back, top half near', () => {
    const right = viewOf(0.4, 0);
    expect(project(point(), 1, 0, 0, right).k).toBeLessThan(1);
    expect(project(point(), -1, 0, 0, right).k).toBeGreaterThan(1);
    const down = viewOf(0, 0.2);
    expect(project(point(), 0, -0.5, 0, down).k).toBeGreaterThan(1); // y down
    expect(project(point(), 0, 0.5, 0, down).k).toBeLessThan(1);
  });

  it('moves layers apart when it turns (parallax)', () => {
    const view = viewOf(0.3, 0);
    const near = project(point(), 0, 0, 0.16, view).x;
    const far = project(point(), 0, 0, -0.16, view).x;
    expect(near - far).toBeCloseTo(Math.sin(0.3) * 0.32, 2);
  });

  it('gives the two parts of each character different depths', () => {
    const depths = [0.09, 0.32, 0.62, 0.86].map(depthAt);
    const close = [0.1, -0.16, 0.16, -0.04];
    depths.forEach((depth, i) => expect(depth).toBeCloseTo(close[i] ?? 9));
    expect(depthAt(0)).toBe(0.1);
    expect(depthAt(1)).toBe(-0.04);
  });

  it('never folds the characters at the largest turn', () => {
    for (const yaw of [-0.45, 0.45]) {
      const view = viewOf(yaw, 0.19);
      let before = -Infinity;
      for (let x = -1; x <= 1; x += 0.02) {
        const { x: shown } = project(point(), x, 0, depthAt((x + 1) / 2), view);
        expect(shown).toBeGreaterThan(before);
        before = shown;
      }
    }
  });

  it('covers 5% of the way per 60Hz frame, the same at 120Hz', () => {
    expect(follow(0, 1, 0.05, 1000 / 60)).toBeCloseTo(0.05);
    const half = follow(0, 1, 0.05, 1000 / 120);
    expect(follow(half, 1, 0.05, 1000 / 120)).toBeCloseTo(0.05);
  });
});

describe('flow out of the characters', () => {
  const at = (t: number, lane: number) =>
    flowPoint(point(), t, lane, { x: 900, y: 400, width: 1440, size: 200 });

  it('starts at the centre and leaves past the right edge', () => {
    expect(at(0, 2)).toMatchObject({ x: 900, y: 400 });
    expect(at(1, 2).x).toBeCloseTo(1440 * 1.06);
    expect(at(0.5, 2).x).toBeLessThan((900 + 1440 * 1.06) / 2); // speeds up
  });

  it('opens into seven lanes, the middle one straight', () => {
    const ends = [0, 1, 2, 3, 4, 5, 6].map((lane) => at(1, lane).y - 400);
    expect(ends[3]).toBe(0);
    expect(ends[0]).toBeCloseTo(-70.2);
    expect(ends[6]).toBeCloseTo(70.2);
    for (let i = 1; i < 7; i += 1) {
      expect((ends[i] ?? 0) - (ends[i - 1] ?? 0)).toBeCloseTo(23.4);
    }
  });

  it('is faint at the source, full from 30%, gone at the end', () => {
    expect(flowAlpha(0)).toBe(0.25);
    expect(flowAlpha(0.3)).toBe(1);
    expect(flowAlpha(0.88)).toBe(1);
    expect(flowAlpha(1)).toBe(0);
  });
});

describe('lanes of the last scene', () => {
  const y = (lane: number) => lanePoint(point(), lane, 0.5, 0.5, 1000, 1000).y;

  it('has six above and six below, 3.8% apart, the middle left free', () => {
    const rows = Array.from({ length: 12 }, (_, lane) => y(lane));
    expect(rows[0]).toBeCloseTo(110);
    expect(rows[5]).toBeCloseTo(300);
    expect(rows[6]).toBeCloseTo(690);
    expect(rows[11]).toBeCloseTo(880);
    expect((rows[1] ?? 0) - (rows[0] ?? 0)).toBeCloseTo(38);
  });

  it('runs even lanes right and odd lanes left, each at its own speed', () => {
    expect(laneU(0, 0.5, 1) - 0.5).toBeCloseTo(0.03);
    expect(laneU(1, 0.5, 1) - 0.5).toBeCloseTo(-(0.03 + 0.045 * 0.618));
  });

  it('wraps outside the screen, where it has faded out', () => {
    expect(laneU(0, 0.99, 1)).toBeCloseTo(0.02);
    expect(laneU(1, 0.01, 1)).toBeGreaterThan(0.9);
    expect(lanePoint(point(), 0, 0, 0.5, 1000, 1000).x).toBeCloseTo(-80);
    expect(lanePoint(point(), 0, 1, 0.5, 1000, 1000).x).toBeCloseTo(1080);
    expect(edgeFade(0)).toBe(0);
    expect(edgeFade(0.07)).toBe(1);
    expect(edgeFade(1)).toBe(0);
  });
});

describe('pointer and colour', () => {
  it('pushes at most 46px, within 140px, and keeps the order', () => {
    expect(nudge(0)).toBe(1);
    expect(nudge(140)).toBe(0);
    expect(nudge(400)).toBe(0);
    const pushed = (d: number) => d + 46 * nudge(d) ** 2;
    for (let d = 0; d < 140; d += 5) {
      expect(pushed(d + 5)).toBeGreaterThan(pushed(d));
    }
  });

  it('runs through the three theme colours in even steps', () => {
    expect(
      shades(['rgb(0, 0, 0)', 'rgb(100, 50, 0)', 'rgb(200, 100, 200)'], 5),
    ).toEqual([
      'rgb(0 0 0)',
      'rgb(50 25 0)',
      'rgb(100 50 0)',
      'rgb(150 75 100)',
      'rgb(200 100 200)',
    ]);
  });
});
