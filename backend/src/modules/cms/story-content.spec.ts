import { storyContentIssue } from './story-content';

describe('storyContentIssue (Q458)', () => {
  const paragraph = { type: 'paragraph', hanzi: '我是学生。' };

  it.each([
    ['a legacy text block', [{ type: 'text', value: 'Ngày xưa…' }]],
    ['a hanzi-only paragraph', [paragraph]],
    [
      'a full paragraph',
      [{ ...paragraph, pinyin: 'Wǒ shì xuésheng.', meaningVi: 'Tôi là HS.' }],
    ],
    ['null optional fields', [{ ...paragraph, pinyin: null, meaningVi: null }]],
    ['a mix of both kinds', [{ type: 'text', value: 'Mở đầu' }, paragraph]],
    ['200 blocks', Array.from({ length: 200 }, () => paragraph)],
    ['2000-char fields', [{ ...paragraph, hanzi: '字'.repeat(2000) }]],
  ])('accepts %s', (_label, content) => {
    expect(storyContentIssue(content)).toBeNull();
  });

  it.each([
    ['a non-array', { type: 'text', value: 'x' }, '$'],
    ['an empty array', [], '$'],
    ['201 blocks', Array.from({ length: 201 }, () => paragraph), '$'],
    ['a non-object block', ['text'], '$[0]'],
    ['an unknown block type', [{ type: 'image', value: 'x' }], '$[0].type'],
    ['a prototype key as type', [{ type: 'constructor' }], '$[0].type'],
    ['a paragraph without hanzi', [{ type: 'paragraph' }], '$[0].hanzi'],
    ['a blank hanzi', [{ ...paragraph, hanzi: '   ' }], '$[0].hanzi'],
    [
      'a 2001-char hanzi',
      [{ ...paragraph, hanzi: '字'.repeat(2001) }],
      '$[0].hanzi',
    ],
    [
      'a 2001-char pinyin',
      [{ ...paragraph, pinyin: 'a'.repeat(2001) }],
      '$[0].pinyin',
    ],
    ['a numeric meaningVi', [{ ...paragraph, meaningVi: 1 }], '$[0].meaningVi'],
    [
      'an unknown paragraph field',
      [{ ...paragraph, audioId: 3 }],
      '$[0].audioId',
    ],
    ['a text block without value', [{ type: 'text' }], '$[0].value'],
    [
      'an unknown text field',
      [{ type: 'text', value: 'x', hanzi: 'y' }],
      '$[0].hanzi',
    ],
  ])('rejects %s at %s', (_label, content, path) => {
    expect(storyContentIssue(content)).toBe(path);
  });
});
