import { parseWordSnapshot, wordSnapshot } from './word-snapshot';

const valid = {
  hanzi: ' 学生 ',
  traditional: '',
  pinyin: 'Xué sheng',
  pinyinTone: 'XUE2 sheng5',
  hanViet: 'Học Sinh',
  levelIds: [3, 1, 3],
  meanings: [
    { meaningVi: ' học sinh ', meaningEn: null, partOfSpeech: 'n' },
    { meaningEn: 'student' },
  ],
};

function invalidCode(snapshot: unknown) {
  try {
    parseWordSnapshot(snapshot as never);
  } catch (error) {
    return (error as { response?: { code?: string } }).response?.code;
  }
  return 'accepted';
}

describe('word snapshot (M5.4)', () => {
  it('normalizes a valid snapshot: trims, toneless pinyin, sorted unique levels', () => {
    expect(parseWordSnapshot(valid)).toEqual({
      hanzi: '学生',
      traditional: null,
      pinyin: 'xue sheng',
      pinyinTone: 'xue2 sheng5',
      hanViet: 'học sinh',
      levelIds: [1, 3],
      meanings: [
        { meaningVi: 'học sinh', meaningEn: null, partOfSpeech: 'n' },
        { meaningVi: null, meaningEn: 'student', partOfSpeech: null },
      ],
    });
  });

  it('is stable: parsing its own output gives the same snapshot', () => {
    const once = parseWordSnapshot(valid);
    expect(parseWordSnapshot(once)).toEqual(once);
    expect(wordSnapshot(once)).toEqual(once);
  });

  it('accepts a word without meanings or levels (source rows may cover it)', () => {
    expect(
      parseWordSnapshot({ ...valid, levelIds: [], meanings: [] }),
    ).toMatchObject({ levelIds: [], meanings: [] });
  });

  it.each([
    ['not an object', 'x'],
    ['an array', []],
    ['blank hanzi', { ...valid, hanzi: '  ' }],
    ['missing pinyin', { ...valid, pinyin: undefined }],
    ['bad pinyinTone', { ...valid, pinyinTone: 'xué shēng' }],
    ['meaning without text', { ...valid, meanings: [{ partOfSpeech: 'n' }] }],
    ['blank meaning text', { ...valid, meanings: [{ meaningVi: ' ' }] }],
    [
      'unknown meaning field',
      { ...valid, meanings: [{ meaningVi: 'a', x: 1 }] },
    ],
    ['21 meanings', { ...valid, meanings: Array(21).fill({ meaningVi: 'a' }) }],
    ['level id 0', { ...valid, levelIds: [0] }],
    ['level id not an int', { ...valid, levelIds: [1.5] }],
    ['unknown field', { ...valid, audioId: 1 }],
  ])('rejects %s with CONTENT_REVISION_INVALID', (_name, snapshot) => {
    expect(invalidCode(snapshot)).toBe('CONTENT_REVISION_INVALID');
  });
});
