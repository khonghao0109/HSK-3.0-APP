import { aiPinyin, blockText } from './ai-content-export';

describe('aiPinyin', () => {
  it.each([
    ['ben', 'ben3', 'běn'],
    ['na r', 'na3 r5', 'nǎr'],
    ['xi huan', 'xi3 huan5', 'xǐhuan'],
    ['nu: er', 'nu:3 er2', "nǚ'ér"],
    ['ke ai', 'ke3 ai4', "kě'ài"],
    // No tones to read: what is stored.
    ['ben', null, 'ben'],
    ['ben', '', 'ben'],
    ['ka la O K', 'ka3 la1 OK9', 'ka la O K'],
  ])('%s with tones %s is %s', (pinyin, pinyinTone, marked) => {
    expect(aiPinyin({ pinyin, pinyinTone })).toBe(marked);
  });
});

describe('blockText (M7.4b2)', () => {
  it('keeps the text a learner reads, in order', () => {
    expect(
      blockText([
        { type: 'text', value: 'Giới thiệu' },
        {
          type: 'grammar_point',
          title: 'Câu chữ 是',
          formula: [{ role: 'key', zh: '是', vi: 'Động từ' }],
          explanation: 'A 是 B',
          examples: [
            {
              hanzi: '我是学生。',
              pinyin: 'Wǒ shì',
              vi: 'Tôi',
              highlight: '是',
            },
          ],
        },
        {
          type: 'dialogue',
          audioMediaId: 9,
          lines: [
            { speaker: 'A', hanzi: '你好', pinyin: 'Nǐ hǎo', vi: 'Chào' },
          ],
        },
      ]),
    ).toEqual([
      'Giới thiệu',
      'Câu chữ 是',
      '是',
      'Động từ',
      'A 是 B',
      '我是学生。',
      'Wǒ shì',
      'Tôi',
      'A',
      '你好',
      'Nǐ hǎo',
      'Chào',
    ]);
  });

  it('drops markers, media and anything it does not know', () => {
    expect(
      blockText([
        { type: 'vocabulary_list', value: 'lesson_words' },
        { type: 'audio', url: 'https://cdn.example/a.mp3', title: 'Bài 1' },
        { type: 'image', url: 'https://cdn.example/a.png', alt: 'ảnh' },
        { type: 'text', value: 'x', internalNote: 'secret-note' },
        { type: 'quiz', answer: 'B' },
        'bare string',
        null,
      ]),
    ).toEqual(['x']);
    for (const notBlocks of [null, 'text', { type: 'text', value: 'x' }, 7])
      expect(blockText(notBlocks)).toEqual([]);
  });
});
