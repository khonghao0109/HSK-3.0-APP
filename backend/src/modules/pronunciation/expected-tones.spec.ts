import { expectedTones } from './expected-tones';

const accepted = (hanzi: string, pinyin: string) =>
  expectedTones(hanzi, pinyin)?.map((s) => `${s.char}${s.accepted.join('/')}`);

describe('expectedTones', () => {
  it('reads one tone per character, unmarked = neutral', () => {
    expect(accepted('你们', 'nǐmen')).toEqual(['你3', '们5']);
    expect(accepted('学习', 'xuéxí')).toEqual(['学2', '习2']);
  });

  it('accepts the written third tone and a second before another third', () => {
    expect(accepted('你好', 'nǐ hǎo')).toEqual(['你3/2', '好3']);
    expect(accepted('展览馆', 'zhǎnlǎnguǎn')).toEqual([
      '展3/2',
      '览3/2',
      '馆3',
    ]);
    expect(accepted('老师', 'lǎoshī')).toEqual(['老3', '师1']);
  });

  it('looks past a 儿化 for the third tone, and never scores the 儿', () => {
    expect(accepted('哪儿有', 'nǎr yǒu')).toEqual(['哪3/2', '有3']);
    expect(accepted('一点儿', 'yìdiǎnr')).toEqual(['一4/1', '点3']);
    expect(accepted('儿子', 'érzi')).toEqual(['儿2', '子5']);
  });

  it('accepts 一 as written, in tone 1 and as its sandhi', () => {
    expect(accepted('一起', 'yīqǐ')).toEqual(['一1/4', '起3']);
    expect(accepted('一样', 'yíyàng')).toEqual(['一2/1', '样4']);
    expect(accepted('一定', 'yīdìng')).toEqual(['一1/2', '定4']);
    expect(accepted('第一', 'dì yī')).toEqual(['第4', '一1']);
  });

  it.each(['yī ge', 'yí ge', 'yīge'])(
    'accepts 一 in tones 1 and 2 before a neutral tone, whose own tone is not known: %s',
    (pinyin) => {
      const [yi, ge] = expectedTones('一个', pinyin) ?? [];
      expect(new Set(yi.accepted)).toEqual(new Set([1, 2]));
      expect(ge.accepted).toEqual([5]);
    },
  );

  it('accepts 不 as written, in tone 4, and in tone 2 before a fourth', () => {
    expect(accepted('不客气', 'bú kèqi')).toEqual(['不2/4', '客4', '气5']);
    expect(accepted('不对', 'bù duì')).toEqual(['不4/2', '对4']);
    expect(accepted('不好', 'bù hǎo')).toEqual(['不4', '好3']);
    expect(accepted('不是', 'bú shi')).toEqual(['不2/4', '是5']);
  });

  it.each([
    ['你好', 'nǐ hǎo', [2, 3]],
    ['哪儿有', 'nǎr yǒu', [2, 3]],
    ['一样', 'yīyàng', [2, 4]],
    ['一起', 'yīqǐ', [4, 3]],
    ['一个', 'yī ge', [2, 5]],
    ['第一', 'dì yī', [4, 1]],
    ['一月', 'yi1 yue4', [1, 4]],
    ['一流', 'yi1 liu2', [1, 2]],
    ['不对', 'bù duì', [2, 4]],
    ['不好', 'bù hǎo', [4, 3]],
    // Sandhi already written: before a neutral tone only the pinyin shows it (赔不是 is in CC-CEDICT).
    ['不是', 'bú shi', [2, 5]],
    ['赔不是', 'pei2 bu2 shi5', [2, 2, 5]],
    ['一下', 'yíxià', [2, 4]],
    ['一起', 'yìqǐ', [4, 3]],
    ['书店', 'shūdiàn', [1, 4]],
  ])('says %s %s with tones %j after sandhi', (hanzi, pinyin, spoken) => {
    expect(expectedTones(hanzi, pinyin)?.map((s) => s.spoken)).toEqual(spoken);
  });

  it('keeps the index of the character in the hanzi', () => {
    expect(expectedTones('一点儿', 'yìdiǎnr')?.map((s) => s.index)).toEqual([
      0, 1,
    ]);
  });

  it('is null when the pinyin does not fit the characters', () => {
    expect(expectedTones('你好', 'nǐ')).toBeNull();
  });
});
