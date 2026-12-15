import { kokoroPhones, spokenPinyin } from './kokoro-phones';

const phones = (text: string, reading: string) =>
  kokoroPhones(text, reading).join('');

describe('kokoroPhones (Q508): every syllable is read as the manifest says', () => {
  // Expected strings are entries of lexicon-zh.txt shipped with Kokoro v1.1-zh.
  it.each([
    ['银行', 'yin2hang2', '阴2ㄏㄤ2'],
    ['行', 'xing2', 'ㄒ应2'],
    ['睡觉', 'shui4jiao4', 'ㄕ为4ㄐ要4'],
    ['觉', 'jue2', 'ㄐ月2'],
    ['什么', 'shen2me5', 'ㄕㄣ2ㄇㄜ5'],
    ['儿子', 'er2zi5', 'ㄦ2ㄗㄭ5'],
    ['哪儿', 'nar3', 'ㄋㄚR3'],
    ['一', 'yi1', 'ㄧ1'],
  ])('%s %s', (text, reading, expected) => {
    expect(phones(text, reading)).toBe(expected);
  });

  it('spells the finals pinyin writes differently after a glide or j/q/x/y', () => {
    expect(phones('月有文玉云', 'yue4you3wen2yu4yun2')).toBe('月4又3文2ㄩ4云2');
    expect(phones('去女吃六论', 'qu4nv3chi1liu4lun4')).toBe(
      'ㄑㄩ4ㄋㄩ3ㄔ十1ㄌ又4ㄌ文4',
    );
  });

  it('puts / between words and keeps the punctuation of the text', () => {
    expect(phones('您好，老师！', 'nin2 hao3 lao3shi1')).toBe(
      'ㄋ阴2/ㄏㄠ3, ㄌㄠ3ㄕ十1!',
    );
  });

  it.each([
    ['one syllable short', '我是', 'wo3'],
    ['one syllable over', '我', 'wo3 shi4'],
    ['not pinyin', '我', 'wok3'],
    ['no tone', '我', 'wo'],
    ['erhua without 儿', '哪里', 'nar3'],
    ['a digit that would be skipped', '我3', 'wo3 san1'],
  ])('refuses %s', (_name, text, reading) => {
    expect(() => kokoroPhones(text, reading)).toThrow();
  });
});

describe('spokenPinyin: the reviewed pinyin after tone sandhi', () => {
  it.each([
    ['你好！', 'Nǐ hǎo!', 'ni2 hao3'],
    [
      '我想买一个书包。',
      'Wǒ xiǎng mǎi yī ge shūbāo.',
      'wo2 xiang2 mai3 yi2 ge5 shu1bao1',
    ],
    ['不客气。', 'Bù kèqì.', 'bu2 ke4qi4'],
    ['不高兴', 'bù gāoxìng', 'bu4 gao1xing4'],
    ['一天', 'yī tiān', 'yi4 tian1'],
    ['十一点', 'shíyī diǎn', 'shi2yi1 dian3'],
    ['一', 'yī', 'yi1'],
    [
      '九点，我们快走吧。',
      'Jiǔ diǎn, wǒmen kuài zǒu ba.',
      'jiu2 dian3 wo3men5 kuai4 zou3 ba5',
    ],
    ['哪儿有', 'nǎr yǒu', 'nar2 you3'],
    ['星期一去', 'xīngqīyī qù', 'xing1qi1yi1 qu4'],
    ['你今天去哪儿？', 'Nǐ jīntiān qù nǎr?', 'ni3 jin1tian1 qu4 nar3'],
  ])('%s', (text, pinyin, expected) => {
    expect(spokenPinyin(text, pinyin)).toBe(expected);
  });

  it('refuses pinyin that does not fit the text', () => {
    expect(() => spokenPinyin('你好', 'nǐ')).toThrow();
  });
});
