import { VideoSnapshotWord } from './video-snapshot';

export type VideoWordTag = { hanzi: string; wordId?: number; levelId?: number };

export type VideoWordTagIssueCode =
  | 'HANZI_DUPLICATE'
  | 'HANZI_NOT_SEGMENTED'
  | 'WORD_NOT_PUBLIC'
  | 'LEVEL_NOT_PUBLISHED'
  | 'LEVEL_REQUIRED'
  | 'WORD_REQUIRED';

/** `index` is the 0-based position in `wordTags`. */
export type VideoWordTagIssue = {
  index: number;
  hanzi: string;
  code: VideoWordTagIssueCode;
};

export type VideoWordTagLookup = {
  /** Public Word id → its lowest published level id (null without one). */
  publicWords: ReadonlyMap<number, number | null>;
  publishedLevels: ReadonlySet<number>;
};

/**
 * Applies manual tags over the segmented words (Q467): a tag picks a public
 * Word (level from the Word unless given) or only a level for a word that
 * segmentation linked to a public Word, since `VideoWord` rejects a level
 * without a word. Tagged words are marked so the editor can send them back.
 * `publicWords` must cover the tags' Words and the segmented Words of
 * level-only tags.
 */
export function applyVideoWordTags(
  words: readonly VideoSnapshotWord[],
  tags: readonly VideoWordTag[],
  lookup: VideoWordTagLookup,
): { words: VideoSnapshotWord[]; issues: VideoWordTagIssue[] } {
  const byHanzi = new Map(words.map((word) => [word.hanzi, word]));
  const resolved = new Map<string, { wordId: number; levelId: number }>();
  const issues: VideoWordTagIssue[] = [];
  const seen = new Set<string>();
  for (const [index, tag] of tags.entries()) {
    const issue = (code: VideoWordTagIssueCode) =>
      issues.push({ index, hanzi: tag.hanzi, code });
    const word = byHanzi.get(tag.hanzi);
    if (seen.has(tag.hanzi)) {
      issue('HANZI_DUPLICATE');
      continue;
    }
    seen.add(tag.hanzi);
    if (!word) {
      issue('HANZI_NOT_SEGMENTED');
      continue;
    }
    const wordId = tag.wordId ?? word.wordId;
    if (tag.wordId !== undefined && !lookup.publicWords.has(tag.wordId)) {
      issue('WORD_NOT_PUBLIC');
      continue;
    }
    if (tag.levelId !== undefined && !lookup.publishedLevels.has(tag.levelId)) {
      issue('LEVEL_NOT_PUBLISHED');
      continue;
    }
    if (wordId === null) {
      issue('WORD_REQUIRED');
      continue;
    }
    // Level only: segmentation links any published Word, the tag needs a public one.
    if (!lookup.publicWords.has(wordId)) {
      issue('WORD_NOT_PUBLIC');
      continue;
    }
    const levelId =
      tag.levelId ??
      (tag.wordId !== undefined ? lookup.publicWords.get(tag.wordId) : null);
    if (levelId == null) {
      issue('LEVEL_REQUIRED');
      continue;
    }
    resolved.set(tag.hanzi, { wordId, levelId });
  }
  return {
    words: words.map((word) => {
      const tag = resolved.get(word.hanzi);
      return tag ? { ...word, ...tag, tagged: true } : word;
    }),
    issues,
  };
}
