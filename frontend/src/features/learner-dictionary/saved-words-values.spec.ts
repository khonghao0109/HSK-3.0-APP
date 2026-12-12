import { describe, expect, it } from 'vitest';

import {
  savedWordLevel,
  savedWordsHref,
  savedWordsPage,
} from './saved-words-values';

describe('Sổ từ values (Q481)', () => {
  it.each([
    ['HSK1', 'HSK1'],
    ['HSK6', 'HSK6'],
    ['HSK7_9', 'HSK7_9'],
    ['HSK7', null],
    ['hsk1', null],
    ['', null],
    [undefined, null],
  ])('reads ?level=%s as %s (only the codes the API accepts)', (raw, level) => {
    expect(savedWordLevel(raw)).toBe(level);
  });

  it('reads the first value of a repeated ?level=', () => {
    expect(savedWordLevel(['HSK2', 'HSK3'])).toBe('HSK2');
  });

  it.each([
    ['1', 1],
    ['12', 12],
    ['2.5', 1],
    ['0', 1],
    ['-3', 1],
    ['abc', 1],
    ['1e3', 1],
    [undefined, 1],
  ])('reads ?page=%s as page %s (whole numbers from 1 only)', (raw, page) => {
    expect(savedWordsPage(raw)).toBe(page);
  });

  it('builds links that keep the level and the search, page 1 without ?page=', () => {
    expect(savedWordsHref({ level: null, q: null })).toBe(
      '/learn/dictionary/saved',
    );
    expect(savedWordsHref({ level: 'HSK7_9', q: '学 习', page: 1 })).toBe(
      '/learn/dictionary/saved?level=HSK7_9&q=%E5%AD%A6+%E4%B9%A0',
    );
    expect(savedWordsHref({ level: null, q: 'xue', page: 3 })).toBe(
      '/learn/dictionary/saved?q=xue&page=3',
    );
  });
});
