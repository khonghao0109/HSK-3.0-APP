import { loadHsk1LexiconFromDb } from './import-meaning-batch';
import { buildMeaningLexicon } from './meaning-batch';

describe('loadHsk1LexiconFromDb (M1.2a admin)', () => {
  it('reads published HSK1 words and every Word syllable, like the file lexicon', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { hanzi: '学生', pinyin: 'xue sheng', pinyinTone: 'xue2 sheng1' },
      { hanzi: '干', pinyin: 'gan', pinyinTone: 'gan4' },
    ]);
    // What the DISTINCT regexp_split_to_table query returns for these rows plus non-HSK1 猫 mao1 and T恤.
    const queryRaw = jest.fn().mockResolvedValue(
      ['xue2', 'sheng1', 'gan4', 'mao1', 't', 'xu4'].map((syllable) => ({
        syllable,
      })),
    );
    const lexicon = await loadHsk1LexiconFromDb({
      word: { findMany },
      $queryRaw: queryRaw,
    } as never);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'published',
          deletedAt: null,
          pinyinTone: { not: null },
          wordLevels: { some: { level: { code: 'HSK1' } } },
        },
      }),
    );
    expect(lexicon).toEqual(
      buildMeaningLexicon(
        [
          {
            hanzi: '学生',
            pinyin: 'xue sheng',
            pinyin_tone: 'xue2 sheng1',
            level: 'HSK1',
          },
          { hanzi: '干', pinyin: 'gan', pinyin_tone: 'gan4', level: 'HSK1' },
          { hanzi: '猫', pinyin: 'mao', pinyin_tone: 'mao1', level: null },
          { hanzi: 'T恤', pinyin: 'T xu', pinyin_tone: 'T xu4', level: null },
        ],
        'HSK1',
      ),
    );
    expect(lexicon.readings.get('学生')).toEqual([
      { pinyin: 'xue sheng', marked: 'xuéshēng', tone: 'xue2 sheng1' },
    ]);
    expect([...lexicon.syllables].sort()).toEqual([
      'gan',
      'mao',
      'sheng',
      'xu',
      'xue',
    ]);
  });
});
