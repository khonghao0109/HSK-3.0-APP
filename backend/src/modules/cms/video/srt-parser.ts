import {
  SubtitleIssue,
  SubtitleLine,
  validateSubtitleLines,
} from './subtitle-lines';

/** Q425: 90 KB of UTF-8, counted in bytes. */
export const VIDEO_SRT_MAX_BYTES = 90_000;

const TIMING =
  /^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})[ \t]+-->[ \t]+(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/u;
const INDEX = /^\d+$/u;
// Han characters and CJK punctuation/full-width forms join without a space.
const CJK_END = /[\p{Script=Han}\u3000-\u303F\uFF00-\uFFEF]$/u;
const CJK_START = /^[\p{Script=Han}\u3000-\u303F\uFF00-\uFFEF]/u;

/**
 * Parses SRT text into subtitle lines (pinyin and meaning empty). Issues carry
 * the physical 1-based line of the cue's timing row, and are sorted by line.
 */
export function parseSrt(text: string): {
  lines: SubtitleLine[];
  issues: SubtitleIssue[];
} {
  if (Buffer.byteLength(text, 'utf8') > VIDEO_SRT_MAX_BYTES) {
    return { lines: [], issues: [{ line: null, code: 'SRT_TOO_LARGE' }] };
  }
  const rows = text.replace(/^\uFEFF/u, '').split(/\r\n|\r|\n/u);
  const cues: Array<SubtitleLine & { row: number }> = [];
  const issues: SubtitleIssue[] = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].trim() === '') {
      i += 1;
      continue;
    }
    const timingRow = INDEX.test(rows[i].trim()) ? i + 1 : i;
    const timing = TIMING.exec((rows[timingRow] ?? '').trim());
    const textRows: string[] = [];
    let next = timingRow + 1;
    while (next < rows.length && !startsCue(rows, next)) {
      textRows.push(rows[next].trim());
      next += 1;
    }
    i = next;
    if (!timing) {
      issues.push({ line: timingRow + 1, code: 'SRT_TIMING_INVALID' });
      continue;
    }
    cues.push({
      row: timingRow + 1,
      startMs: toMs(timing.slice(1, 5)),
      endMs: toMs(timing.slice(5, 9)),
      hanzi: joinCueText(textRows),
      pinyin: null,
      meaningVi: null,
    });
  }
  const lines = cues.map(
    ({ startMs, endMs, hanzi, pinyin, meaningVi }): SubtitleLine => ({
      startMs,
      endMs,
      hanzi,
      pinyin,
      meaningVi,
    }),
  );
  if (cues.length > 0 || issues.length === 0) {
    for (const issue of validateSubtitleLines(lines)) {
      issues.push({
        code: issue.code,
        line: issue.line === null ? null : cues[issue.line - 1].row,
      });
    }
  }
  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { lines, issues };
}

/** A blank row, or a timing row (alone or after its index), ends the cue text. */
function startsCue(rows: string[], index: number): boolean {
  const row = rows[index].trim();
  if (row === '' || TIMING.test(row)) return true;
  return INDEX.test(row) && TIMING.test((rows[index + 1] ?? '').trim());
}

function toMs([h, m, s, ms]: string[]): number {
  return ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms);
}

function joinCueText(rows: string[]): string {
  return rows.reduce((joined, row) => {
    if (joined === '') return row;
    const glue = CJK_END.test(joined) || CJK_START.test(row) ? '' : ' ';
    return joined + glue + row;
  }, '');
}
