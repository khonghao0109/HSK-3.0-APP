/**
 * Maths of the particle hero (Q540, Q544), free of the DOM. Points are written
 * into an object the caller reuses: thousands are computed per frame.
 */

export type Point = { x: number; y: number; k: number };

const CAMERA = 3.4;
export const FLOW_LANES = 7;
export const LANES = 12;

export const phase = (value: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (value - from) / (to - from)));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (value: number) => value - Math.floor(value);

/** `rate` of the way per 60Hz frame, whatever the real frame time. */
export const follow = (
  value: number,
  target: number,
  rate: number,
  ms: number,
) => target + (value - target) * (1 - rate) ** ((ms * 60) / 1000);

/** `count` points (x, y pairs) spread evenly over the opaque pixels. */
export function sampleInk(
  data: Uint8ClampedArray,
  width: number,
  count: number,
  random: () => number,
) {
  const pixels: number[] = [];
  for (let i = 0; i < data.length / 4; i += 1) {
    if ((data[i * 4 + 3] ?? 0) > 127) pixels.push(i);
  }
  const points = new Float32Array(count * 2);
  for (let i = 0; i < count && pixels.length > 0; i += 1) {
    // One random pixel per equal share: even cover without visible rows.
    const share = ((i + random()) * pixels.length) / count;
    const pixel = pixels[Math.floor(share)] ?? 0;
    points[i * 2] = (pixel % width) + random();
    points[i * 2 + 1] = Math.floor(pixel / width) + random();
  }
  return { points, inked: pixels.length };
}

/** Middle of 氵, 又, 足, 各 across 汉路 (0…1), and how near each stands. */
const DEPTHS = [
  [0.09, 0.1],
  [0.32, -0.16],
  [0.62, 0.16],
  [0.86, -0.04],
] as const;

/**
 * Depth by place: neighbours differ most, so the parallax shows inside each
 * character, and it runs on smoothly between them, so a turn bends the strokes
 * and never slides one part over another.
 */
export function depthAt(across: number) {
  const next = DEPTHS.findIndex(([middle]) => across < middle);
  const [to, near] = DEPTHS[next] ?? DEPTHS[3];
  const [from, far] = DEPTHS[next - 1] ?? [to, near];
  return to === from ? near : mix(far, near, (across - from) / (to - from));
}

export const viewOf = (yaw: number, pitch: number) => ({
  cosY: Math.cos(yaw),
  sinY: Math.sin(yaw),
  cosP: Math.cos(pitch),
  sinP: Math.sin(pitch),
});

/** Yaw, then pitch, then perspective. `y` points down, `z` to the viewer. */
export function project(
  out: Point,
  x: number,
  y: number,
  z: number,
  view: ReturnType<typeof viewOf>,
) {
  const depth = view.cosY * z - view.sinY * x;
  out.k = CAMERA / (CAMERA - (view.cosP * depth - view.sinP * y));
  out.x = (view.cosY * x + view.sinY * z) * out.k;
  out.y = (view.cosP * y + view.sinP * depth) * out.k;
  return out;
}

/** A dot of the flow: `t` 0 at the characters, 1 past the right edge. */
export function flowPoint(
  out: Point,
  t: number,
  lane: number,
  from: { x: number; y: number; width: number; size: number },
) {
  const spread = (lane - (FLOW_LANES - 1) / 2) * 0.117 * from.size;
  out.x = from.x + (1.06 * from.width - from.x) * (0.6 * t + 0.4 * t * t);
  out.y = from.y + spread * (2 * t - t * t);
  return out;
}

export const flowAlpha = (t: number) =>
  (0.25 + 0.75 * smooth(phase(t, 0, 0.3))) * (1 - smooth(phase(t, 0.88, 1)));

/** Place along a lane (0…1) after `seconds`; even lanes run right, odd left. */
export function laneU(lane: number, start: number, seconds: number) {
  const speed = 0.03 + 0.045 * fract(lane * 0.618);
  return fract(start + (lane % 2 ? -1 : 1) * speed * seconds);
}

export function lanePoint(
  out: Point,
  lane: number,
  u: number,
  jitter: number,
  width: number,
  height: number,
) {
  const half = LANES / 2;
  const row = lane < half ? 0.11 + lane * 0.038 : 0.69 + (lane - half) * 0.038;
  out.x = (u * 1.16 - 0.08) * width;
  out.y = row * height + (jitter - 0.5) * 6;
  return out;
}

export const edgeFade = (u: number) =>
  smooth(phase(u, 0, 0.07)) * (1 - smooth(phase(u, 0.93, 1)));

/** Closeness to the pointer, 1 at it and 0 from 140px on. */
export const nudge = (distance: number) => 1 - smooth(phase(distance, 0, 140));

/** `count` steps through the given computed colours. */
export function shades(stops: string[], count: number) {
  const rgb = stops.map((stop) => (stop.match(/[\d.]+/gu) ?? []).map(Number));
  return Array.from({ length: count }, (_, i) => {
    const place = (i / (count - 1)) * (rgb.length - 1);
    const a = rgb[Math.floor(place)] ?? [];
    const b = rgb[Math.ceil(place)] ?? [];
    const channel = (c: number) =>
      Math.round(mix(a[c] ?? 0, b[c] ?? 0, fract(place)));
    return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
  });
}
