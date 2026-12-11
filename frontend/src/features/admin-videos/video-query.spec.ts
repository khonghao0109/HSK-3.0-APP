import { describe, expect, it } from 'vitest';

import {
  parseVideoQuery,
  serializeVideoQuery,
  withVideoPage,
} from './video-query';

describe('parseVideoQuery', () => {
  it('keeps valid filters in the backend parameter names', () => {
    const query = parseVideoQuery({
      page: '2',
      limit: '50',
      levelId: '3',
      status: 'published',
      reviewState: 'changes_requested',
      search: '  khách sạn ',
    });
    expect(query).toEqual({
      page: 2,
      limit: 50,
      levelId: 3,
      status: 'published',
      reviewState: 'changes_requested',
      search: 'khách sạn',
    });
    expect(serializeVideoQuery(query).toString()).toBe(
      'page=2&limit=50&levelId=3&status=published&reviewState=changes_requested&search=kh%C3%A1ch+s%E1%BA%A1n',
    );
  });

  it('drops broken values instead of sending them to the backend', () => {
    expect(
      parseVideoQuery({
        page: 'abc',
        limit: '9999',
        levelId: '2147483648',
        status: 'deleted',
        reviewState: 'approved ',
        search: '   ',
      }),
    ).toEqual({ page: 1, limit: 20 });
    expect(
      parseVideoQuery({ search: 'x'.repeat(250), page: ['3', '4'] }),
    ).toEqual({ page: 3, limit: 20, search: 'x'.repeat(200) });
  });

  it('builds page links that keep the filters', () => {
    const query = parseVideoQuery({ levelId: '3', page: '2' });
    expect(withVideoPage(query, 3)).toBe('?page=3&limit=20&levelId=3');
    expect(withVideoPage(query, 0)).toBe('?page=1&limit=20&levelId=3');
  });
});
