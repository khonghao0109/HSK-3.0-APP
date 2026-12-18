import {
  buildAnyLessonReadyWhere,
  PUBLIC_TOPIC_WHERE,
} from '../../common/policies/lesson-readiness.policy';
import {
  type AiCitation,
  type CitationDb,
  resolveCitations,
  storedCitations,
  toCitations,
} from './ai-citations';

describe('toCitations (chat-spec §3.2, §6.2)', () => {
  it('turns the four key shapes into citations, in order, and drops the rest', () => {
    expect(
      toCitations([
        'word:12',
        'bogus',
        'grammar:HSK1-G031',
        'topic:45:210',
        'lesson:45',
        'word:abc',
      ]),
    ).toEqual([
      { type: 'word', wordId: 12 },
      { type: 'grammar', code: 'HSK1-G031' },
      { type: 'topic', lessonId: 45, topicId: 210 },
      { type: 'lesson', lessonId: 45 },
    ]);
  });

  it('drops ids above the int4 range and grammar codes longer than 64 characters', () => {
    expect(
      toCitations([
        'word:2147483647',
        'word:2147483648',
        'lesson:99999999999999999999',
        'topic:2147483648:1',
        'topic:1:2147483648',
        `grammar:${'G'.repeat(64)}`,
        `grammar:${'G'.repeat(65)}`,
      ]),
    ).toEqual([
      { type: 'word', wordId: 2147483647 },
      { type: 'grammar', code: 'G'.repeat(64) },
    ]);
  });

  it('drops a grammar code with a control or format character (PostgreSQL refuses NUL)', () => {
    expect(
      toCitations(['grammar:a\u0000b', 'grammar:a\u200bb', 'grammar:是字句-1']),
    ).toEqual([{ type: 'grammar', code: '是字句-1' }]);
  });

  it('keeps the first twenty citations', () => {
    const keys = Array.from({ length: 30 }, (_, index) => [
      'junk',
      `word:${String(index + 1)}`,
    ]).flat();
    expect(toCitations(keys)).toEqual(
      Array.from({ length: 20 }, (_, index) => ({
        type: 'word',
        wordId: index + 1,
      })),
    );
  });
});

describe('resolveCitations (chat-spec §3.1, §3.2)', () => {
  type Rows = {
    words?: {
      id: number;
      hanzi: string;
      pinyin: string;
      pinyinTone: string | null;
    }[];
    points?: { code: string; title: string }[];
    topics?: { id: number; lessonId: number; title: string }[];
    lessons?: { id: number; title: string }[];
  };
  /** A database that holds `rows` and records what it was asked. */
  function db(rows: Rows) {
    const calls: Array<[string, unknown]> = [];
    const table = <T>(name: string, found: T[] = []) => ({
      findMany: ({ where }: { where: unknown }) => {
        calls.push([name, where]);
        return Promise.resolve(found);
      },
    });
    return {
      calls,
      prisma: {
        word: table('word', rows.words),
        grammarPoint: table('grammarPoint', rows.points),
        topic: table('topic', rows.topics),
        lesson: table('lesson', rows.lessons),
      } satisfies CitationDb,
    };
  }
  const word = (wordId: number): AiCitation => ({ type: 'word', wordId });
  const grammar = (code: string): AiCitation => ({ type: 'grammar', code });
  const topic = (lessonId: number, topicId: number): AiCitation => ({
    type: 'topic',
    lessonId,
    topicId,
  });
  const lesson = (lessonId: number): AiCitation => ({
    type: 'lesson',
    lessonId,
  });
  const content = {
    words: [{ id: 7, hanzi: '把', pinyin: 'ba', pinyinTone: 'ba3' }],
    points: [{ code: 'HSK1-G031', title: 'Câu chữ 是' }],
    topics: [{ id: 210, lessonId: 45, title: '也 và 都' }],
    lessons: [{ id: 45, title: 'Chào hỏi và giới thiệu bản thân' }],
  };

  it('labels each source, keeps the order and drops what the public policy does not return', async () => {
    const { prisma, calls } = db(content);
    const [citations] = await resolveCitations(prisma, [
      [
        lesson(45),
        word(8),
        word(7),
        grammar('HSK1-G031'),
        grammar('HSK1-G999'),
        // The topic exists, in another lesson.
        topic(46, 210),
        topic(45, 210),
        topic(45, 211),
        lesson(46),
        word(7),
      ],
    ]);
    expect(citations).toEqual([
      {
        type: 'lesson',
        lessonId: 45,
        label: 'Chào hỏi và giới thiệu bản thân',
      },
      { type: 'word', wordId: 7, label: '把 bǎ' },
      { type: 'grammar', code: 'HSK1-G031', label: 'Câu chữ 是' },
      { type: 'topic', lessonId: 45, topicId: 210, label: '也 và 都' },
      { type: 'word', wordId: 7, label: '把 bǎ' },
    ]);
    // One query per source type, each with the policy of the public route.
    expect(calls).toEqual([
      [
        'word',
        {
          AND: [
            {
              status: 'published',
              deletedAt: null,
              isPure: true,
              meanings: { some: {} },
            },
            { id: { in: [8, 7] } },
          ],
        },
      ],
      [
        'grammarPoint',
        {
          AND: [
            {
              status: 'published',
              level: { is: { status: 'published', deletedAt: null } },
            },
            { code: { in: ['HSK1-G031', 'HSK1-G999'] } },
          ],
        },
      ],
      [
        'topic',
        {
          AND: [
            PUBLIC_TOPIC_WHERE,
            { lesson: { is: buildAnyLessonReadyWhere() } },
            { id: { in: [210, 211] } },
          ],
        },
      ],
      ['lesson', buildAnyLessonReadyWhere({ id: { in: [45, 46] } })],
    ]);
  });

  it('answers a whole page of answers with one query per source type present', async () => {
    const { prisma, calls } = db(content);
    expect(
      await resolveCitations(prisma, [
        [word(7), lesson(45)],
        [],
        [lesson(45), word(9)],
        [word(7)],
      ]),
    ).toEqual([
      [
        { type: 'word', wordId: 7, label: '把 bǎ' },
        {
          type: 'lesson',
          lessonId: 45,
          label: 'Chào hỏi và giới thiệu bản thân',
        },
      ],
      [],
      [
        {
          type: 'lesson',
          lessonId: 45,
          label: 'Chào hỏi và giới thiệu bản thân',
        },
      ],
      [{ type: 'word', wordId: 7, label: '把 bǎ' }],
    ]);
    expect(calls.map(([name]) => name)).toEqual(['word', 'lesson']);

    const none = db(content);
    expect(await resolveCitations(none.prisma, [[], []])).toEqual([[], []]);
    expect(none.calls).toEqual([]);
  });

  it('cuts a label to 120 characters, never through a surrogate pair', async () => {
    const { prisma } = db({
      lessons: [
        { id: 1, title: 'a'.repeat(130) },
        { id: 2, title: `${'b'.repeat(119)}😀c` },
        { id: 3, title: 'c'.repeat(120) },
      ],
    });
    const [labels] = await resolveCitations(prisma, [
      [lesson(1), lesson(2), lesson(3)],
    ]);
    expect(labels.map(({ label }) => label)).toEqual([
      'a'.repeat(120),
      'b'.repeat(119),
      'c'.repeat(120),
    ]);
  });
});

describe('storedCitations', () => {
  it('reads the stored ids and nothing else', () => {
    expect(
      storedCitations([
        { type: 'word', wordId: 12, label: 'cũ', userId: 3 },
        { type: 'grammar', code: 'HSK1-G031' },
        { type: 'topic', lessonId: 45, topicId: 210 },
        { type: 'lesson', lessonId: 45 },
        { type: 'word', wordId: '12' },
        { type: 'word', wordId: 1.5 },
        { type: 'topic', lessonId: 45 },
        { type: 'exam', id: 1 },
        'word:12',
        null,
      ]),
    ).toEqual([
      { type: 'word', wordId: 12 },
      { type: 'grammar', code: 'HSK1-G031' },
      { type: 'topic', lessonId: 45, topicId: 210 },
      { type: 'lesson', lessonId: 45 },
    ]);
    for (const notAList of [null, undefined, 'x', { type: 'word', wordId: 1 }])
      expect(storedCitations(notAList)).toEqual([]);
  });
});
