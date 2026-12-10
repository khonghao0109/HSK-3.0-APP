import { parseSrt, VIDEO_SRT_MAX_BYTES } from './srt-parser';

const cue = (n: number, start: string, end: string, ...text: string[]) =>
  [String(n), `${start} --> ${end}`, ...text].join('\n');

describe('parseSrt', () => {
  it('parses cues into millisecond lines with empty pinyin and meaning', () => {
    const srt = [
      cue(1, '00:00:04,000', '00:00:08,000', '您好，我想预订一个房间。'),
      cue(2, '01:02:03,045', '01:02:04,500', '好的，请问您要住几天？'),
    ].join('\n\n');
    expect(parseSrt(srt)).toEqual({
      lines: [
        {
          startMs: 4000,
          endMs: 8000,
          hanzi: '您好，我想预订一个房间。',
          pinyin: null,
          meaningVi: null,
        },
        {
          startMs: 3_723_045,
          endMs: 3_724_500,
          hanzi: '好的，请问您要住几天？',
          pinyin: null,
          meaningVi: null,
        },
      ],
      issues: [],
    });
  });

  it('handles a BOM, CRLF and CR line endings, whitespace-only separators and a missing index', () => {
    const srt =
      '\uFEFF1\r\n00:00:01,000 --> 00:00:02,000\r\n你好\r\n \t\r\n' +
      '00:00:03,000 --> 00:00:04,000\r谢谢\r\r\r';
    expect(parseSrt(srt).lines.map((l) => [l.startMs, l.hanzi])).toEqual([
      [1000, '你好'],
      [3000, '谢谢'],
    ]);
    expect(parseSrt(srt).issues).toEqual([]);
  });

  it('joins a multi-line cue without a space between Han text and with one space between other text', () => {
    const srt = [
      cue(1, '00:00:01,000', '00:00:02,000', '我想', '预订房间。'),
      cue(2, '00:00:03,000', '00:00:04,000', 'Hello', 'world'),
      cue(3, '00:00:05,000', '00:00:06,000', '  我叫 ', 'Anna。 '),
    ].join('\n\n');
    expect(parseSrt(srt).lines.map((l) => l.hanzi)).toEqual([
      '我想预订房间。',
      'Hello world',
      '我叫Anna。',
    ]);
  });

  it('starts a new cue at a timing line even without a blank separator', () => {
    const srt =
      '1\n00:00:01,000 --> 00:00:02,000\n你好\n' +
      '2\n00:00:03,000 --> 00:00:04,000\n谢谢\n' +
      '00:00:05,000 --> 00:00:06,000\n再见';
    expect(parseSrt(srt)).toEqual({
      lines: [
        {
          startMs: 1000,
          endMs: 2000,
          hanzi: '你好',
          pinyin: null,
          meaningVi: null,
        },
        {
          startMs: 3000,
          endMs: 4000,
          hanzi: '谢谢',
          pinyin: null,
          meaningVi: null,
        },
        {
          startMs: 5000,
          endMs: 6000,
          hanzi: '再见',
          pinyin: null,
          meaningVi: null,
        },
      ],
      issues: [],
    });
  });

  it('reports a malformed timing line with its physical line number', () => {
    const srt = [
      cue(1, '00:00:01,000', '00:00:02,000', '你好'),
      '2\n00:00:03.000 --> 00:00:04,000\n谢谢',
      '3\n00:00:05,000 --> 00:00:06,000\n再见',
    ].join('\n\n');
    expect(parseSrt(srt).issues).toEqual([
      { line: 6, code: 'SRT_TIMING_INVALID' },
    ]);
  });

  it('rejects minutes or seconds of 60 and more', () => {
    expect(
      parseSrt(cue(1, '00:60:00,000', '00:61:00,000', '你好')).issues,
    ).toEqual([{ line: 2, code: 'SRT_TIMING_INVALID' }]);
  });

  it('maps line rule issues to the physical timing line of the cue', () => {
    const srt = [
      cue(1, '00:00:01,000', '00:00:05,000', '你好'),
      cue(2, '00:00:04,000', '00:00:06,000', '谢谢'),
      cue(3, '00:00:08,000', '00:00:07,000', '再见'),
      '4\n00:00:09,000 --> 00:00:10,000',
    ].join('\n\n');
    expect(parseSrt(srt).issues).toEqual([
      { line: 6, code: 'LINE_OVERLAP' },
      { line: 10, code: 'LINE_END_NOT_AFTER_START' },
      { line: 14, code: 'LINE_TEXT_EMPTY' },
    ]);
  });

  it(`rejects input over ${VIDEO_SRT_MAX_BYTES} UTF-8 bytes before parsing`, () => {
    const body = cue(1, '00:00:01,000', '00:00:02,000', '你好');
    // 30 000 Han characters are 90 000 bytes: the limit counts bytes, not characters.
    const atLimit = '好'.repeat(30_000);
    expect(Buffer.byteLength(atLimit, 'utf8')).toBe(VIDEO_SRT_MAX_BYTES);
    expect(parseSrt(atLimit).issues).not.toContainEqual({
      line: null,
      code: 'SRT_TOO_LARGE',
    });
    expect(parseSrt(`${body}\n\n${'好'.repeat(30_000)}`)).toEqual({
      lines: [],
      issues: [{ line: null, code: 'SRT_TOO_LARGE' }],
    });
  });

  it('rejects more than 400 cues at the 401st cue', () => {
    const cues = Array.from({ length: 401 }, (_, i) =>
      cue(i + 1, ms(i * 1000), ms(i * 1000 + 500), '好'),
    );
    expect(parseSrt(cues.join('\n\n')).issues).toEqual([
      { line: 400 * 4 + 2, code: 'TOO_MANY_LINES' },
    ]);
    expect(parseSrt(cues.slice(0, 400).join('\n\n')).issues).toEqual([]);
  });

  it('rejects an input without any cue', () => {
    expect(parseSrt(' \n\n ').issues).toEqual([
      { line: null, code: 'NO_LINES' },
    ]);
  });
});

function ms(total: number): string {
  const pad = (value: number, width: number) =>
    String(value).padStart(width, '0');
  return `${pad(Math.floor(total / 3_600_000), 2)}:${pad(Math.floor(total / 60_000) % 60, 2)}:${pad(Math.floor(total / 1000) % 60, 2)},${pad(total % 1000, 3)}`;
}
