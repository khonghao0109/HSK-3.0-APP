/** `GET /dictionary` and `GET /dictionary/words/:id` (api.md A.5), M7.7c Pha C. */
import { ZodError } from 'zod';

import { parseSearchResults, parseWordPage } from '../api/dictionary-contract';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const body = (data: unknown) => ({ success: true, data, meta });

// The two samples of api.md A.5.
const item = { id: 12, hanzi: '学习', pinyin: 'xué xí', pinyinTone: 'xue2 xi2', meanings: [{ en: 'to study', vi: 'học tập' }], level: 'HSK 1' };
const source = { name: 'Nguồn thử', version: '1.0.0', license: null, attribution: null };
const page = {
  id: 12,
  hanzi: '学习',
  traditional: '學習',
  pinyin: 'xué xí',
  pinyinTone: 'xue2 xi2',
  example: '我每天都学习中文。',
  meanings: [{ order: 1, en: 'to study', vi: 'học tập', partOfSpeech: 'verb', usage: null, note: null }],
  levels: [{ code: 'HSK1', name: 'HSK 1' }],
  sources: [source],
  audio: null,
  examples: [{ hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí Zhōngwén.', vi: 'Tôi đang học tiếng Trung.', en: null, source, audio: null }],
  related: [{ ...item, id: 31, hanzi: '学生' }],
  hanViet: 'học tập',
  characters: [
    { hanzi: '学', hanViet: 'học', strokeCount: 8, radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 } },
    { hanzi: '习', hanViet: 'tập', strokeCount: null, radical: null },
  ],
};

describe('search results', () => {
  it('reads the A.5 sample', () => {
    expect(parseSearchResults(body([item, { ...item, id: 13, pinyinTone: null, level: null, meanings: [] }]))).toHaveLength(2);
  });

  it.each([
    ['a row without an id', [{ ...item, id: undefined }]],
    ['an id that is not a positive integer', [{ ...item, id: 0 }]],
    ['an empty headword', [{ ...item, hanzi: '' }]],
    ['meanings that are not a list', [{ ...item, meanings: 'học tập' }]],
    ['a meaning without "vi"', [{ ...item, meanings: [{ en: 'x' }] }]],
    ['a level object instead of its name', [{ ...item, level: { code: 'HSK1' } }]],
    ['one word instead of a list', item],
  ])('refuses %s', (_label, data) => {
    expect(() => parseSearchResults(body(data))).toThrow(ZodError);
  });
});

describe('word page', () => {
  it('reads the A.5 sample, with and without audio', () => {
    expect(parseWordPage(body(page))).toMatchObject({ hanzi: '学习', traditional: '學習', audio: null, related: [{ id: 31 }] });
    const spoken = { mediaId: 9, mimeType: 'audio/mpeg', duration: 1 };
    expect(parseWordPage(body({ ...page, audio: spoken })).audio).toEqual(spoken);
    expect(parseWordPage(body({ ...page, traditional: null, pinyinTone: null, example: null, examples: [], related: [] })).examples).toEqual([]);
  });

  it.each([
    ['no examples list', { ...page, examples: undefined }],
    ['no related list', { ...page, related: undefined }],
    ['no characters list', { ...page, characters: undefined }],
    ['a radical without its strokes', { ...page, characters: [{ ...page.characters[0], radical: { hanzi: '子', hanViet: null } }] }],
    ['audio as a URL', { ...page, audio: 'https://cdn.test/a.mp3' }],
    ['audio without a media id', { ...page, audio: { mimeType: 'audio/mpeg', duration: 1 } }],
    ['an example without its source', { ...page, examples: [{ ...page.examples[0], source: undefined }] }],
    ['a source without a name', { ...page, sources: [{ version: '1', license: null, attribution: null }] }],
    ['a level without a name', { ...page, levels: [{ code: 'HSK1' }] }],
    ['a meaning without "vi"', { ...page, meanings: [{ order: 1, en: 'x' }] }],
  ])('refuses %s', (_label, data) => {
    expect(() => parseWordPage(body(data))).toThrow(ZodError);
  });

  it('refuses a failure envelope', () => {
    expect(() => parseWordPage({ success: false, error: { code: 'WORD_NOT_FOUND', message: 'x' }, meta })).toThrow(ZodError);
  });
});
