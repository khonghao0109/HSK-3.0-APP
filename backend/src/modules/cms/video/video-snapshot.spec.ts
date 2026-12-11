import { hasSubmittableLine, parseVideoSnapshot } from './video-snapshot';

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  youtubeVideoId: 'dQw4w9WgXcQ',
  title: 'Đặt phòng',
  channel: null,
  description: null,
  levelId: 3,
  orderIndex: 1,
  lines: [
    {
      startMs: 0,
      endMs: 1000,
      hanzi: '你好',
      pinyin: null,
      meaningVi: 'Xin chào',
    },
  ],
  words: [{ hanzi: '你好', wordId: 9, levelId: 3, occurrences: 1 }],
  ...overrides,
});

describe('hasSubmittableLine', () => {
  it('needs one line with both hanzi and a non-blank Vietnamese meaning', () => {
    const line = { startMs: 0, endMs: 1, hanzi: '你好', pinyin: null };
    expect(hasSubmittableLine([{ ...line, meaningVi: null }])).toBe(false);
    expect(hasSubmittableLine([{ ...line, meaningVi: '  ' }])).toBe(false);
    expect(
      hasSubmittableLine([{ ...line, hanzi: '  ', meaningVi: 'Xin chào' }]),
    ).toBe(false);
    expect(
      hasSubmittableLine([
        { ...line, meaningVi: null },
        { ...line, meaningVi: 'Xin chào' },
      ]),
    ).toBe(true);
  });
});

describe('parseVideoSnapshot', () => {
  it('returns a well-formed publishable snapshot', () => {
    expect(parseVideoSnapshot(snapshot())).toEqual(snapshot());
  });

  it.each([
    ['not an object', 'x'],
    ['a bad video id', snapshot({ youtubeVideoId: 'nope' })],
    ['a non-integer level', snapshot({ levelId: '3' })],
    [
      'a line with an invalid time',
      snapshot({
        lines: [
          { startMs: 5, endMs: 5, hanzi: '你', pinyin: null, meaningVi: 'a' },
        ],
      }),
    ],
    [
      'no line with a Vietnamese meaning',
      snapshot({
        lines: [
          { startMs: 0, endMs: 5, hanzi: '你', pinyin: null, meaningVi: null },
        ],
      }),
    ],
    [
      'a word without hanzi',
      snapshot({ words: [{ wordId: null, levelId: null, occurrences: 1 }] }),
    ],
  ])('rejects %s', (_label, value) => {
    expect(parseVideoSnapshot(value)).toBeNull();
  });
});
