import { period, toSemitones, trackPitch } from './pitch';

const RATE = 16000;

/** A voiced sound whose pitch follows `hz(t)`: the fundamental and `weights` harmonics. */
function tone(
  seconds: number,
  hz: (t: number) => number,
  weights: number[] = [1],
): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    phase += (2 * Math.PI * hz(i / RATE)) / RATE;
    out[i] =
      0.3 *
      weights.reduce((sum, w, k) => sum + w * Math.sin(phase * (k + 1)), 0);
  }
  return out;
}

/** Repeatable white noise in [-level, level]. */
function noise(seconds: number, level: number): Float32Array {
  let seed = 7;
  return Float32Array.from({ length: Math.round(seconds * RATE) }, () => {
    seed = (seed * 16807) % 2147483647;
    return level * ((2 * seed) / 2147483647 - 1);
  });
}

describe('trackPitch (YIN)', () => {
  it.each([80, 120, 220, 330, 450])('finds a %i Hz sine within 1%%', (hz) => {
    const frames = trackPitch(
      tone(0.5, () => hz),
      RATE,
    );
    expect(frames.length).toBeGreaterThan(40);
    for (const frame of frames)
      expect(Math.abs((frame.hz ?? 0) - hz)).toBeLessThan(hz * 0.01);
  });

  it('finds the fundamental of a voice whose second harmonic is the loudest', () => {
    const frames = trackPitch(
      tone(0.5, () => 110, [0.4, 1, 0.6, 0.3]),
      RATE,
    );
    for (const frame of frames)
      expect(Math.abs((frame.hz ?? 0) - 110)).toBeLessThan(1.5);
  });

  it('follows a glide, each frame at its own time', () => {
    const glide = (t: number) => 150 + 200 * t;
    const frames = trackPitch(tone(0.5, glide, [1, 0.5]), RATE);
    for (const frame of frames)
      expect(Math.abs((frame.hz ?? 0) - glide(frame.time))).toBeLessThan(5);
  });

  it('keeps the voice to the end of a fourth tone: a fast, fading, breathy fall', () => {
    // As heard in a real 校: level, then 8 semitones down in 0.07 s while the voice fades.
    const fall = (t: number) =>
      t < 0.1 ? 340 : 340 * 2 ** (-((t - 0.1) / 0.07) * (8 / 12));
    const breath = noise(0.17, 0.05);
    const voice = tone(0.17, fall, [1, 0.8, 0.6, 0.5, 0.4]).map(
      (v, i) => v * Math.min(1, (3200 - i) / 1600) + breath[i],
    );
    const frames = trackPitch(voice, RATE);
    const voiced = frames.filter((frame) => frame.hz !== null);
    expect(voiced.length).toBeGreaterThanOrEqual(frames.length - 1);
    for (const { hz, time } of voiced)
      expect(Math.abs(toSemitones(hz ?? 1, fall(time)))).toBeLessThan(1);
  });

  it.each([55, 600])(
    'gives nothing outside the range it looks in for a %i Hz sine',
    (hz) => {
      const frames = trackPitch(
        tone(0.5, () => hz),
        RATE,
      );
      const outside = frames.filter(
        (frame) => frame.hz !== null && !(frame.hz >= 60 && frame.hz <= 550),
      );
      expect(outside).toEqual([]);
    },
  );

  it('gives no pitch for silence and for noise', () => {
    const silent = trackPitch(new Float32Array(8000), RATE);
    expect(silent.filter((frame) => frame.hz !== null)).toEqual([]);
    const noisy = trackPitch(noise(0.5, 0.3), RATE);
    expect(noisy.filter((frame) => frame.hz !== null)).toEqual([]);
  });

  it('gives no frame for a clip shorter than its window', () => {
    expect(trackPitch(new Float32Array(100), RATE)).toEqual([]);
  });
});

describe('period', () => {
  /** Aperiodicity by lag; the lags searched are 3 to 6. */
  const find = (...d: number[]) => period(Float64Array.from(d), 3, 6);

  it('is the bottom of a dip, between lags', () => {
    expect(find(1, 1, 0.9, 0.5, 0.1, 0.1 + 0.2, 0.9, 1)).toBeCloseTo(4.17);
  });

  it('is null when the curve still falls at the longest lag', () => {
    // A parabola through lags 5 to 7 would put the bottom at 14.5.
    expect(find(1, 1, 0.9, 0.7, 0.5, 0.19, 0.1, 0.02)).toBeNull();
  });

  it('is null when the curve is already climbing at the shortest lag', () => {
    // A parabola through lags 2 to 4 would put the bottom at -2.5: a negative pitch.
    expect(find(1, 0.3, 0.05, 0.1, 0.16, 0.5, 0.9, 1)).toBeNull();
  });

  it('is null on a flat bottom', () => {
    expect(find(1, 1, 0.9, 0.1, 0.1, 0.1, 0.1, 0.1)).toBeNull();
  });
});

describe('toSemitones', () => {
  it('measures from the reference: an octave is 12', () => {
    expect(toSemitones(200, 200)).toBe(0);
    expect(toSemitones(400, 200)).toBeCloseTo(12);
    expect(toSemitones(100, 200)).toBeCloseTo(-12);
  });
});
