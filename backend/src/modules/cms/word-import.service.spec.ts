import { validateWordRows } from './word-import.service';

const row = {
  hanzi: '学生',
  pinyin: 'xuéshēng',
  pinyinTone: 'Xue2 Sheng1',
  levelIds: [1],
  meanings: [{ meaningVi: ' học sinh ' }],
};

describe('validateWordRows', () => {
  it('normalizes a row and lets optional fields be left out', () => {
    const result = validateWordRows([row, { hanzi: '好', pinyin: 'hǎo' }]);
    expect(result.errors).toEqual([]);
    expect(result.rows.map(({ key }) => key)).toEqual([
      '学生|xuesheng|xue2 sheng1',
      '好|hao|',
    ]);
    expect(result.rows[0].row).toMatchObject({
      pinyinTone: 'xue2 sheng1',
      meanings: [{ meaningVi: 'học sinh' }],
    });
    expect(result.rows[1].row.levelIds).toBeUndefined();
  });

  it('reports each bad row with a code and a path, never a value', () => {
    expect(
      validateWordRows([
        'x',
        { ...row, hanzi: '' },
        { ...row, levelIds: ['a'] },
        { ...row, meanings: [{ meaningVi: 'a', meaningEn: 'x'.repeat(501) }] },
        { ...row, hanzi: '字'.repeat(33) },
        { ...row, id: 1 },
      ]).errors,
    ).toEqual([
      { rowNumber: 1, code: 'OBJECT_REQUIRED', path: '$' },
      { rowNumber: 2, code: 'REQUIRED_FIELD', path: 'hanzi' },
      { rowNumber: 3, code: 'INVALID_VALUE', path: 'levelIds' },
      { rowNumber: 4, code: 'INVALID_VALUE', path: 'meanings[0].meaningEn' },
      { rowNumber: 5, code: 'INVALID_VALUE', path: 'hanzi' },
      { rowNumber: 6, code: 'UNEXPECTED_FIELD', path: 'id' },
    ]);
  });

  it.each([
    ['nü3 er2', 'nu:3 er2'],
    ['nv3 er2', 'nu:3 er2'],
    ['xue2 sheng', 'xue2 sheng5'],
  ])('reads pinyinTone %p as %p (CC-CEDICT spelling)', (typed, stored) => {
    const word = { hanzi: '女儿', pinyin: 'nü er' };
    const result = validateWordRows([
      { ...word, pinyinTone: typed },
      { ...word, pinyinTone: stored },
    ]);
    expect(result.errors.map(({ code }) => code)).toEqual([
      'DUPLICATE_WORD_IN_BATCH',
      'DUPLICATE_WORD_IN_BATCH',
    ]);
  });

  it('reads a pinyinTone without any number as left out', () => {
    const result = validateWordRows([
      { hanzi: '学生', pinyin: 'xué sheng', pinyinTone: 'xue sheng' },
    ]);
    expect(result.errors).toEqual([]);
    expect(result.rows[0]).toMatchObject({
      key: '学生|xuesheng|',
      row: { pinyinTone: null },
    });
  });

  it('flags every row of a repeated word, whatever the spacing', () => {
    const result = validateWordRows([
      row,
      { ...row, pinyin: 'xue sheng' },
      { ...row, pinyinTone: 'xue2 sheng5' },
    ]);
    expect(result.errors).toEqual([
      { rowNumber: 1, code: 'DUPLICATE_WORD_IN_BATCH', path: 'hanzi' },
      { rowNumber: 2, code: 'DUPLICATE_WORD_IN_BATCH', path: 'hanzi' },
    ]);
    expect(result.rows.map(({ rowNumber }) => rowNumber)).toEqual([3]);
  });
});
