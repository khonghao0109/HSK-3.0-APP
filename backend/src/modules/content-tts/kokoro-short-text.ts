import { kokoroPhones } from './kokoro-phones';

/**
 * Kokoro flattens the tones of a text of one to three syllables said alone, but says the same
 * syllables well inside a longer text (measured: docs/content/tts-provider-comparison.md, "Kokoro").
 * So a short text is read between two sentences and cut out at the pauses around it. The addon
 * gives no timings, hence the pauses.
 */
export const SHORT_TEXT_SYLLABLES = 3;

const phrase = (text: string, pinyinTone: string) =>
  kokoroPhones(text, pinyinTone);
/** Tried in order until one gives a clean cut. These are the ones read without a pause inside. */
export const CARRIERS: readonly { before: string[]; after: string[] }[] = [
  {
    before: phrase(
      '请跟我读下面这个词：',
      'qing3 gen1 wo3 du2 xia4mian4 zhe4ge5 ci2',
    ),
    after: phrase(
      '请大家再跟我读一次。',
      'qing3 da4jia1 zai4 gen1 wo3 du2 yi2ci4',
    ),
  },
  {
    before: phrase(
      '今天我们学习下面这个词。',
      'jin1tian1 wo3men5 xue2xi2 xia4mian4 zhe4ge5 ci2',
    ),
    after: phrase('我们再听一次。', 'wo3men5 zai4 ting1 yi2ci4'),
  },
];

export const CUT = {
  frameSeconds: 0.01,
  /** Frames below this share of the peak are silence. */
  silenceRatio: 0.02,
  /** Longer than the closure of a stop inside a word. */
  pauseSeconds: 0.15,
  marginSeconds: 0.06,
  minSyllableSeconds: 0.15,
  maxSyllableSeconds: 0.7,
};

/**
 * Whether to use a carrier. A text with a pause of its own is read whole: the cut could not tell
 * that pause from the ones around it.
 */
export function needsCarrier(tokens: readonly string[], syllables: number) {
  return (
    syllables <= SHORT_TEXT_SYLLABLES &&
    !tokens.slice(0, -1).some((token) => /^[,.!?;:]$/u.test(token))
  );
}

/** The speech between the two pauses; null when there are not exactly two or it cannot be `syllables` long. */
export function cutBetweenPauses(
  samples: Float32Array,
  rate: number,
  syllables: number,
): Float32Array | null {
  const size = Math.round(CUT.frameSeconds * rate);
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const loud = Array.from(
    { length: Math.floor(samples.length / size) },
    (_, i) => {
      const frame = samples.subarray(i * size, (i + 1) * size);
      const power = frame.reduce((sum, v) => sum + v * v, 0) / size;
      return Math.sqrt(power) > peak * CUT.silenceRatio;
    },
  );
  const pauses: { start: number; end: number }[] = [];
  let last = -1;
  loud.forEach((heard, i) => {
    if (!heard) return;
    if (last >= 0 && (i - last - 1) * CUT.frameSeconds >= CUT.pauseSeconds)
      pauses.push({ start: last + 1, end: i });
    last = i;
  });
  if (pauses.length !== 2) return null;
  const [before, after] = pauses;
  const seconds = (after.start - before.end) * CUT.frameSeconds;
  if (
    seconds < CUT.minSyllableSeconds * syllables ||
    seconds > CUT.maxSyllableSeconds * syllables
  )
    return null;
  const margin = Math.round(CUT.marginSeconds * rate);
  return samples.slice(before.end * size - margin, after.start * size + margin);
}
