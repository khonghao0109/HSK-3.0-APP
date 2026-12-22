import { joinHanzi, joinSegments, type Segment } from './video-segments';

const text = { hanzi: '好', pinyin: null, meaningVi: null };
const segment = (durationSeconds: number, ...starts: number[]): Segment => ({
  durationSeconds,
  lines: starts.map((start) => ({ start, end: start + 2, text })),
});
const join = (...segments: Segment[]) => {
  const { lines, ...rest } = joinSegments(segments);
  return { ...rest, starts: lines.map(({ startMs }) => startMs / 1000) };
};

describe('joinSegments', () => {
  it('drops times past a segment instead of reading them as video times', () => {
    expect(
      join(segment(300, 1), segment(300, 5, 290, 310, 480), segment(100, 3)),
    ).toEqual({
      starts: [1, 305, 590, 603],
      droppedLines: 2,
      durationSeconds: 700,
    });
  });

  it('reads a segment on the clock of the video, its duration too', () => {
    expect(join(segment(300, 1), segment(400, 299.5, 390, 450))).toEqual({
      starts: [1, 300, 390],
      droppedLines: 1,
      durationSeconds: 400,
    });
    // The lines on the clock of the video, the duration on that of the clip.
    expect(join(segment(300, 1), segment(100, 390))).toEqual({
      starts: [1, 390],
      droppedLines: 0,
      durationSeconds: 400,
    });
  });

  it('takes a last segment of 0 seconds at its word', () => {
    expect(join(segment(300, 1), segment(0, 100))).toEqual({
      starts: [1],
      droppedLines: 1,
      durationSeconds: 300,
    });
  });

  it('has no lines and no length without segments', () => {
    expect(join()).toEqual({ starts: [], droppedLines: 0, durationSeconds: 0 });
  });
});

describe('joinHanzi', () => {
  it('joins a line the model wrote word by word', () => {
    expect(
      joinHanzi(' 哈 , 各位 好 朋友 , 欢迎 来到 我 的 中文 频道 。 '),
    ).toBe('哈，各位好朋友，欢迎来到我的中文频道。');
  });
  it('keeps Latin words and their spaces', () => {
    expect(joinHanzi('我 喜欢 iPhone 15 Pro。')).toBe('我喜欢iPhone 15 Pro。');
    expect(joinHanzi('太阳会从东边升起来。')).toBe('太阳会从东边升起来。');
  });
});
