import { describe, expect, it } from 'vitest';

import { parseWordQuery, serializeWordQuery, wordPageHref } from './word-query';

describe('word list URL query (M5.4, A.8f)', () => {
  it('falls back to defaults for missing or broken values', () => {
    expect(parseWordQuery({})).toEqual({ page: 1, limit: 20 });
    expect(
      parseWordQuery({
        page: 'abc',
        limit: '51',
        status: 'sai',
        hasMeaningVi: 'maybe',
        levelId: '-1',
        q: '   ',
      }),
    ).toEqual({ page: 1, limit: 20 });
    // Above PostgreSQL int4 the backend DTO answers 400, so drop them here.
    expect(
      parseWordQuery({ page: '3000000000', levelId: '3000000000' }),
    ).toEqual({ page: 1, limit: 20 });
  });

  it('keeps the backend filters and caps q at 64 characters', () => {
    const query = parseWordQuery({
      page: '2',
      limit: '50',
      q: ` ${'学'.repeat(70)} `,
      levelId: '3',
      status: 'published',
      hasMeaningVi: 'false',
    });
    expect(query).toEqual({
      page: 2,
      limit: 50,
      q: '学'.repeat(64),
      levelId: 3,
      status: 'published',
      hasMeaningVi: 'false',
    });
  });

  it('serializes to the backend query and builds page links', () => {
    const query = parseWordQuery({
      q: '旅行',
      levelId: '3',
      status: 'draft',
      hasMeaningVi: 'true',
    });
    expect(serializeWordQuery(query).toString()).toBe(
      'page=1&limit=20&q=%E6%97%85%E8%A1%8C&levelId=3&status=draft&hasMeaningVi=true',
    );
    expect(wordPageHref(query, 3)).toBe(
      '/admin/words?page=3&limit=20&q=%E6%97%85%E8%A1%8C&levelId=3&status=draft&hasMeaningVi=true',
    );
    expect(wordPageHref({ page: 2, limit: 20 }, 0)).toBe(
      '/admin/words?page=1&limit=20',
    );
  });
});
