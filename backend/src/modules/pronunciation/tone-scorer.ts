import { ALIGN_RATE, type HanziAligner } from './aligner';
import { expectedTones } from './expected-tones';
import { trackPitch } from './pitch';
import {
  judgeTone,
  pitchContour,
  type ToneVerdict,
  voiceMiddle,
} from './tone-rules';

/** `close`: tones 2 and 3 said for each other, which the rules cannot tell apart surely enough (Q505). */
export type SyllableVerdict = ToneVerdict | 'close';

export type ScoredSyllable = {
  char: string;
  /** Place among the Han characters of the text. */
  index: number;
  /** The tone as written; 5 is neutral. */
  expected: number;
  heard: number | null;
  verdict: SyllableVerdict;
};

/**
 * M7.2 Pha 0 (Q500): the tone of every syllable of a known text, from 16 kHz mono samples. Null when
 * the pinyin does not fit the text; a clip that does not fit it gives only "uncertain".
 */
export async function scoreTones(
  aligner: Pick<HanziAligner, 'align'>,
  clip: { samples: Float32Array; hanzi: string; pinyin: string },
): Promise<ScoredSyllable[] | null> {
  const tones = expectedTones(clip.hanzi, clip.pinyin);
  if (tones === null) return null;
  const chars = [...clip.hanzi].filter((c) => /\p{Script=Han}/u.test(c));
  const spans = await aligner.align(clip.samples, chars);
  const frames = trackPitch(clip.samples, ALIGN_RATE);
  const contours = tones.map(({ index, tone, accepted }, i) => {
    // A 儿 that is not scored belongs to the syllable before it.
    const last = (tones[i + 1]?.index ?? chars.length) - 1;
    const span = spans && { from: spans[index].rimeStart, to: spans[last].end };
    const contour = span && pitchContour(frames, span);
    // A syllable whose shape alone is already another tone says nothing about the middle of the
    // voice: using it would mark the right syllables beside it wrong.
    const { verdict: shape } = judgeTone(contour, {
      accepted,
      previous: tones[i - 1]?.tone,
      alone: true,
    });
    return { contour, tone, shape };
  });
  const judged = tones.map(({ char, index, tone, accepted }, i) => {
    const middle = voiceMiddle(
      contours.filter(({ shape }, other) => shape !== 'wrong' && other !== i),
    );
    const contour =
      contours[i].contour?.map((pitch) => pitch - (middle ?? 0)) ?? null;
    const { heard, verdict } = judgeTone(contour, {
      accepted,
      previous: tones[i - 1]?.tone,
      alone: middle === null,
    });
    return { char, index, expected: tone, heard, verdict };
  });
  // Two syllables each too far from the other: one is wrong, and their height cannot say which. The
  // one whose shape is right is left uncertain.
  const wrong = judged.filter(({ verdict }) => verdict === 'wrong').length;
  return judged.map((syllable, i) => {
    if (syllable.verdict !== 'wrong') return syllable;
    if (wrong > 1 && contours[i].shape === 'correct')
      return { ...syllable, verdict: 'uncertain' };
    // Only a name for the learner, given last: the rules above still count it as wrong.
    return isClose(tones[i].accepted, syllable.heard)
      ? { ...syllable, verdict: 'close' }
      : syllable;
  });
}

function isClose(accepted: number[], heard: number | null): boolean {
  return (
    (heard === 3 && accepted.includes(2)) ||
    (heard === 2 && accepted.includes(3))
  );
}
