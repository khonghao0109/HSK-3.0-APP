import { type PitchFrame, toSemitones } from './pitch';

/**
 * M7.2 (Q500): which tone a pitch contour is. Each tone is a few contours in semitones from the
 * middle of the speaker's voice; the nearest one wins. The contours were read on the development
 * half of the HSK 2.0 vocabulary audio (M7.2 Pha 0) and rounded to half a semitone.
 */
const CONTOURS: Readonly<Record<1 | 2 | 3 | 4, readonly number[][]>> = {
  // Level and high; level in the middle for a word said alone.
  1: [
    [4.5, 4.5, 4.5, 4.5, 5, 5, 5],
    [3, 3, 3, 3.5, 3.5, 4, 4],
    [5.5, 5.5, 5.5, 6, 6, 6.5, 6.5],
    [0, 0, 0, 0, 0, 0, 0],
  ],
  // Rising: in full, or only at the end.
  2: [
    [-2.5, -3, -3, -3, -2.5, -2, -1],
    [-3.5, -4.5, -5, -5, -4, -3.5, -2.5],
    [-0.5, -1, -1, -0.5, 1, 2.5, 3],
    [-5.5, -6.5, -6.5, -7, -7, -6.5, -5.5],
  ],
  // Low, or low with a dip for a word said alone.
  3: [
    [-1.5, -2, -3, -3.5, -4, -4.5, -4],
    [-3.5, -4.5, -5.5, -6, -6.5, -6.5, -6],
    [0.5, -0.5, -0.5, -1, -0.5, 0.5, 1],
    [-5.5, -6.5, -7.5, -8.5, -9, -9.5, -9],
  ],
  // Falling, from high or from the middle.
  4: [
    [5, 4.5, 4, 3.5, 2.5, 0.5, -1.5],
    [6, 6, 5.5, 5, 4.5, 4, 3],
    [1, 1, 0.5, -0.5, -2.5, -4, -5],
    [10.5, 10.5, 10.5, 9.5, 8.5, 8, 7],
  ],
};
/** How far each tone usually sits from the middle of the voice, on average over the syllable. */
const USUAL_HEIGHT: Readonly<Record<number, number>> = {
  1: 4.5,
  2: -3,
  3: -4.5,
  4: 3.5,
  5: -0.5,
};
const FULL_TONES = [1, 2, 3, 4] as const;
const POINTS = 7;
/** Voiced frames (10 ms) needed to tell a tone. */
const MIN_FRAMES = 6;
/** How much the height counts beside the shape; nothing in a word of one syllable. */
const HEIGHT = 0.15;
/** Another tone must be this much nearer (semitones) before the learner is told "wrong". */
const MARGIN = 0.5;
const NEUTRAL_MARGIN = 0.3;

export type ToneVerdict = 'correct' | 'wrong' | 'uncertain';
export type Judgement = {
  verdict: ToneVerdict;
  /** The tone nearest to what was said; null when it cannot be told. */
  heard: number | null;
};

export function judgeTone(
  contour: number[] | null,
  context: {
    /** Tones that count as right; 5 is neutral. */
    accepted: number[];
    /** The tone written before this one. */
    previous?: number;
    /** No other syllable to compare its height with. */
    alone?: boolean;
  },
): Judgement {
  if (contour === null) return { verdict: 'uncertain', heard: null };
  const height = context.alone ? 0 : HEIGHT;
  const distance = (tone: 1 | 2 | 3 | 4) =>
    Math.min(...CONTOURS[tone].map((c) => apart(contour, c, height)));
  const { accepted, previous } = context;
  if (accepted.includes(5)) {
    // The neutral tone has no contour of its own: it falls away or stays low, and only after a
    // third tone is it high. It is wrong when it clearly rises, or stays level like a first tone.
    const level = distance(1);
    const right = Math.min(
      distance(3),
      distance(4),
      previous === 3 ? level : Infinity,
    );
    const rise = distance(2);
    const other = previous === 3 ? rise : Math.min(rise, level);
    return decide(right, other, 5, other === rise ? 2 : 1, NEUTRAL_MARGIN);
  }
  const nearest = (tones: readonly (1 | 2 | 3 | 4)[]) =>
    tones
      .map((tone) => ({ tone, distance: distance(tone) }))
      .reduce((a, b) => (b.distance < a.distance ? b : a));
  const right = nearest(FULL_TONES.filter((tone) => accepted.includes(tone)));
  const other = nearest(FULL_TONES.filter((tone) => !accepted.includes(tone)));
  return decide(right.distance, other.distance, right.tone, other.tone, MARGIN);
}

function decide(
  right: number,
  other: number,
  rightTone: number,
  otherTone: number,
  margin: number,
): Judgement {
  if (right <= other) return { verdict: 'correct', heard: rightTone };
  const verdict = other + margin < right ? 'wrong' : 'uncertain';
  return { verdict, heard: otherTone };
}

/** Distance between two contours: their shapes, and `height` times their difference in height. */
function apart(a: number[], b: number[], height: number): number {
  const gaps = a.map((value, i) => value - b[i]);
  const mean = average(gaps);
  const shape = average(gaps.map((gap) => (gap - mean) ** 2));
  return Math.sqrt(shape + height * mean ** 2);
}

/**
 * The middle of the voice for one syllable, from the other ones: their pitch less the usual height of
 * their tone. The syllable judged is left out, or a wrong tone would move the middle with it.
 */
export function voiceMiddle(
  others: { contour: number[] | null; tone: number }[],
): number | null {
  const middles = others.flatMap(({ contour, tone }) =>
    contour === null ? [] : [average(contour) - USUAL_HEIGHT[tone]],
  );
  return middles.length === 0 ? null : average(middles);
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Seven points of the pitch between two times, in semitones from 100 Hz; null with too little voice. */
export function pitchContour(
  frames: PitchFrame[],
  span: { from: number; to: number },
): number[] | null {
  const voiced = frames.flatMap(({ time, hz }) =>
    hz !== null &&
    Number.isFinite(hz) &&
    hz > 0 &&
    time >= span.from &&
    time <= span.to
      ? [{ time, pitch: toSemitones(hz, 100) }]
      : [],
  );
  if (voiced.length < MIN_FRAMES) return null;
  const smooth = voiced.map(({ time, pitch }, i) => ({
    time,
    pitch:
      ((voiced[i - 1]?.pitch ?? pitch) +
        pitch +
        (voiced[i + 1]?.pitch ?? pitch)) /
      3,
  }));
  const start = smooth[0].time;
  const length = smooth[smooth.length - 1].time - start;
  return Array.from({ length: POINTS }, (_, i) => {
    // The first and last 8% belong to the neighbouring sounds.
    const time = start + length * (0.08 + (0.84 * i) / (POINTS - 1));
    const next = smooth.findIndex((frame) => frame.time >= time);
    const [a, b] = [smooth[Math.max(0, next - 1)], smooth[next]];
    const share = b.time === a.time ? 0 : (time - a.time) / (b.time - a.time);
    return a.pitch + share * (b.pitch - a.pitch);
  });
}
