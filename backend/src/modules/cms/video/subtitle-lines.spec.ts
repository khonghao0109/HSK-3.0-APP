import { SubtitleLine, validateSubtitleLines } from './subtitle-lines';

const line = (
  startMs: number,
  endMs: number,
  hanzi = '你好',
): SubtitleLine => ({ startMs, endMs, hanzi, pinyin: null, meaningVi: null });

describe('validateSubtitleLines', () => {
  it('accepts ordered lines, including one that starts exactly where the previous ends', () => {
    expect(
      validateSubtitleLines([
        line(0, 1000),
        line(1000, 2000),
        line(2500, 4000),
      ]),
    ).toEqual([]);
  });

  it('rejects end equal to start and end before start, with the 1-based line number', () => {
    expect(validateSubtitleLines([line(0, 1000), line(2000, 2000)])).toEqual([
      { line: 2, code: 'LINE_END_NOT_AFTER_START' },
    ]);
    expect(validateSubtitleLines([line(3000, 2000)])).toEqual([
      { line: 1, code: 'LINE_END_NOT_AFTER_START' },
    ]);
  });

  it('rejects a line that overlaps the previous one', () => {
    expect(validateSubtitleLines([line(0, 2000), line(1999, 3000)])).toEqual([
      { line: 2, code: 'LINE_OVERLAP' },
    ]);
  });

  it('rejects a line that starts before the previous one', () => {
    expect(validateSubtitleLines([line(5000, 6000), line(1000, 2000)])).toEqual(
      [{ line: 2, code: 'LINE_OUT_OF_ORDER' }],
    );
  });

  it('rejects empty or whitespace-only hanzi', () => {
    expect(validateSubtitleLines([line(0, 1000, '  ')])).toEqual([
      { line: 1, code: 'LINE_TEXT_EMPTY' },
    ]);
  });

  it('rejects hanzi longer than 500 characters', () => {
    expect(validateSubtitleLines([line(0, 1000, '好'.repeat(501))])).toEqual([
      { line: 1, code: 'LINE_TEXT_TOO_LONG' },
    ]);
  });

  it('rejects times outside 0..99:59:59,999', () => {
    expect(
      validateSubtitleLines([line(-1, 1000), line(2000, 360_000_000)]),
    ).toEqual([
      { line: 1, code: 'LINE_TIME_OUT_OF_RANGE' },
      { line: 2, code: 'LINE_TIME_OUT_OF_RANGE' },
    ]);
  });

  it('rejects more than 400 lines once, after the per-line issues', () => {
    const lines = Array.from({ length: 401 }, (_, i) =>
      line(i * 1000, i * 1000 + 500),
    );
    expect(validateSubtitleLines(lines)).toEqual([
      { line: 401, code: 'TOO_MANY_LINES' },
    ]);
    expect(validateSubtitleLines(lines.slice(0, 400))).toEqual([]);
  });

  it('rejects an empty list', () => {
    expect(validateSubtitleLines([])).toEqual([
      { line: null, code: 'NO_LINES' },
    ]);
  });
});
