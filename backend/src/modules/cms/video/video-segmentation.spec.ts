import * as levelVocabulary from '../../content-levels/level-vocabulary';
import { buildLevelLexicon } from '../../content-levels/level-vocabulary';

import {
  segmentVideoLines,
  VideoDictionary,
  VideoWordEntry,
} from './video-segmentation';

type Fixture = Omit<VideoWordEntry, 'wordId'> & { wordId?: number };

/**
 * In-memory dictionary: `hsk` words carry a level (they also form the
 * lexicon), `plain` words exist in the dictionary without any level.
 */
function dictionary(rows: Fixture[], extraExisting: Iterable<string> = []) {
  const entries = rows.map((row, index) => ({
    ...row,
    wordId: row.wordId ?? index + 1,
  }));
  const lists: Partial<Record<levelVocabulary.HskLevel, string[]>> = {};
  for (const entry of entries) {
    const level = entry.levelCode
      ? levelVocabulary.parseHskLevel(entry.levelCode)
      : null;
    if (level) (lists[level] ??= []).push(entry.hanzi);
  }
  const all = new Set([...entries.map((e) => e.hanzi), ...extraExisting]);
  const calls = { existing: [] as string[][], entries: [] as string[][] };
  const port: VideoDictionary = {
    lexicon: buildLevelLexicon(lists),
    existing: (candidates) => {
      calls.existing.push([...candidates]);
      return Promise.resolve(new Set(candidates.filter((c) => all.has(c))));
    },
    entries: (hanzi) => {
      calls.entries.push([...hanzi]);
      const map = new Map<string, VideoWordEntry[]>();
      for (const entry of entries)
        if (hanzi.includes(entry.hanzi))
          map.set(entry.hanzi, [...(map.get(entry.hanzi) ?? []), entry]);
      return Promise.resolve(map);
    },
  };
  return { port, calls };
}

const hsk = (
  hanzi: string,
  levelCode: string,
  levelOrder: number,
  extra: Partial<Fixture> = {},
): Fixture => ({
  hanzi,
  pinyin: `py-${hanzi}`,
  meaningVi: `vi-${hanzi}`,
  levelId: levelOrder * 100,
  levelCode,
  levelOrder,
  ...extra,
});
const plain = (hanzi: string, extra: Partial<Fixture> = {}): Fixture => ({
  hanzi,
  pinyin: `py-${hanzi}`,
  meaningVi: `vi-${hanzi}`,
  levelId: null,
  levelCode: null,
  levelOrder: null,
  ...extra,
});

const lines = (...hanzi: string[]) => hanzi.map((h) => ({ hanzi: h }));

describe('segmentVideoLines', () => {
  it('links HSK words in order of first appearance and counts occurrences across lines', async () => {
    const { port } = dictionary([
      hsk('我', 'HSK1', 1),
      hsk('想', 'HSK1', 1),
      hsk('预订', 'HSK3', 3),
      hsk('房间', 'HSK2', 2),
      hsk('一个', 'HSK1', 1),
    ]);
    const words = await segmentVideoLines(
      lines('我想预订一个房间。', 'Hi，我想！'),
      port,
    );
    expect(
      words.map((w) => [w.hanzi, w.levelCode, w.occurrences, w.status]),
    ).toEqual([
      ['我', 'HSK1', 2, 'linked'],
      ['想', 'HSK1', 2, 'linked'],
      ['预订', 'HSK3', 1, 'linked'],
      ['一个', 'HSK1', 1, 'linked'],
      ['房间', 'HSK2', 1, 'linked'],
    ]);
    expect(words[2]).toEqual({
      hanzi: '预订',
      wordId: 3,
      levelId: 300,
      levelCode: 'HSK3',
      pinyin: 'py-预订',
      meaningVi: 'vi-预订',
      occurrences: 1,
      status: 'linked',
    });
  });

  it('links a dictionary word without a level but leaves it pending (Chờ gắn), with its pinyin and meaning', async () => {
    // 房间 makes lexicon.maxLength 2, so two-character substrings are looked up.
    const { port } = dictionary([
      hsk('退', 'HSK3', 3),
      hsk('房', 'HSK2', 2),
      hsk('房间', 'HSK2', 2),
      plain('退房'),
    ]);
    expect(await segmentVideoLines(lines('退房'), port)).toEqual([
      {
        hanzi: '退房',
        wordId: 4,
        levelId: null,
        levelCode: null,
        pinyin: 'py-退房',
        meaningVi: 'vi-退房',
        occurrences: 1,
        status: 'pending',
      },
    ]);
  });

  it('keeps adjacent single characters without a level (a proper name) as one pending word without wordId', async () => {
    // 李 and 华 exist as dictionary words, but without a level and the pair is not a word.
    const { port } = dictionary([
      hsk('是', 'HSK1', 1),
      plain('李'),
      plain('华'),
    ]);
    expect(await segmentVideoLines(lines('李华是'), port)).toEqual([
      {
        hanzi: '李华',
        wordId: null,
        levelId: null,
        levelCode: null,
        pinyin: null,
        meaningVi: null,
        occurrences: 1,
        status: 'pending',
      },
      expect.objectContaining({ hanzi: '是', status: 'linked' }),
    ]);
  });

  it('drops an erhua 儿 that follows a known word', async () => {
    const { port } = dictionary([hsk('玩', 'HSK2', 2), hsk('儿', 'HSK1', 1)]);
    const words = await segmentVideoLines(lines('玩儿'), port);
    expect(words.map((w) => w.hanzi)).toEqual(['玩']);
  });

  it('picks the lowest level, then the lowest id, among readings of the same hanzi', async () => {
    const { port } = dictionary([
      hsk('干', 'HSK4', 4, { wordId: 7, pinyin: 'gàn' }),
      hsk('干', 'HSK3', 3, { wordId: 9, pinyin: 'gān' }),
      hsk('干', 'HSK3', 3, { wordId: 8, pinyin: 'gān2' }),
    ]);
    const [word] = await segmentVideoLines(lines('干'), port);
    expect([word.wordId, word.pinyin, word.levelCode]).toEqual([
      8,
      'gān2',
      'HSK3',
    ]);
  });

  it('ignores lines without Han characters', async () => {
    const { port, calls } = dictionary([hsk('我', 'HSK1', 1)]);
    expect(await segmentVideoLines(lines('OK 123!', '……'), port)).toEqual([]);
    expect(calls.existing).toEqual([]);
    expect(calls.entries).toEqual([]);
  });

  it('asks the dictionary once for deduplicated multi-character substrings no longer than lexicon.maxLength', async () => {
    const { port, calls } = dictionary([
      hsk('房间', 'HSK2', 2),
      hsk('我', 'HSK1', 1),
    ]);
    await segmentVideoLines(lines('我我我我', '我我我我'), port);
    expect(calls.existing).toHaveLength(1);
    // maxLength is 2 (房间): only 我我, once, and never single characters or HSK words.
    expect(calls.existing[0]).toEqual(['我我']);
    expect(calls.entries).toHaveLength(1);
  });

  it('never hands more than the substrings of one run to segmentForLevel, even when the dictionary returns 200 000 level-less words', async () => {
    const huge = Array.from({ length: 200_000 }, (_, i) =>
      String.fromCodePoint(
        0x4e00 + (i % 20_000),
        0x4e00 + Math.floor(i / 20_000),
      ),
    );
    const { port } = dictionary([
      hsk('我', 'HSK1', 1),
      hsk('想', 'HSK1', 1),
      hsk('房间', 'HSK2', 2),
    ]);
    // A careless adapter that answers with the whole table.
    port.existing = () => Promise.resolve(new Set(huge));
    const spy = jest.spyOn(levelVocabulary, 'segmentForLevel');
    try {
      const words = await segmentVideoLines(lines('我想'), port);
      expect(words.map((w) => w.hanzi)).toEqual(['我', '想']);
      for (const call of spy.mock.calls) {
        const run = call[0];
        const extra = call[3] ?? new Set<string>();
        for (const word of extra) expect(run.includes(word)).toBe(true);
      }
    } finally {
      spy.mockRestore();
    }
  });
});
