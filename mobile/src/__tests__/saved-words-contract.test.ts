/** `GET /dictionary/saved-words` (api.md A.5 "Sổ từ", Q481). */
import { ZodError } from 'zod';

import { parseSavedWordsPage, savedWordsPath } from '../api/saved-words-contract';

const meta = { requestId: 'r', timestamp: '2026-12-12T00:00:00.000Z', pagination: { page: 1, limit: 20, total: 21, totalPages: 2 } };
// The A.5 sample.
const word = {
  wordId: 12,
  hanzi: '学习',
  pinyin: 'xué xí',
  meaningVi: 'học tập',
  levelCode: 'HSK1',
  audio: { mediaId: 7, mimeType: 'audio/mpeg', duration: 2 },
  savedAt: '2026-12-10T08:30:00.000Z',
};
const body = (data: unknown, m: object = meta) => ({ success: true, data, meta: m });

describe('saved words page', () => {
  it('reads the A.5 sample with its pagination, and a word without meaning, level or audio', () => {
    const bare = { ...word, wordId: 13, meaningVi: null, levelCode: null, audio: null };
    expect(parseSavedWordsPage(body([word, bare]))).toEqual({ items: [word, bare], page: 1, total: 21, totalPages: 2 });
  });

  it('reads a page past the end as no words with the right total', () => {
    expect(parseSavedWordsPage(body([], { ...meta, pagination: { page: 3, limit: 20, total: 21, totalPages: 2 } }))).toEqual({ items: [], page: 3, total: 21, totalPages: 2 });
  });

  it.each([
    ['no pagination', body([word], { requestId: 'r', timestamp: meta.timestamp })],
    ['a pagination without a total', body([word], { ...meta, pagination: { page: 1, limit: 20, totalPages: 2 } })],
    ['a word id that is not a positive integer', body([{ ...word, wordId: 0 }])],
    ['an empty headword', body([{ ...word, hanzi: '' }])],
    ['audio as a URL', body([{ ...word, audio: 'https://cdn.test/a.mp3' }])],
    ['audio without a media id', body([{ ...word, audio: { mimeType: 'audio/mpeg', duration: 2 } }])],
    ['no savedAt', body([{ ...word, savedAt: undefined }])],
    ['one word instead of a list', body(word)],
    ['a failed envelope', { success: false, data: [word], meta }],
  ])('refuses %s', (_label, value) => {
    expect(() => parseSavedWordsPage(value)).toThrow(ZodError);
  });
});

describe('saved words path', () => {
  it('asks for one page of 20, newest first, without the filters left out', () => {
    expect(savedWordsPath({ page: 1, levelCode: null, q: null })).toBe('/dictionary/saved-words?page=1&limit=20');
  });

  it('adds the level and the encoded search', () => {
    expect(savedWordsPath({ page: 2, levelCode: 'HSK7_9', q: '学 习&x' })).toBe('/dictionary/saved-words?page=2&limit=20&levelCode=HSK7_9&q=%E5%AD%A6%20%E4%B9%A0%26x');
  });
});
