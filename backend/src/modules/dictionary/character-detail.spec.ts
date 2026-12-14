import { BadRequestException } from '@nestjs/common';

import {
  parseCharacterParam,
  toWordCharacters,
  type CharacterInfoRow,
} from './character-detail';

const row = (over: Partial<CharacterInfoRow>): CharacterInfoRow => ({
  hanzi: '学',
  hanViet: 'học',
  strokeCount: 8,
  radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 },
  ...over,
});

describe('toWordCharacters (M3.4d)', () => {
  it('lists the distinct Han characters of the word in order, with their data', () => {
    expect(
      toWordCharacters('学习学', [
        row({ hanzi: '习', hanViet: 'tập', strokeCount: 3, radical: null }),
        row({}),
      ]),
    ).toEqual([
      {
        hanzi: '学',
        hanViet: 'học',
        strokeCount: 8,
        radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 },
      },
      { hanzi: '习', hanViet: 'tập', strokeCount: 3, radical: null },
    ]);
  });

  it('keeps a character without data, with nulls, and drops what is not Han', () => {
    expect(toWordCharacters('卡拉OK', [])).toEqual([
      { hanzi: '卡', hanViet: null, strokeCount: null, radical: null },
      { hanzi: '拉', hanViet: null, strokeCount: null, radical: null },
    ]);
  });
});

describe('parseCharacterParam', () => {
  it('takes one Han character, also outside the BMP', () => {
    expect(parseCharacterParam('好')).toBe('好');
    expect(parseCharacterParam('𠀀')).toBe('𠀀');
  });

  it.each([['你好'], ['a'], [''], ['1'], ['，'], [undefined]])(
    'refuses %j with 400',
    (raw) => {
      expect(() => parseCharacterParam(raw)).toThrow(BadRequestException);
    },
  );
});
