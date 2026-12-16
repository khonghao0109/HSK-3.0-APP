import { HanziAligner, prepareForAlignment, syllableSpans } from './aligner';
import { AlignerSource } from './aligner-source';

const interval = (text: string, start: number, end: number) => ({
  text,
  start,
  end,
});

describe('syllableSpans', () => {
  it('gives each character its time and where its rime starts', () => {
    const tiers = [
      {
        name: 'phones',
        intervals: [
          interval('sil', 0, 0.2),
          interval('x', 0.2, 0.3),
          interval('au̯', 0.3, 0.6),
          interval('sil', 0.6, 0.7),
          interval('m', 0.7, 0.8),
          interval('a', 0.8, 0.9),
        ],
      },
      {
        name: 'words',
        intervals: [
          interval('', 0, 0.2),
          interval('好', 0.2, 0.6),
          interval('', 0.6, 0.7),
          interval('吗', 0.7, 0.9),
        ],
      },
    ];
    expect(syllableSpans(tiers, ['好', '吗'])).toEqual([
      { char: '好', start: 0.2, end: 0.6, rimeStart: 0.3 },
      { char: '吗', start: 0.7, end: 0.9, rimeStart: 0.8 },
    ]);
  });

  it('starts the rime with the syllable when it has no initial consonant', () => {
    const tiers = [
      {
        name: 'phones',
        intervals: [interval('j', 0.1, 0.2), interval('e', 0.2, 0.5)],
      },
      { name: 'words', intervals: [interval('也', 0.1, 0.5)] },
    ];
    expect(syllableSpans(tiers, ['也'])?.[0].rimeStart).toBe(0.1);
  });

  it('is null when the alignment failed or lost a character', () => {
    expect(syllableSpans([], ['好'])).toBeNull();
    const tiers = [
      { name: 'phones', intervals: [interval('x', 0, 0.1)] },
      { name: 'words', intervals: [interval('好', 0, 0.1)] },
    ];
    expect(syllableSpans(tiers, ['你', '好'])).toBeNull();
  });
});

describe('prepareForAlignment', () => {
  const rms = (part: Float32Array) =>
    Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);

  it('cuts the silence around the voice, keeps 0.1 s of quiet noise, and says what it cut', () => {
    const clip = new Float32Array(16000);
    clip.fill(0.1, 4000, 12000);
    const { samples, offset } = prepareForAlignment(clip);
    expect(samples).toHaveLength(8000 + 2 * 1600);
    expect(offset).toBeCloseTo((4000 - 1600) / 16000);
    expect(rms(samples.slice(0, 1600))).toBeGreaterThan(0.001);
    expect(rms(samples.slice(0, 1600))).toBeLessThan(0.01);
    expect(rms(samples.slice(1600, 9600))).toBeCloseTo(0.3, 2);
  });

  it('is the same every time and does not change the clip', () => {
    const clip = new Float32Array(1600).fill(0.1, 400, 800);
    expect(prepareForAlignment(clip)).toEqual(prepareForAlignment(clip));
    expect(clip[0]).toBe(0);
  });

  it('copes with a clip of pure silence', () => {
    const { samples } = prepareForAlignment(new Float32Array(1600));
    expect(samples.every((v) => Math.abs(v) <= 0.005)).toBe(true);
  });
});

describe('AlignerSource', () => {
  it('loads the model once for everyone, and again after a failed load', async () => {
    const model = { align: jest.fn() };
    const load = jest
      .spyOn(HanziAligner, 'load')
      .mockRejectedValueOnce(new Error('missing'))
      .mockResolvedValue(model as never);
    const source = new AlignerSource();
    await expect(source.get()).rejects.toThrow('missing');
    const both = await Promise.all([source.get(), source.get()]);
    expect(both).toEqual([model, model]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
