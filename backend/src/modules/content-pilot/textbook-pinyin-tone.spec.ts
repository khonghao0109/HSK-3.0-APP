import { textbookPinyinTone } from './textbook-pinyin-tone';

describe('textbookPinyinTone (M2.13f 2b-3)', () => {
  it.each([
    ['tī zúqiú', '踢足球', 'ti1 zu2 qiu2'],
    ['Àidíshēng', '爱迪生', 'ai4 di2 sheng1'],
    ['liú xiě', '流血', 'liu2 xie3'],
    ['tán gāngqín', '弹钢琴', 'tan2 gang1 qin2'],
    ['huìyuánkǎ', '会员卡', 'hui4 yuan2 ka3'],
    ['Liùyī Értóngjié', '六一儿童节', 'liu4 yi1 er2 tong2 jie2'],
    ['nǚ', '女', 'nu:3'],
    ["Xī'ān", '西安', 'xi1 an1'],
    ['xièxie', '谢谢', 'xie4 xie5'],
  ])('%s (%s) gives %s', (pinyin, hanzi, expected) => {
    expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
  });

  it.each([
    ['nǐ hǎo', '你', 'syllable count differs from the hanzi'],
    ['abc', '阿', 'not a pinyin syllable'],
    ['tī', 'T恤', 'not pure hanzi'],
    ['', '你', 'empty pinyin'],
  ])('%s (%s) gives null: %s', (pinyin, hanzi) => {
    expect(textbookPinyinTone(pinyin, hanzi)).toBeNull();
  });

  // M2.13f 2b-4 (PO 01/12/2026): the grade 5 words kept draft by run-12-g5-p1.
  it.each([
    ['Xī ', '夕 ', 'xi1'],
    ['Qīláng ', '七郎 ', 'qi1 lang2'],
    ['  Xī', ' 夕', 'xi1'],
  ])(
    'A1 trims leading and trailing spaces: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  it.each([
    [
      'Zhānmǔshì•Nàishǐmìsī',
      '詹姆斯•奈史密斯',
      'zhan1 mu3 shi4 nai4 shi3 mi4 si1',
    ],
    ["Dānní'ěr • Kǎnèimàn", '丹尼尔•卡内曼', 'dan1 ni2 er3 ka3 nei4 man4'],
    ["Lǐchádé Xī'ērsī", '理查德•希尔斯', 'li3 cha2 de2 xi1 er1 si1'],
    ["Bǐ'ěr Gàicí", '比尔•盖茨', 'bi3 er3 gai4 ci2'],
    ['Pèi Zhānsēn', '佩•詹森', 'pei4 zhan1 sen1'],
  ])(
    'A2 reads • as a name separator: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  it.each([
    ['Shuōwén Jiézì', '《说文解字》', 'shuo1 wen2 jie2 zi4'],
    ['Fēinǐmòshǔ', '《非你莫属》', 'fei1 ni3 mo4 shu3'],
  ])(
    'A3 ignores book-title marks: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  it.each([
    [
      'Mài Huǒchái de Xiǎo Nǚháir',
      '卖火柴的小女孩儿',
      'mai4 huo3 chai2 de5 xiao3 nu:3 hai2 r5',
    ],
    ['yīdiǎnr', '一点儿', 'yi1 dian3 r5'],
    ['érzi', '儿子', 'er2 zi5'],
    ['nǚ ér', '女儿', 'nu:3 er2'],
  ])(
    'A4 reads 儿 after a syllable as a joined r: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  it.each([
    ['ńg', '嗯', 'ng2'],
    ['ňg', '嗯', 'ng3'],
    ['ǹg', '嗯', 'ng4'],
    ['ń', '嗯', 'n2'],
    ['ḿ', '呣', 'm2'],
  ])(
    'A5 accepts a tone mark on n or m: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  // A5 must not read the n of an ordinary syllable as a lone toned nasal.
  it.each([
    ['nǐ', '你', 'ni3'],
    ['nán', '男', 'nan2'],
    ['nǐmen', '你们', 'ni3 men5'],
    ['mǎ', '马', 'ma3'],
  ])(
    'A5 still splits ordinary n and m syllables: %s (%s) gives %s',
    (pinyin, hanzi, expected) => {
      expect(textbookPinyinTone(pinyin, hanzi)).toBe(expected);
    },
  );

  it.each([
    ['ng', '嗯', 'an unmarked ng'],
    ['r', '儿', 'a lone r'],
    ['xiǎo r', '小儿', 'an r cut off by a space'],
    [
      'Zhānmǔshì Nàishǐmìsī',
      '詹姆斯•',
      'syllable count differs once • is dropped',
    ],
    ['fāngàn', '方案', 'an ambiguous word without • (fang an / fan gan)'],
    ['Kǎnèimàn', '卡内曼', 'the apostrophe rule only breaks ties in • names'],
  ])('A %s (%s) still gives null: %s', (pinyin, hanzi) => {
    expect(textbookPinyinTone(pinyin, hanzi)).toBeNull();
  });
});
