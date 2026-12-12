import { describe, expect, it } from 'vitest';

import {
  lineIndexAt,
  thumbChars,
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
