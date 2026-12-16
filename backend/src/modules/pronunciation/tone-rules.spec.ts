import { judgeTone, pitchContour, voiceMiddle } from './tone-rules';

/** Semitones from the speaker's middle, seven points across the syllable. */
const line = (from: number, to: number) =>
  Array.from({ length: 7 }, (_, i) => from + ((to - from) * i) / 6);
const HIGH = line(4.5, 4.5);
const RISE = [-2.5, -3, -3, -2, -0.5, 1.5, 3];
const LOW = [-2, -3, -4, -5, -5.5, -5.5, -5];
const FALL = [6, 5.5, 5, 3.5, 1.5, -1, -3];
const said = { 1: HIGH, 2: RISE, 3: LOW, 4: FALL } as const;
const TONES = [1, 2, 3, 4] as const;

describe('judgeTone', () => {
  it.each(TONES)('hears tone %i in its own contour', (tone) => {
    expect(judgeTone(said[tone], { accepted: [tone] })).toEqual({
      verdict: 'correct',
      heard: tone,
    });
  });

  it.each(
    TONES.flatMap((expected) =>
      TONES.filter((tone) => tone !== expected).map((tone) => [expected, tone]),
    ),
  )(
    'tone %i said as tone %i is wrong, and names what was heard',
    (expected, tone) => {
      expect(judgeTone(said[tone], { accepted: [expected] })).toEqual({
        verdict: 'wrong',
        heard: tone,
      });
    },
  );

  it('takes any accepted tone: 你 before 好 may rise or stay low', () => {
    expect(judgeTone(RISE, { accepted: [3, 2] }).verdict).toBe('correct');
    expect(judgeTone(LOW, { accepted: [3, 2] }).verdict).toBe('correct');
    expect(judgeTone(FALL, { accepted: [3, 2] }).verdict).toBe('wrong');
  });

  it('does not depend on the height of a syllable said alone', () => {
    expect(judgeTone(line(9, 9), { accepted: [1], alone: true }).verdict).toBe(
      'correct',
    );
    expect(
      judgeTone(line(-9, -9), { accepted: [1], alone: true }).verdict,
    ).toBe('correct');
  });

  it('goes from correct through uncertain to wrong as a level tone bends into a rise', () => {
    const verdicts = Array.from({ length: 21 }, (_, step) => {
      const rise = [-1, -1.5, -1.5, -1, 0.5, 2, 2.5];
      const contour = rise.map((v) => (v * step) / 20);
      return judgeTone(contour, { accepted: [1], alone: true }).verdict;
    });
    expect([...new Set(verdicts)]).toEqual(['correct', 'uncertain', 'wrong']);
  });

  it('is uncertain without a contour', () => {
    expect(judgeTone(null, { accepted: [1] })).toEqual({
      verdict: 'uncertain',
      heard: null,
    });
  });

  it('a neutral tone falls or stays low; after a third it may be high; it never rises', () => {
    expect(judgeTone(line(-2, -6), { accepted: [5], previous: 1 })).toEqual({
      verdict: 'correct',
      heard: 5,
    });
    expect(
      judgeTone(line(3.5, 3.5), { accepted: [5], previous: 3 }).verdict,
    ).toBe('correct');
    expect(judgeTone(HIGH, { accepted: [5], previous: 1 })).toEqual({
      verdict: 'wrong',
      heard: 1,
    });
    expect(judgeTone(RISE, { accepted: [5], previous: 1 })).toEqual({
      verdict: 'wrong',
      heard: 2,
    });
  });
});

describe('voiceMiddle', () => {
  it('is where the other syllables put it, each at the usual height of its tone', () => {
    // A voice whose middle is 10: its first tone is heard at 14.5, its third at 5.5.
    expect(voiceMiddle([{ contour: line(14.5, 14.5), tone: 1 }])).toBe(10);
    expect(
      voiceMiddle([
        { contour: line(14.5, 14.5), tone: 1 },
        { contour: line(5.5, 5.5), tone: 3 },
        { contour: null, tone: 4 },
      ]),
    ).toBe(10);
  });

  it('is null when no other syllable has a pitch', () => {
    expect(voiceMiddle([])).toBeNull();
    expect(voiceMiddle([{ contour: null, tone: 1 }])).toBeNull();
  });
});

describe('pitchContour', () => {
  const frames = (hz: (t: number) => number | null, from = 0, to = 0.3) =>
    Array.from({ length: Math.round((to - from) / 0.01) + 1 }, (_, i) => ({
      time: from + i * 0.01,
      hz: hz(from + i * 0.01),
    }));

  it('gives seven points of the stretch asked for, an octave being 12', () => {
    const contour = pitchContour(
      frames((t) => (t < 0.1 ? 50 : 200)),
      { from: 0.105, to: 0.3 },
    );
    expect(contour).toHaveLength(7);
    for (const point of contour ?? []) expect(point).toBeCloseTo(12);
  });

  it('bridges a short break of the voice', () => {
    const contour = pitchContour(
      frames((t) => (t > 0.14 && t < 0.18 ? null : 200)),
      { from: 0, to: 0.3 },
    );
    for (const point of contour ?? [9]) expect(point).toBeCloseTo(12);
  });

  it.each([-200, 0, NaN, Infinity])(
    'takes a pitch of %p as no voice',
    (broken) => {
      const contour = pitchContour(
        frames((t) => (t > 0.14 && t < 0.18 ? broken : 200)),
        { from: 0, to: 0.3 },
      );
      expect(contour).toHaveLength(7);
      for (const point of contour ?? []) expect(point).toBeCloseTo(12);
    },
  );

  it('is null with too little voice to tell', () => {
    expect(
      pitchContour(
        frames((t) => (t < 0.045 ? 200 : null)),
        { from: 0, to: 0.3 },
      ),
    ).toBeNull();
  });
});
