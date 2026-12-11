import { SubtitleLine, validateSubtitleLines } from './subtitle-lines';

export type VideoSnapshotWord = {
  hanzi: string;
  wordId: number | null;
  levelId: number | null;
  occurrences: number;
  /** Set by a manual tag (Q467); absent for words as segmented. */
  tagged?: true;
};

export type VideoSnapshot = {
  youtubeVideoId: string;
  title: string;
  channel: string | null;
  description: string | null;
  levelId: number;
  orderIndex: number;
  lines: SubtitleLine[];
  words: VideoSnapshotWord[];
};

/** Mockup "Gửi duyệt": at least one line with hanzi and a Vietnamese meaning. */
export function hasSubmittableLine(lines: readonly SubtitleLine[]): boolean {
  return lines.some(
    (line) => line.hanzi.trim() !== '' && (line.meaningVi ?? '').trim() !== '',
  );
}

/**
 * Re-checks a revision snapshot before publish: shape, subtitle rules and the
 * submit condition. Snapshots are written by this module only, so a failure
 * means an older or tampered revision; returns null instead of throwing.
 */
export function parseVideoSnapshot(value: unknown): VideoSnapshot | null {
  if (!isRecord(value)) return null;
  const { youtubeVideoId, title, channel, description, levelId, orderIndex } =
    value;
  const lines = Array.isArray(value.lines) ? value.lines : null;
  const words = Array.isArray(value.words) ? value.words : null;
  if (
    typeof youtubeVideoId !== 'string' ||
    !/^[A-Za-z0-9_-]{11}$/u.test(youtubeVideoId) ||
    typeof title !== 'string' ||
    !isNullableString(channel) ||
    !isNullableString(description) ||
    !Number.isSafeInteger(levelId) ||
    !Number.isSafeInteger(orderIndex) ||
    !lines?.every(isLine) ||
    !words?.every(isWord)
  ) {
    return null;
  }
  if (validateSubtitleLines(lines).length > 0 || !hasSubmittableLine(lines))
    return null;
  return {
    youtubeVideoId,
    title,
    channel,
    description,
    levelId: levelId as number,
    orderIndex: orderIndex as number,
    lines,
    words,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isLine(value: unknown): value is SubtitleLine {
  return (
    isRecord(value) &&
    typeof value.startMs === 'number' &&
    typeof value.endMs === 'number' &&
    typeof value.hanzi === 'string' &&
    isNullableString(value.pinyin) &&
    isNullableString(value.meaningVi)
  );
}

function isWord(value: unknown): value is VideoSnapshotWord {
  return (
    isRecord(value) &&
    typeof value.hanzi === 'string' &&
    (value.wordId === null || Number.isSafeInteger(value.wordId)) &&
    (value.levelId === null || Number.isSafeInteger(value.levelId)) &&
    Number.isSafeInteger(value.occurrences) &&
    (value.tagged === undefined || value.tagged === true)
  );
}

/** Words as `VideoWord` rows hold them: without the `tagged` mark. */
export function liveWords(
  words: readonly VideoSnapshotWord[],
): VideoSnapshotWord[] {
  return words.map(({ hanzi, wordId, levelId, occurrences }) => ({
    hanzi,
    wordId,
    levelId,
    occurrences,
  }));
}

/** Manual tags of a snapshot, in word order, to send back with the next revision. */
export function snapshotWordTags(
  words: readonly VideoSnapshotWord[],
): Array<{ hanzi: string; wordId: number; levelId: number }> {
  return words.flatMap(({ hanzi, wordId, levelId, tagged }) =>
    tagged && wordId !== null && levelId !== null
      ? [{ hanzi, wordId, levelId }]
      : [],
  );
}
