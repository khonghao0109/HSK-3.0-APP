import { describe, expect, it } from 'vitest';

import {
  centerScrollTop,
  lineIndexAt,
  recentlyScrolled,
  sentenceWords,
  splitLineTimed,
  thumbChars,
  tokenStateAt,
  thumbTone,
  videoDuration,
  videosHref,
  youtubeWatchUrl,
} from './video-values';

const line = (startMs: number, endMs: number) => ({
  startMs,
  endMs,
  hanzi: '你好',
  pinyin: null,
  meaningVi: null,
});

describe('learner video values', () => {
  it('formats the subtitle duration (Q424) as mm:ss, h:mm:ss from one hour', () => {
    expect(videoDuration(null)).toBe(null);
    expect(videoDuration(402_000)).toBe('06:42');
    expect(videoDuration(3_725_400)).toBe('1:02:05');
  });

  it('draws the thumbnail from the title, else the description, else the level (Q473)', () => {
    expect(
      thumbChars({
        title: 'Mua sắm: 买东西',
        description: null,
        level: { code: 'HSK2' },
      }),
    ).toBe('买东');
    expect(
      thumbChars({
        title: 'Chào hỏi',
        description: '你好，再见',
        level: { code: 'HSK1' },
      }),
    ).toBe('你好');
    expect(
      thumbChars({
        title: 'Tin tức',
        description: null,
        level: { code: 'HSK7_9' },
      }),
    ).toBe('七');
    expect(
      thumbChars({
        title: 'Tin tức',
        description: null,
        level: { code: 'HSK4' },
      }),
    ).toBe('四');
    expect([1, 2, 6, 7].map(thumbTone)).toEqual([1, 2, 6, 1]);
  });

  it('keeps the previous line in a gap and none before the first (Q473)', () => {
    const lines = [line(1000, 2000), line(3000, 4000), line(4000, 5000)];
    expect(lineIndexAt(lines, 0)).toBe(-1);
    expect(lineIndexAt(lines, 1000)).toBe(0);
    expect(lineIndexAt(lines, 2500)).toBe(0);
    expect(lineIndexAt(lines, 4000)).toBe(2);
    expect(lineIndexAt(lines, 99_000)).toBe(2);
    expect(lineIndexAt([], 10)).toBe(-1);
  });

  it('builds the YouTube link only from a checked id', () => {
    expect(youtubeWatchUrl('dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    expect(youtubeWatchUrl('dQw4w9WgXc"><')).toBeNull();
    expect(youtubeWatchUrl('short')).toBeNull();
  });

  it('keeps the level chip in the list URL', () => {
    expect(videosHref(null)).toBe('/learn/videos');
    expect(videosHref('HSK3')).toBe('/learn/videos?level=HSK3');
    expect(videosHref('HSK3', 2)).toBe('/learn/videos?level=HSK3&page=2');
  });
});

describe('splitLineTimed (Q572 karaoke)', () => {
  const timed = (hanzi: string, startMs: number, endMs: number) => ({
    startMs,
    endMs,
    hanzi,
  });
  const spans = (tokens: ReturnType<typeof splitLineTimed>) =>
    tokens.map((token) => [
      token.text,
      token.startMs,
      token.endMs,
      token.isWord,
    ]);

  it('takes the longest word of the video: 好朋友 wins over 好', () => {
    expect(
      spans(
        splitLineTimed(timed('我有好朋友。', 0, 5000), [
          '好',
          '好朋友',
          '朋友',
        ]),
      ),
    ).toEqual([
      ['我', 0, 1000, true],
      ['有', 1000, 2000, true],
      ['好朋友', 2000, 5000, true],
      ['。', 5000, 5000, false],
    ]);
  });

  it('gives punctuation and spaces no time, and splits unmatched hanzi one by one', () => {
    expect(spans(splitLineTimed(timed('你好， 再见', 1000, 5000), []))).toEqual(
      [
        ['你', 1000, 2000, true],
        ['好', 2000, 3000, true],
        ['， ', 3000, 3000, false],
        ['再', 3000, 4000, true],
        ['见', 4000, 5000, true],
      ],
    );
  });

  it('counts a run of digits or Latin letters as one hanzi', () => {
    expect(spans(splitLineTimed(timed('学会2500个wifi', 0, 6000), []))).toEqual(
      [
        ['学', 0, 1200, true],
        ['会', 1200, 2400, true],
        ['2500', 2400, 3600, true],
        ['个', 3600, 4800, true],
        ['wifi', 4800, 6000, true],
      ],
    );
  });

  it('gives every token no time when the line ends at or before its start', () => {
    const tokens = splitLineTimed(timed('你好', 3000, 2000), ['你好']);
    expect(spans(tokens)).toEqual([['你好', 3000, 3000, true]]);
    expect(tokenStateAt(tokens[0]!, timed('你好', 3000, 2000), 3000)).toBe(
      undefined,
    );
  });

  it('marks the token being read, those read and those to come, and nothing outside the line', () => {
    const line = timed('你好，再见', 1000, 5000);
    const tokens = splitLineTimed(line, ['再见']);
    const states = (ms: number) =>
      tokens.map((token) => tokenStateAt(token, line, ms));
    expect(states(2500)).toEqual(['past', 'now', 'next', 'next']);
    expect(states(3000)).toEqual(['past', 'past', 'past', 'now']);
    expect(states(999)).toEqual([undefined, undefined, undefined, undefined]);
    expect(states(5000)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('sentenceWords (Q573)', () => {
  const word = (hanzi: string) => ({ hanzi, levelCode: null });
  const words = [word('好'), word('好朋友'), word('朋友'), word('我')];

  it('lists the words of the line in order, longest match first, each once', () => {
    expect(
      sentenceWords(
        { startMs: 0, endMs: 4000, hanzi: '我有好朋友，好朋友。' },
        words,
      ).map((entry) => entry.hanzi),
    ).toEqual(['我', '好朋友']);
  });

  it('is empty for a line with no word of the video', () => {
    expect(
      sentenceWords({ startMs: 0, endMs: 1000, hanzi: '谢谢！' }, words),
    ).toEqual([]);
  });
});

describe('lines box scroll (Q574)', () => {
  const box = { itemHeight: 40, viewHeight: 300, contentHeight: 2000 };

  it('puts the line in the middle of the box, clamped to the top and the bottom', () => {
    expect(centerScrollTop({ ...box, itemTop: 500 })).toBe(370);
    expect(centerScrollTop({ ...box, itemTop: 40 })).toBe(0);
    expect(centerScrollTop({ ...box, itemTop: 1960 })).toBe(1700);
    expect(centerScrollTop({ ...box, itemTop: 100, contentHeight: 200 })).toBe(
      0,
    );
  });

  it('holds off for 4 seconds after the learner scrolled the box', () => {
    expect(recentlyScrolled(-Infinity, 10_000)).toBe(false);
    expect(recentlyScrolled(10_000, 13_999)).toBe(true);
    expect(recentlyScrolled(10_000, 14_000)).toBe(false);
  });
});
