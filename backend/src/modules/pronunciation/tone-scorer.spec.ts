import type { HanziAligner, SyllableSpan } from './aligner';
import { scoreTones } from './tone-scorer';

const RATE = 16000;

/** Two syllables of 0.3 s with a break of 0.1 s between them, each with its own pitch in Hz. */
function clip(...syllables: ((t: number) => number)[]): Float32Array {
  const out = new Float32Array(Math.round(0.4 * syllables.length * RATE));
  syllables.forEach((hz, k) => {
    let phase = 0;
    for (let i = 0; i < 0.3 * RATE; i += 1) {
      phase += (2 * Math.PI * hz(i / RATE)) / RATE;
      out[Math.round(0.4 * k * RATE) + i] =
        0.2 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase));
    }
  });
  return out;
}
const high = () => 260;
const fall = (t: number) => 280 * 2 ** (-((t / 0.3) ** 2) * 0.8);
const low = (t: number) => 180 - 32 * Math.min(1, t / 0.18);
/** A pitch from `hz`, in octaves along the syllable: a slope and a curve. */
const bend = (hz: number, slope: number, curve: number) => (t: number) =>
  hz * 2 ** (slope * (t / 0.3) + curve * (t / 0.3) ** 2);
const rise = bend(165, 0, 0.6);

/** The aligner is native code and a model: here it answers with known times. */
const alignerSaying = (spans: SyllableSpan[] | null) =>
  ({ align: () => Promise.resolve(spans) }) as Pick<HanziAligner, 'align'>;
const spansOf = (chars: string) =>
  [...chars].map((char, k) => ({
    char,
    start: 0.4 * k,
    end: 0.4 * k + 0.3,
    rimeStart: 0.4 * k,
  }));

describe('scoreTones', () => {
  it('judges each syllable of the word', async () => {
    const result = await scoreTones(alignerSaying(spansOf('书店')), {
      samples: clip(high, fall),
      hanzi: '书店',
      pinyin: 'shūdiàn',
    });
    expect(result).toEqual([
      { char: '书', index: 0, expected: 1, heard: 1, verdict: 'correct' },
      { char: '店', index: 1, expected: 4, heard: 4, verdict: 'correct' },
    ]);
  });

  it('says which syllable has the wrong tone, and what was heard', async () => {
    const result = await scoreTones(alignerSaying(spansOf('书店')), {
      samples: clip(high, low),
      hanzi: '书店',
      pinyin: 'shūdiàn',
    });
    // Beside a wrong syllable the height of 书 proves nothing: it is never called wrong for it.
    expect(result?.map((s) => s.verdict)).toEqual(['uncertain', 'wrong']);
    expect(result?.[1].heard).toBe(3);
  });

  it.each([
    ['中文', 'zhōngwén', [high, low], 1, 2, 3],
    ['书本', 'shūběn', [high, rise], 1, 3, 2],
    // 一 before a fourth tone is said in tone 2, so a third is close to it.
    ['一样', 'yīyàng', [low, fall], 0, 1, 3],
  ])(
    'calls tones 2 and 3 close, not wrong, when one is said for the other: %s',
    async (hanzi, pinyin, voice, index, expected, heard) => {
      const result = await scoreTones(alignerSaying(spansOf(hanzi)), {
        samples: clip(...voice),
        hanzi,
        pinyin,
      });
      expect(result?.[index]).toMatchObject({
        expected,
        heard,
        verdict: 'close',
      });
    },
  );

  it.each([
    {
      rule: 'a wrong syllable does not move the middle of the voice for the right one beside it',
      text: ['书店', 'shūdiàn'],
      voice: [() => 220, bend(130, 0, 0.3)],
      verdicts: ['correct', 'wrong'],
    },
    {
      rule: 'one syllable wrong by its height alone stays wrong',
      text: ['书店', 'shūdiàn'],
      voice: [() => 120, bend(260, 0, -0.8)],
      verdicts: ['wrong', 'correct'],
    },
    {
      // Heard as 4 and 3 for 2 and 2: the second counts as wrong here, and is not called close.
      rule: 'two syllables too far from each other are uncertain, close tones included',
      text: ['学习', 'xuéxí'],
      voice: [bend(290, 0, 0.4), bend(130, -0.5, 0.4)],
      verdicts: ['uncertain', 'uncertain'],
    },
    {
      rule: 'a neutral tone may be high after a third',
      text: ['你们', 'nǐmen'],
      voice: [() => 120, () => 260],
      verdicts: ['correct', 'correct'],
    },
  ])('$rule', async ({ text: [hanzi, pinyin], voice, verdicts }) => {
    const result = await scoreTones(alignerSaying(spansOf(hanzi)), {
      samples: clip(...voice),
      hanzi,
      pinyin,
    });
    expect(result?.map((s) => s.verdict)).toEqual(verdicts);
  });

  it('keeps wrong for a neutral tone that rises', async () => {
    const result = await scoreTones(alignerSaying(spansOf('妈妈')), {
      samples: clip(high, rise),
      hanzi: '妈妈',
      pinyin: 'māma',
    });
    expect(result?.[1]).toMatchObject({
      expected: 5,
      heard: 2,
      verdict: 'wrong',
    });
  });

  it('gives every syllable uncertain when the clip does not fit the text or has no voice', async () => {
    const text = { hanzi: '书店', pinyin: 'shūdiàn' };
    const lost = await scoreTones(alignerSaying(null), {
      ...text,
      samples: clip(high, fall),
    });
    const silent = await scoreTones(alignerSaying(spansOf('书店')), {
      ...text,
      samples: new Float32Array(12800),
    });
    for (const result of [lost, silent])
      expect(result?.map((s) => s.verdict)).toEqual(['uncertain', 'uncertain']);
  });

  it('reads the tone of a 儿化 syllable to the end of its 儿, and does not score the 儿', async () => {
    const result = await scoreTones(alignerSaying(spansOf('花儿')), {
      samples: clip(high, high),
      hanzi: '花儿',
      pinyin: 'huār',
    });
    expect(result).toEqual([
      { char: '花', index: 0, expected: 1, heard: 1, verdict: 'correct' },
    ]);
  });

  it('is null when the pinyin does not fit the text', async () => {
    await expect(
      scoreTones(alignerSaying([]), {
        samples: clip(high),
        hanzi: '书店',
        pinyin: 'shū',
      }),
    ).resolves.toBeNull();
  });
});
