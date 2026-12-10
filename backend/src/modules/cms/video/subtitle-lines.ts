export type SubtitleLine = {
  startMs: number;
  endMs: number;
  hanzi: string;
  pinyin: string | null;
  meaningVi: string | null;
};

export const VIDEO_SUBTITLE_MAX_LINES = 400;
export const VIDEO_SUBTITLE_HANZI_MAX_LENGTH = 500;
export const VIDEO_SUBTITLE_TEXT_MAX_LENGTH = 1000;
/** 99:59:59,999, the largest SRT time. */
export const VIDEO_SUBTITLE_MAX_MS = 359_999_999;

/** `line` is 1-based; null when the issue belongs to no single line. */
export type SubtitleIssue = { line: number | null; code: string };

/**
 * Rules shared by SRT and manual lines: times in range, end after start,
 * ordered without overlap (touching is fine), non-empty hanzi, ≤ 400 lines.
 */
export function validateSubtitleLines(
  lines: readonly SubtitleLine[],
): SubtitleIssue[] {
  if (lines.length === 0) return [{ line: null, code: 'NO_LINES' }];
  const issues: SubtitleIssue[] = [];
  let previous: SubtitleLine | null = null;
  for (const [index, current] of lines
    .slice(0, VIDEO_SUBTITLE_MAX_LINES)
    .entries()) {
    const line = index + 1;
    const timing = timingIssue(current, previous);
    if (timing) issues.push({ line, code: timing });
    const text = current.hanzi.trim();
    if (text === '') issues.push({ line, code: 'LINE_TEXT_EMPTY' });
    else if ([...text].length > VIDEO_SUBTITLE_HANZI_MAX_LENGTH)
      issues.push({ line, code: 'LINE_TEXT_TOO_LONG' });
    previous = current;
  }
  if (lines.length > VIDEO_SUBTITLE_MAX_LINES)
    issues.push({ line: VIDEO_SUBTITLE_MAX_LINES + 1, code: 'TOO_MANY_LINES' });
  return issues;
}

function timingIssue(
  current: SubtitleLine,
  previous: SubtitleLine | null,
): string | null {
  if (!inRange(current.startMs) || !inRange(current.endMs))
    return 'LINE_TIME_OUT_OF_RANGE';
  if (current.endMs <= current.startMs) return 'LINE_END_NOT_AFTER_START';
  if (previous && current.startMs < previous.startMs)
    return 'LINE_OUT_OF_ORDER';
  if (previous && current.startMs < previous.endMs) return 'LINE_OVERLAP';
  return null;
}

function inRange(ms: number): boolean {
  return Number.isSafeInteger(ms) && ms >= 0 && ms <= VIDEO_SUBTITLE_MAX_MS;
}
