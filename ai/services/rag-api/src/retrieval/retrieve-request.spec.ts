import { SOURCE_TYPES } from '../source-types';
import { parseRetrieveBody } from './retrieve-request';

describe('parseRetrieveBody (M7.4b3)', () => {
  it('fills the defaults and trims the query', () => {
    expect(parseRetrieveBody({ query: '  你好 nghĩa là gì?  ' })).toEqual({
      query: '你好 nghĩa là gì?',
      levels: null,
      types: null,
      topK: 5,
    });
  });

  it('accepts every allowed key', () => {
    expect(
      parseRetrieveBody({
        query: 'q',
        levels: ['HSK1', 'HSK2', 'HSK7_9'],
        types: [...SOURCE_TYPES],
        topK: 20,
      }),
    ).toEqual({
      query: 'q',
      levels: ['HSK1', 'HSK2', 'HSK7_9'],
      types: ['word', 'grammar', 'topic', 'lesson'],
      topK: 20,
    });
    expect(parseRetrieveBody({ query: 'x'.repeat(1000), topK: 1 })?.topK).toBe(
      1,
    );
    const every = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9'];
    expect(parseRetrieveBody({ query: 'q', levels: every })?.levels).toEqual(
      every,
    );
  });

  it.each([
    'userId',
    'accessToken',
    'username',
    'authorization',
    'level',
    'limit',
    'minScore',
    'history',
    'toString',
  ])('refuses the unknown key %s', (key) => {
    expect(parseRetrieveBody({ query: 'q', [key]: 'x' })).toBeNull();
    expect(parseRetrieveBody({ query: 'q', [key]: undefined })).toBeNull();
  });

  it.each<[string, unknown]>([
    ['no body', undefined],
    ['null', null],
    ['an array', [{ query: 'q' }]],
    ['a string', 'q'],
    ['an empty object', {}],
    ['a numeric query', { query: 7 }],
    ['an empty query', { query: '' }],
    ['a blank query', { query: ' \n\t ' }],
    ['a query of 1001 characters', { query: 'x'.repeat(1001) }],
    ['a query in an array', { query: ['q'] }],
    ['levels as a string', { query: 'q', levels: 'HSK1' }],
    ['levels as null', { query: 'q', levels: null }],
    ['no level', { query: 'q', levels: [] }],
    ['eight levels', { query: 'q', levels: Array(8).fill('HSK1') }],
    ['the level HSK10', { query: 'q', levels: ['HSK10'] }],
    ['the level HSK8', { query: 'q', levels: ['HSK8'] }],
    ['the level HSK3_9', { query: 'q', levels: ['HSK3_9'] }],
    ['the level HSK7', { query: 'q', levels: ['HSK7'] }],
    ['the level HSK9', { query: 'q', levels: ['HSK9'] }],
    ['the level HSK0', { query: 'q', levels: ['HSK0'] }],
    [
      'a known level next to an unknown one',
      { query: 'q', levels: ['HSK1', 'HSK8'] },
    ],
    ['a level in lower case', { query: 'q', levels: ['hsk1'] }],
    ['a level with a space', { query: 'q', levels: ['HSK1 '] }],
    ['a level with a second line', { query: 'q', levels: ['HSK1\nx'] }],
    ['a numeric level', { query: 'q', levels: [1] }],
    ['types as a string', { query: 'q', types: 'word' }],
    ['types as null', { query: 'q', types: null }],
    ['no type', { query: 'q', types: [] }],
    ['an unknown type', { query: 'q', types: ['word', 'exam'] }],
    ['a duplicate type', { query: 'q', types: ['word', 'word'] }],
    ['a numeric type', { query: 'q', types: [1] }],
    ['topK of zero', { query: 'q', topK: 0 }],
    ['topK of 21', { query: 'q', topK: 21 }],
    ['a fractional topK', { query: 'q', topK: 2.5 }],
    ['topK as a string', { query: 'q', topK: '5' }],
    ['topK as null', { query: 'q', topK: null }],
  ])('refuses %s', (_name, body) => {
    expect(parseRetrieveBody(body)).toBeNull();
  });
});
