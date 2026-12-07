import { errorCode } from './migrate';

describe('errorCode', () => {
  it.each<[string, unknown, string]>([
    ['a SQLSTATE', { code: '42P07' }, '42P07'],
    [
      'a Node error code',
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:5432'), {
        code: 'ECONNREFUSED',
      }),
      'ECONNREFUSED',
    ],
    ['an error without a code', new Error('test-db-host.internal'), 'unknown'],
    ['a numeric code', { code: 20 }, 'unknown'],
    [
      'a code that is free text',
      { code: 'postgresql://rag:test-pw@db.internal:5432/x' },
      'unknown',
    ],
    ['a code with a line break', { code: 'E1\nlog line' }, 'unknown'],
    ['null', null, 'unknown'],
    ['a string', 'ECONNREFUSED', 'unknown'],
  ])('reads %s', (_name, error, expected) => {
    expect(errorCode(error)).toBe(expected);
  });
});
