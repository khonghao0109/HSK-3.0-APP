import { liveWords, snapshotWordTags } from './video-snapshot';
import { applyVideoWordTags } from './video-word-tags';

const words = [
  { hanzi: '鸊鷉', wordId: 1, levelId: 6, occurrences: 2 },
  { hanzi: '鹈鹕', wordId: 2, levelId: null, occurrences: 1 },
  { hanzi: '甪', wordId: null, levelId: null, occurrences: 1 },
];
const lookup = {
  // 1 and 2 are the segmented Words; 3 and 4 are picked ones.
  publicWords: new Map<number, number | null>([
    [1, 6],
    [2, null],
    [3, 6],
    [4, null],
  ]),
  publishedLevels: new Set([6, 7]),
};

describe('applyVideoWordTags', () => {
  it('links a public Word with its level, or adds a level to a segmented Word', () => {
    const result = applyVideoWordTags(
      words,
      [
        { hanzi: '甪', wordId: 3 },
        { hanzi: '鹈鹕', levelId: 7 },
        { hanzi: '鸊鷉', wordId: 4, levelId: 7 },
      ],
      lookup,
    );
    expect(result.issues).toEqual([]);
    expect(result.words).toEqual([
      { hanzi: '鸊鷉', wordId: 4, levelId: 7, occurrences: 2, tagged: true },
      { hanzi: '鹈鹕', wordId: 2, levelId: 7, occurrences: 1, tagged: true },
      { hanzi: '甪', wordId: 3, levelId: 6, occurrences: 1, tagged: true },
    ]);
    expect(liveWords(result.words)).toEqual([
      { hanzi: '鸊鷉', wordId: 4, levelId: 7, occurrences: 2 },
      { hanzi: '鹈鹕', wordId: 2, levelId: 7, occurrences: 1 },
      { hanzi: '甪', wordId: 3, levelId: 6, occurrences: 1 },
    ]);
    expect(snapshotWordTags(result.words)).toEqual([
      { hanzi: '鸊鷉', wordId: 4, levelId: 7 },
      { hanzi: '鹈鹕', wordId: 2, levelId: 7 },
      { hanzi: '甪', wordId: 3, levelId: 6 },
    ]);
  });

  it('leaves words untouched without tags', () => {
    const result = applyVideoWordTags(words, [], lookup);
    expect(result).toEqual({ words, issues: [] });
    expect(snapshotWordTags(result.words)).toEqual([]);
  });

  it('reports every invalid tag by its index', () => {
    const result = applyVideoWordTags(
      words,
      [
        { hanzi: '犰狳', wordId: 3 },
        { hanzi: '甪', wordId: 9 },
        { hanzi: '鹈鹕', levelId: 8 },
        { hanzi: '甪', levelId: 6 },
        { hanzi: '鸊鷉', levelId: 6 },
        { hanzi: '鸊鷉', wordId: 3 },
      ],
      lookup,
    );
    expect(result.issues).toEqual([
      { index: 0, hanzi: '犰狳', code: 'HANZI_NOT_SEGMENTED' },
      { index: 1, hanzi: '甪', code: 'WORD_NOT_PUBLIC' },
      { index: 2, hanzi: '鹈鹕', code: 'LEVEL_NOT_PUBLISHED' },
      { index: 3, hanzi: '甪', code: 'HANZI_DUPLICATE' },
      { index: 5, hanzi: '鸊鷉', code: 'HANZI_DUPLICATE' },
    ]);
  });

  it('rejects a level-only tag when the segmented Word is not public', () => {
    const notPublic = [
      { hanzi: '鲦鱼', wordId: 7, levelId: null, occurrences: 1 },
    ];
    expect(
      applyVideoWordTags(notPublic, [{ hanzi: '鲦鱼', levelId: 6 }], lookup)
        .issues,
    ).toEqual([{ index: 0, hanzi: '鲦鱼', code: 'WORD_NOT_PUBLIC' }]);
  });

  it('needs a Word for a level-only tag and a level for a Word without one', () => {
    expect(
      applyVideoWordTags(words, [{ hanzi: '甪', levelId: 6 }], lookup).issues,
    ).toEqual([{ index: 0, hanzi: '甪', code: 'WORD_REQUIRED' }]);
    expect(
      applyVideoWordTags(words, [{ hanzi: '甪', wordId: 4 }], lookup).issues,
    ).toEqual([{ index: 0, hanzi: '甪', code: 'LEVEL_REQUIRED' }]);
    expect(
      applyVideoWordTags(
        words,
        [{ hanzi: '甪', wordId: 4, levelId: 7 }],
        lookup,
      ).words[2],
    ).toEqual({
      hanzi: '甪',
      wordId: 4,
      levelId: 7,
      occurrences: 1,
      tagged: true,
    });
  });
});
