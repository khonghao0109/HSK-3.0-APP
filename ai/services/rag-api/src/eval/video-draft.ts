import {
  type ChatProvider,
  ProviderError,
  type VideoSubtitleDraft,
  type VideoSubtitleDraftLine,
} from '../provider/chat-provider';

/** The 11-character id of the link forms an operator pastes. */
const VIDEO_ID =
  /^https:\/\/(?:youtu\.be\/|(?:www\.)?youtube\.com\/watch\?(?:[^#]*&)?v=)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/u;

const hanziCount = ({ hanzi }: VideoSubtitleDraftLine) =>
  hanzi.match(/\p{Script=Han}/gu)?.length ?? 0;

/** The figures a draft is accepted by (M3.8e §4). */
export function draftFigures({ lines, ...draft }: VideoSubtitleDraft) {
  const counts = lines.map(hanziCount).sort((a, b) => a - b);
  const half = counts.length / 2;
  const median =
    counts.length === 0
      ? 0
      : (counts[Math.ceil(half) - 1] + counts[Math.floor(half)]) / 2;
  const oneWord = counts.filter((count) => count <= 2).length;
  const coveredMs = lines.reduce(
    (sum, { startMs, endMs }) => sum + endMs - startMs,
    0,
  );
  return {
    durationSeconds: draft.durationSeconds,
    lines: lines.length,
    droppedLines: draft.droppedLines,
    medianHanziPerLine: median,
    shareOneWordLines: Number((oneWord / (lines.length || 1)).toFixed(3)),
    coverageSeconds: coveredMs / 1000,
    lastEndSeconds: Math.max(0, ...lines.map(({ endMs }) => endMs)) / 1000,
    attempts: draft.attempts,
    inputTokens: draft.inputTokens,
    outputTokens: draft.outputTokens,
  };
}

/** The first 8 lines, the middle 4 and the last 4, each once. */
export function sampleLines<T>(lines: readonly T[]): T[] {
  const middle = Math.floor(lines.length / 2) - 2;
  return lines.filter(
    (_line, index) =>
      index < 8 ||
      (index >= middle && index < middle + 4) ||
      index >= lines.length - 4,
  );
}

/**
 * `npm run eval:video-draft -- <url>…`: one JSON line per video, then its
 * sample lines. Real requests on the quota of the key when the provider is
 * Gemini. Exit code 1 when a video failed, 2 for a bad command line.
 */
export async function runVideoDraftEval(
  urls: readonly string[],
  provider: ChatProvider,
  write: (line: string) => void,
): Promise<number> {
  const ids = urls.map((url) => VIDEO_ID.exec(url)?.[1]);
  if (ids.length === 0 || ids.includes(undefined)) {
    write('usage: eval-video-draft <YouTube URL> [<YouTube URL>…]');
    return 2;
  }
  let exitCode = 0;
  for (const [index, url] of urls.entries()) {
    const started = Date.now();
    try {
      const draft = await provider.draftVideoSubtitles(
        `https://www.youtube.com/watch?v=${ids[index]}`,
        new AbortController().signal,
      );
      const elapsedMs = Date.now() - started;
      write(JSON.stringify({ url, ...draftFigures(draft), elapsedMs }));
      for (const line of sampleLines(draft.lines))
        write(
          `${line.startMs / 1000}-${line.endMs / 1000} ${line.hanzi} | ${line.pinyin ?? ''} | ${line.meaningVi ?? ''}`,
        );
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      exitCode = 1;
      write(
        JSON.stringify({
          url,
          error: error.code,
          upstream: error.upstream,
          attempts: error.attempts,
          elapsedMs: Date.now() - started,
        }),
      );
    }
  }
  return exitCode;
}
