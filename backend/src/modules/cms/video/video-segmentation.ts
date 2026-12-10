import {
  LevelLexicon,
  segmentForLevel,
} from '../../content-levels/level-vocabulary';

export type VideoWordEntry = {
  wordId: number;
  hanzi: string;
  pinyin: string;
  meaningVi: string | null;
  levelId: number | null;
  levelCode: string | null;
  levelOrder: number | null;
};

/**
 * Dictionary port: `lexicon` holds words that have an HSK level; `existing`
 * says which candidate strings are dictionary words (any level) and
 * `entries` returns the rows of chosen words. Both are batched lookups.
 */
export type VideoDictionary = {
  lexicon: LevelLexicon;
  existing(candidates: readonly string[]): Promise<ReadonlySet<string>>;
  entries(hanzi: readonly string[]): Promise<Map<string, VideoWordEntry[]>>;
};

export type SegmentedVideoWord = {
  hanzi: string;
  wordId: number | null;
  levelId: number | null;
  levelCode: string | null;
  pinyin: string | null;
  meaningVi: string | null;
  occurrences: number;
  /** `linked` = has an HSK level ("Đã gắn"); otherwise "Chờ gắn". */
  status: 'linked' | 'pending';
};

const HAN_RUN = /[\p{Script=Han}〇]+/gu;

/**
 * Segments subtitle lines with `segmentForLevel` (target HSK 7–9, so every
 * levelled word is allowed). Level-less dictionary words only enter as
 * `extraAllowed` for the run that contains them: the function spreads that
 * set on every call, so the whole dictionary must never be passed. Pieces
 * that are not words (adjacent single characters without a level, e.g. a
 * proper name) stay pending without a link; 儿 after a known word is dropped.
 */
export async function segmentVideoLines(
  lines: readonly { hanzi: string }[],
  dictionary: VideoDictionary,
): Promise<SegmentedVideoWord[]> {
  const { lexicon } = dictionary;
  const runs = lines.flatMap((line) =>
    [...line.hanzi.matchAll(HAN_RUN)].map((match) => match[0]),
  );
  if (runs.length === 0) return [];

  // Level-less candidates per run: 2..maxLength characters, not HSK words.
  const runCandidates = runs.map((run) =>
    substrings(run, lexicon.maxLength).filter(
      (piece) => !lexicon.levelOf.has(piece),
    ),
  );
  const candidates = new Set(runCandidates.flat());
  const existing =
    candidates.size > 0
      ? await dictionary.existing([...candidates])
      : new Set<string>();

  const found = new Map<string, { known: boolean; occurrences: number }>();
  for (const [runIndex, run] of runs.entries()) {
    const extra = new Set(
      runCandidates[runIndex].filter((piece) => existing.has(piece)),
    );
    const pieces = segmentForLevel(run, 'HSK7-9', lexicon, extra);
    for (const [index, piece] of pieces.entries()) {
      if (piece.text === '儿' && index > 0 && pieces[index - 1].allowed)
        continue;
      const seen = found.get(piece.text);
      if (seen) seen.occurrences += 1;
      else found.set(piece.text, { known: piece.allowed, occurrences: 1 });
    }
  }

  const known = [...found].filter(([, word]) => word.known).map(([h]) => h);
  const details =
    known.length > 0
      ? await dictionary.entries(known)
      : new Map<string, VideoWordEntry[]>();
  return [...found].map(([hanzi, word]) => {
    const entry = word.known ? pickEntry(details.get(hanzi) ?? []) : null;
    return {
      hanzi,
      wordId: entry?.wordId ?? null,
      levelId: entry?.levelId ?? null,
      levelCode: entry?.levelCode ?? null,
      pinyin: entry?.pinyin ?? null,
      meaningVi: entry?.meaningVi ?? null,
      occurrences: word.occurrences,
      status: entry?.levelId != null ? 'linked' : 'pending',
    };
  });
}

/** Distinct substrings of 2..maxLength characters. */
function substrings(run: string, maxLength: number): string[] {
  const chars = [...run];
  const out = new Set<string>();
  for (let start = 0; start < chars.length; start += 1)
    for (
      let end = start + 2;
      end <= Math.min(chars.length, start + maxLength);
      end += 1
    )
      out.add(chars.slice(start, end).join(''));
  return [...out];
}

/** Lowest HSK level first (no level last), then lowest word id. */
function pickEntry(entries: VideoWordEntry[]): VideoWordEntry | null {
  return (
    [...entries].sort(
      (a, b) =>
        (a.levelOrder ?? Number.MAX_SAFE_INTEGER) -
          (b.levelOrder ?? Number.MAX_SAFE_INTEGER) || a.wordId - b.wordId,
    )[0] ?? null
  );
}
