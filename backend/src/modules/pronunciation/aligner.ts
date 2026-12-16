import { join } from 'node:path';
import type { ForcedAligner, Tier } from 'sherpa-onnx-node';

/** Sample rate of the model's features. */
export const ALIGN_RATE = 16000;

export type SyllableSpan = {
  char: string;
  /** Seconds from the start of the clip. */
  start: number;
  end: number;
  /** Where the initial consonant ends: the tone lives on the rime. */
  rimeStart: number;
};

/** Initial consonants in the model's phone table; the glides j, w and ɥ carry the tone. */
const INITIALS = new Set(
  'f h k kʰ l m n p pʰ s t tʰ ts tsʰ tɕ tɕʰ x ɕ ɻ ʂ ʈʂ ʈʂʰ ʐ'.split(' '),
);

/**
 * What the model gets: one peak level, little silence and a quiet noise floor. Long or digital
 * silence shifts its per-clip mean normalisation and the syllables collapse (measured, M7.2 Pha 0).
 */
const PEAK = 0.3;
const FLOOR = 0.005;
const MARGIN_SECONDS = 0.1;
const SILENCE_RATIO = 0.02;

/**
 * Finds each character of a known text in a clip. The phones of the model carry no tone, so the
 * times do not depend on the tone that was said. https://k2-fsa.github.io/sherpa/onnx/forced-alignment/
 */
export class HanziAligner {
  private constructor(private readonly aligner: ForcedAligner) {}

  static async load(modelDir: string): Promise<HanziAligner> {
    // Native code and a 36 MB model: loaded only where pronunciation is scored.
    const { default: sherpa } = await import('sherpa-onnx-node');
    return new HanziAligner(
      await sherpa.ForcedAligner.createAsync({
        modelDir,
        lexicon: join(modelDir, 'lexicon.txt'),
      }),
    );
  }

  /** One span per Han character, or null when the clip does not fit the text. */
  async align(
    samples: Float32Array,
    chars: string[],
  ): Promise<SyllableSpan[] | null> {
    const stream = this.aligner.createStream();
    const prepared = prepareForAlignment(samples);
    stream.acceptWaveform({
      samples: prepared.samples,
      sampleRate: ALIGN_RATE,
    });
    // It rejects when a clip is too short to hold the text; the model itself was checked on load.
    const result = await this.aligner
      .computeAsync(stream, chars.join(''))
      .catch(() => null);
    const spans = result && syllableSpans(result.tiers, chars);
    return (
      spans?.map(({ char, start, end, rimeStart }) => ({
        char,
        start: start + prepared.offset,
        end: end + prepared.offset,
        rimeStart: rimeStart + prepared.offset,
      })) ?? null
    );
  }
}

/** The voiced part of a clip, ready for the model; `offset` is its start in the clip, in seconds. */
export function prepareForAlignment(clip: Float32Array): {
  samples: Float32Array;
  offset: number;
} {
  const peak = clip.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const heard = (v: number) => Math.abs(v) > peak * SILENCE_RATIO;
  const first = Math.max(0, clip.findIndex(heard));
  let last = clip.length - 1;
  while (last > first && !heard(clip[last])) last -= 1;
  const margin = Math.round(MARGIN_SECONDS * ALIGN_RATE);
  const gain = peak > 0 ? PEAK / peak : 1;
  const samples = new Float32Array(last - first + 1 + 2 * margin);
  samples.set(
    clip.subarray(first, last + 1).map((v) => v * gain),
    margin,
  );
  let seed = 1;
  for (let i = 0; i < samples.length; i += 1) {
    seed = (seed * 16807) % 2147483647;
    samples[i] += FLOOR * ((2 * seed) / 2147483647 - 1);
  }
  return { samples, offset: (first - margin) / ALIGN_RATE };
}

export function syllableSpans(
  tiers: Tier[],
  chars: string[],
): SyllableSpan[] | null {
  const phones = tiers.find((tier) => tier.name === 'phones')?.intervals ?? [];
  const words = (
    tiers.find((tier) => tier.name === 'words')?.intervals ?? []
  ).filter((word) => word.text !== '');
  if (
    words.length !== chars.length ||
    words.some((word, i) => word.text !== chars[i])
  )
    return null;
  return words.map(({ text, start, end }) => {
    const first = phones.find((phone) => phone.end > start);
    const rimeStart = first && INITIALS.has(first.text) ? first.end : start;
    return { char: text, start, end, rimeStart };
  });
}
