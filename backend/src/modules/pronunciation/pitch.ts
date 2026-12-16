/**
 * M7.2 (Q500): the pitch of a voice with YIN, written from the paper (de Cheveigné & Kawahara,
 * "YIN, a fundamental frequency estimator for speech and music", JASA 111(4), 2002, steps 1-5).
 */
export type PitchFrame = {
  /** Centre of the analysed stretch, in seconds. */
  time: number;
  /** null where there is no voice. */
  hz: number | null;
};

/** Below and above the voices of learners (men's low third tones, children's high first tones). */
const MIN_HZ = 60;
const MAX_HZ = 550;
const WINDOW_SECONDS = 0.025;
const HOP_SECONDS = 0.01;
/** Aperiodicity accepted as voice (the paper's absolute threshold; 0.1 there, learners' phones are noisier). */
const THRESHOLD = 0.2;
/**
 * Accepted next to a voiced frame when the pitch carries on from it: inside one window a fast fall
 * (the end of a fourth tone) or creak (the bottom of a third) never looks fully periodic.
 */
const CARRY_THRESHOLD = 0.55;
/** Furthest the pitch moves between two frames, as a ratio (about 2 semitones). */
const CARRY_STEP = 1.12;
/** Frames this far below the loudest one are silence. */
const SILENCE_RATIO = 0.02;

export function trackPitch(samples: Float32Array, rate: number): PitchFrame[] {
  const window = Math.round(WINDOW_SECONDS * rate);
  const minLag = Math.floor(rate / MAX_HZ);
  const maxLag = Math.ceil(rate / MIN_HZ);
  const hop = Math.round(HOP_SECONDS * rate);
  const starts: number[] = [];
  for (let s = 0; s + window + maxLag + 1 <= samples.length; s += hop)
    starts.push(s);
  const levels = starts.map((start) => {
    let sum = 0;
    for (let i = start; i < start + window; i += 1) sum += samples[i] ** 2;
    return Math.sqrt(sum / window);
  });
  const loudest = levels.reduce((max, level) => Math.max(max, level), 0);
  const loud = (i: number) => levels[i] > loudest * SILENCE_RATIO;
  const curves = starts.map((start, i) =>
    loud(i) ? aperiodicity(samples, start, window, maxLag) : null,
  );
  const lags = curves.map((curve) =>
    curve === null ? null : period(curve, minLag, maxLag),
  );
  const carry = (i: number, from: number) => {
    const [curve, near] = [curves[i], lags[from] ?? null];
    if (lags[i] === null && curve !== null && near !== null)
      lags[i] = periodNear(curve, near, minLag, maxLag);
  };
  for (let i = 1; i < lags.length; i += 1) carry(i, i - 1);
  for (let i = lags.length - 2; i >= 0; i -= 1) carry(i, i + 1);
  return starts.map((start, i) => {
    const lag = lags[i];
    return {
      time: (start + (window + (lag ?? 0)) / 2) / rate,
      hz: lag === null ? null : rate / lag,
    };
  });
}

/** The difference function with its cumulative mean normalisation: near 0 at the period of a voice. */
function aperiodicity(
  samples: Float32Array,
  start: number,
  window: number,
  maxLag: number,
): Float64Array {
  const d = new Float64Array(maxLag + 2);
  let running = 0;
  d[0] = 1;
  for (let lag = 1; lag <= maxLag + 1; lag += 1) {
    let sum = 0;
    for (let i = start; i < start + window; i += 1) {
      const delta = samples[i] - (samples[i + lag] ?? 0);
      sum += delta * delta;
    }
    running += sum;
    d[lag] = running === 0 ? 1 : (sum * lag) / running;
  }
  return d;
}

/** The first lag whose dip is deep enough, in samples, or null. */
export function period(
  d: Float64Array,
  minLag: number,
  maxLag: number,
): number | null {
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    if (d[lag] >= THRESHOLD) continue;
    while (lag < maxLag && d[lag + 1] < d[lag]) lag += 1;
    return refine(d, lag);
  }
  return null;
}

/** The deepest dip close to the period of the frame beside it, or null. */
function periodNear(
  d: Float64Array,
  near: number,
  minLag: number,
  maxLag: number,
): number | null {
  const from = Math.max(minLag, Math.floor(near / CARRY_STEP));
  const to = Math.min(maxLag, Math.ceil(near * CARRY_STEP));
  let best = from;
  for (let lag = from; lag <= to; lag += 1) if (d[lag] < d[best]) best = lag;
  // At the edge of the range it is the slope of another dip, not this voice.
  if (best === from || best === to || d[best] > CARRY_THRESHOLD) return null;
  return refine(d, best);
}

/** Parabola through the dip and its neighbours, or null when the lag is not the bottom of a dip. */
function refine(d: Float64Array, lag: number): number | null {
  const [a, b, c] = [d[lag - 1], d[lag], d[lag + 1]];
  // A slope cut off by the end of the range is a pitch outside MIN_HZ-MAX_HZ, which was never measured.
  if (!(a > b && b < c)) return null;
  return lag + (a - c) / (2 * (a - 2 * b + c));
}

export function toSemitones(hz: number, reference: number): number {
  return 12 * Math.log2(hz / reference);
}
