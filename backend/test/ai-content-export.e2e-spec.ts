/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';

import {
  type AiExportRow,
  exportAiContent,
} from '../src/modules/ai-export/ai-content-export';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';
import { deleteTestLevel } from './utils/level-cleanup';

/**
 * M7.4b2 (chat-spec §3.1): the JSONL handed to `rag-api` holds only content a
 * learner can already see. Fixtures belong to this suite (unique level code and
 * markers) and are archived in `afterAll`.
 */
describe('AI content export (M7.4b2)', () => {
  const prisma = new PrismaClient();
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const mark = (name: string) => `AIX${run}-${name}`;
  // Level codes are fixed by Level_code_band_check: borrow three and restore them.
  const PUBLIC_LEVEL = 'HSK5';
  const HIDDEN_LEVEL = 'HSK6';
  const UNLISTED_LEVEL = 'HSK4';
  const grammarNumber = 900 + Math.floor(Math.random() * 90);
  const grammarCode = (level: string, offset: number) =>
    `${level}-G${grammarNumber + offset}`;
  const ids = {
    courses: [] as number[],
    lessons: [] as number[],
    words: [] as number[],
    questions: [] as number[],
    grammar: [] as number[],
    sources: [] as number[],
  };
  const borrowed: Array<{
    id: number;
    created: boolean;
    status: 'draft' | 'published' | 'archived';
    deletedAt: Date | null;
  }> = [];
  let rows: AiExportRow[];
  let all: string;
  let withoutTextbook: string;
  let levelId: number;
  let sourceId: number;
  let readyLessonId: number;
  let grammarTopicId: number;
  let publicWordId: number;

  const published = { status: 'published' as const, publishedAt: new Date() };

  async function level(code: string, status: 'published' | 'draft') {
    const band = code === 'HSK7_9' ? 7 : Number(code.slice(3));
    const existing = await prisma.level.findUnique({
      where: { code },
      select: { id: true, status: true, deletedAt: true },
    });
    const row =
      existing ??
      (await prisma.level.create({
        data: {
          code,
          name: code,
          orderIndex: band,
          minBand: band,
          maxBand: code === 'HSK7_9' ? 9 : band,
        },
        select: { id: true, status: true, deletedAt: true },
      }));
    borrowed.push({ ...row, created: !existing });
    await prisma.level.update({
      where: { id: row.id },
      data: { status, deletedAt: null },
    });
    return row.id;
  }

  async function word(
    name: string,
    data: {
      status?: 'published' | 'draft';
      deletedAt?: Date;
      isPure?: boolean;
      meaning?: 'vi' | 'en' | 'none';
      level?: number;
    } = {},
  ) {
    const meaning = data.meaning ?? 'vi';
    const row = await prisma.word.create({
      data: {
        hanzi: mark(name),
        pinyin: mark(`${name}-py`),
        pinyinNormalized: mark(`${name}-py`),
        status: data.status ?? 'published',
        deletedAt: data.deletedAt,
        isPure: data.isPure ?? true,
        wordLevels: { create: { levelId: data.level ?? levelId } },
        meanings:
          meaning === 'none'
            ? undefined
            : {
                create: {
                  meaningOrder: 1,
                  ...(meaning === 'vi'
                    ? { meaningVi: mark(`${name}-vi`) }
                    : { meaningEn: mark(`${name}-en`) }),
                },
              },
      },
      select: { id: true },
    });
    ids.words.push(row.id);
    return row.id;
  }

  let exampleOrder = 0;
  const example = (
    wordId: number,
    name: string,
    data: { status?: 'published' | 'draft'; grammarPointId?: number } = {},
  ) =>
    prisma.wordExample.create({
      data: {
        wordId,
        orderIndex: (exampleOrder += 1),
        hanzi: mark(name),
        dataSourceId: sourceId,
        grammarPointId: data.grammarPointId,
        ...((data.status ?? 'published') === 'published'
          ? published
          : { status: 'draft' as const }),
      },
    });

  async function lesson(
    name: string,
    data: {
      levelId?: number;
      courseUnitId?: number;
      status?: 'published' | 'draft';
    },
  ) {
    const row = await prisma.lesson.create({
      data: {
        title: mark(`${name}-title`),
        description: mark(`${name}-desc`),
        slug: mark(name).toLowerCase(),
        orderIndex: Math.floor(Math.random() * 1_000_000_000),
        levelId: data.levelId,
        courseUnitId: data.courseUnitId,
        status: data.status ?? 'published',
      },
      select: { id: true },
    });
    ids.lessons.push(row.id);
    return row.id;
  }

  let topicOrder = 0;
  async function topic(
    lessonId: number,
    name: string,
    data: {
      type?: 'vocabulary' | 'grammar' | 'key_text' | 'quiz';
      status?: 'published' | 'draft';
      deletedAt?: Date;
      content?: object[];
    } = {},
  ) {
    const row = await prisma.topic.create({
      data: {
        lessonId,
        title: mark(`${name}-title`),
        type: data.type ?? 'grammar',
        orderIndex: (topicOrder += 1),
        status: data.status ?? 'published',
        deletedAt: data.deletedAt,
        content: data.content ?? [
          { type: 'text', value: mark(`${name}-body`) },
        ],
      },
      select: { id: true },
    });
    return row.id;
  }

  const dialogue = (name: string) => [
    {
      type: 'dialogue',
      lines: [{ speaker: 'A', hanzi: mark(name), pinyin: 'x' }],
    },
  ];

  async function collect(includeTextbookCourses: boolean) {
    const found: AiExportRow[] = [];
    for await (const row of exportAiContent(prisma, {
      levelCodes: [PUBLIC_LEVEL, HIDDEN_LEVEL],
      includeTextbookCourses,
      // Small pages, so the id cursor is exercised by this suite's own rows.
      batchSize: 2,
    })) {
      found.push(row);
    }
    return found;
  }
  const mine = (found: AiExportRow[]) =>
    found
      .map((row) => JSON.stringify(row))
      .filter((line) => line.includes(`AIX${run}`))
      .join('\n');

  beforeAll(async () => {
    assertDisposableTestDatabase();
    levelId = await level(PUBLIC_LEVEL, 'published');
    const hiddenLevelId = await level(HIDDEN_LEVEL, 'draft');
    const unlistedLevelId = await level(UNLISTED_LEVEL, 'published');
    const source = await prisma.dataSource.create({
      data: { code: mark('source'), name: 'AIX', version: '1' },
      select: { id: true },
    });
    ids.sources.push(source.id);
    sourceId = source.id;

    publicWordId = await word('word-public');
    await example(publicWordId, 'example-public');
    await example(publicWordId, 'example-draft', { status: 'draft' });
    const draftWordId = await word('word-draft', { status: 'draft' });
    await word('word-deleted', { deletedAt: new Date() });
    await word('word-impure', { isPure: false });
    await word('word-no-meaning', { meaning: 'none' });
    await word('word-english-only', { meaning: 'en' });
    await word('word-hidden-level', { level: hiddenLevelId });
    await word('word-unlisted-level', { level: unlistedLevelId });
    const draftLessonWordId = await word('word-draft-in-lesson', {
      status: 'draft',
    });

    readyLessonId = await lesson('lesson-ready', { levelId });
    grammarTopicId = await topic(readyLessonId, 'topic-grammar', {
      content: [
        {
          type: 'grammar_point',
          title: mark('gp-title'),
          formula: [{ role: 'key', zh: mark('gp-zh'), vi: mark('gp-vi') }],
          explanation: mark('gp-explanation'),
          examples: [
            {
              hanzi: mark('gp-hanzi'),
              pinyin: 'x',
              vi: 'y',
              highlight: mark('gp-highlight'),
            },
          ],
        },
      ],
    });
    await topic(readyLessonId, 'topic-draft', { status: 'draft' });
    await topic(readyLessonId, 'topic-deleted', { deletedAt: new Date() });
    await topic(readyLessonId, 'topic-quiz', { type: 'quiz' });
    const vocabularyTopicId = await topic(readyLessonId, 'topic-vocabulary', {
      type: 'vocabulary',
      content: [{ type: 'vocabulary_list', value: 'lesson_words' }],
    });
    await prisma.lessonWord.createMany({
      data: [publicWordId, draftLessonWordId].map((wordId, orderIndex) => ({
        lessonId: readyLessonId,
        topicId: vocabularyTopicId,
        wordId,
        orderIndex,
      })),
    });

    const draftLessonId = await lesson('lesson-draft', {
      levelId,
      status: 'draft',
    });
    await topic(draftLessonId, 'topic-in-draft-lesson');
    const hiddenParentLessonId = await lesson('lesson-hidden-level', {
      levelId: hiddenLevelId,
    });
    await topic(hiddenParentLessonId, 'topic-in-hidden-level');

    const course = await prisma.course.create({
      data: {
        code: `AIX_${run}`,
        kind: 'textbook',
        title: mark('course'),
        orderIndex: 900_000 + Math.floor(Math.random() * 1_000_000_000),
        keyTextVisible: false,
        ...published,
        units: {
          create: [
            { orderIndex: 1, title: 'u1', status: 'published' },
            { orderIndex: 2, title: 'u2', status: 'draft' },
          ],
        },
      },
      select: {
        id: true,
        units: { orderBy: { orderIndex: 'asc' }, select: { id: true } },
      },
    });
    ids.courses.push(course.id);
    const courseLessonId = await lesson('lesson-course', {
      courseUnitId: course.units[0].id,
    });
    await topic(courseLessonId, 'topic-key-text-hidden', {
      type: 'key_text',
      content: dialogue('hidden-line'),
    });
    await topic(courseLessonId, 'topic-course-grammar');
    const draftUnitLessonId = await lesson('lesson-draft-unit', {
      courseUnitId: course.units[1].id,
    });
    await topic(draftUnitLessonId, 'topic-in-draft-unit');
    const visibleLessonId = await lesson('lesson-key-text', { levelId });
    await topic(visibleLessonId, 'topic-key-text-visible', {
      type: 'key_text',
      content: dialogue('visible-line'),
    });

    const point = async (
      code: string,
      name: string,
      pointLevelId: number,
      status: 'published' | 'draft',
    ) => {
      await prisma.grammarPoint.deleteMany({ where: { code } });
      const row = await prisma.grammarPoint.create({
        data: {
          code,
          levelId: pointLevelId,
          orderIndex: 9000 + grammarNumber + ids.grammar.length,
          title: mark(`point-${name}`),
          pattern: mark(`pattern-${name}`),
          status,
        },
        select: { id: true },
      });
      ids.grammar.push(row.id);
      return row.id;
    };
    const pointId = await point(
      grammarCode(PUBLIC_LEVEL, 0),
      'public',
      levelId,
      'published',
    );
    await point(grammarCode(PUBLIC_LEVEL, 1), 'draft', levelId, 'draft');
    await point(
      grammarCode(HIDDEN_LEVEL, 0),
      'hidden-level',
      hiddenLevelId,
      'published',
    );
    await example(publicWordId, 'point-example-public', {
      grammarPointId: pointId,
    });
    await example(publicWordId, 'point-example-draft', {
      grammarPointId: pointId,
      status: 'draft',
    });
    await example(draftWordId, 'point-example-on-draft-word', {
      grammarPointId: pointId,
    });

    const question = await prisma.question.create({
      data: {
        content: mark('question-content'),
        type: 'mcq',
        skill: 'reading',
        levelId,
        answers: { options: [{ id: 'a', text: mark('question-option') }] },
        correctAnswer: { optionId: 'a', note: mark('question-answer') },
        explanation: mark('question-explanation'),
        ...published,
      },
      select: { id: true },
    });
    ids.questions.push(question.id);

    rows = await collect(true);
    all = mine(rows);
    withoutTextbook = mine(await collect(false));
  });

  afterAll(async () => {
    try {
      await prisma.question.deleteMany({
        where: { id: { in: ids.questions } },
      });
      await prisma.wordExample.deleteMany({
        where: { wordId: { in: ids.words } },
      });
      await prisma.grammarPoint.deleteMany({
        where: { id: { in: ids.grammar } },
      });
      await prisma.lesson.deleteMany({ where: { id: { in: ids.lessons } } });
      await prisma.word.deleteMany({ where: { id: { in: ids.words } } });
      await prisma.courseUnit.deleteMany({
        where: { courseId: { in: ids.courses } },
      });
      await prisma.course.deleteMany({ where: { id: { in: ids.courses } } });
      await prisma.dataSource.deleteMany({
        where: { id: { in: ids.sources } },
      });
      // Borrowed levels go back exactly as found; ones this suite made are removed.
      for (const { id, created, status, deletedAt } of borrowed) {
        if (created) await deleteTestLevel(prisma, { id });
        else
          await prisma.level.update({
            where: { id },
            data: { status, deletedAt },
          });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  const row = (key: string) => rows.find((candidate) => candidate.key === key);

  it('exports a public word with its meaning, public example and app path', () => {
    expect(row(`word:${publicWordId}`)).toEqual({
      key: `word:${publicWordId}`,
      type: 'word',
      level: PUBLIC_LEVEL,
      title: `${mark('word-public')} ${mark('word-public-py')}`,
      text: expect.stringContaining(mark('word-public-vi')),
      citation: {
        type: 'word',
        label: `${mark('word-public')} ${mark('word-public-py')}`,
        wordId: publicWordId,
      },
      path: `/learn/dictionary/${publicWordId}`,
      course: null,
    });
    expect(all).toContain(mark('example-public'));
  });

  it.each([
    'word-draft',
    'word-deleted',
    'word-impure',
    'word-no-meaning',
    'word-english-only',
    'word-hidden-level',
    'word-unlisted-level',
    'word-draft-in-lesson',
    'example-draft',
  ])('leaves out %s', (name) => {
    expect(all).not.toContain(mark(name));
  });

  it('exports a ready lesson and its public topics with citation ids', () => {
    expect(row(`lesson:${readyLessonId}`)).toMatchObject({
      type: 'lesson',
      title: mark('lesson-ready-title'),
      text: expect.stringContaining(mark('lesson-ready-desc')),
      citation: { type: 'lesson', lessonId: readyLessonId },
      path: `/learn/lessons/${readyLessonId}`,
    });
    const grammar = row(`topic:${readyLessonId}:${grammarTopicId}`);
    expect(grammar).toMatchObject({
      type: 'topic',
      citation: {
        type: 'topic',
        lessonId: readyLessonId,
        topicId: grammarTopicId,
      },
      path: `/learn/lessons/${readyLessonId}/grammar`,
    });
    for (const part of ['gp-title', 'gp-zh', 'gp-vi', 'gp-explanation'])
      expect(grammar?.text).toContain(mark(part));
    expect(grammar?.text).toContain(mark('gp-hanzi'));
    // Block metadata is not learner-facing text.
    expect(grammar?.text).not.toContain(mark('gp-highlight'));
    expect(grammar?.text).not.toContain('grammar_point');
  });

  it('lists only public lesson words in a vocabulary topic', () => {
    const vocabulary = rows.find((candidate) =>
      candidate.title.includes(mark('topic-vocabulary-title')),
    );
    expect(vocabulary?.text).toContain(mark('word-public'));
    expect(vocabulary?.text).toContain(mark('word-public-vi'));
  });

  it.each([
    'topic-draft',
    'topic-deleted',
    'topic-quiz',
    'lesson-draft',
    'topic-in-draft-lesson',
    'lesson-hidden-level',
    'topic-in-hidden-level',
    'lesson-draft-unit',
    'topic-in-draft-unit',
  ])('leaves out %s', (name) => {
    expect(all).not.toContain(mark(name));
  });

  it('hides the key text of a course with keyTextVisible off, not its other topics', () => {
    expect(all).not.toContain(mark('topic-key-text-hidden'));
    expect(all).not.toContain(mark('hidden-line'));
    expect(all).toContain(mark('topic-course-grammar-body'));
    expect(all).toContain(mark('visible-line'));
  });

  it('exports published grammar points of a public level by code, without a link', () => {
    const code = grammarCode(PUBLIC_LEVEL, 0);
    const point = row(`grammar:${code}`);
    expect(point).toMatchObject({
      type: 'grammar',
      level: PUBLIC_LEVEL,
      citation: { type: 'grammar', code },
      path: null,
    });
    expect(point?.text).toContain(mark('pattern-public'));
    expect(point?.text).toContain(mark('point-example-public'));
    for (const name of [
      'point-draft',
      'point-hidden-level',
      'point-example-draft',
      'point-example-on-draft-word',
    ])
      expect(all).not.toContain(mark(name));
  });

  it('leaves out textbook courses unless asked, and names the course on its rows', () => {
    // Other suites leave course lessons in the shared database: own rows only.
    // Since ADR-009 C4 every levelled lesson sits in HSK3_TOPIC, so this
    // suite's own topic-course rows are told apart by their course code.
    const courseRows = rows.filter(
      (found) =>
        found.course !== null &&
        found.course !== 'HSK3_TOPIC' &&
        JSON.stringify(found).includes(`AIX${run}`),
    );
    expect(courseRows.map((found) => found.type).sort()).toEqual([
      'lesson',
      'topic',
    ]);
    for (const found of courseRows) expect(found.course).toBe(`AIX_${run}`);
    expect(all).toContain(mark('lesson-course-title'));
    expect(withoutTextbook).not.toContain(mark('lesson-course'));
    expect(withoutTextbook).not.toContain(mark('topic-course-grammar'));
    // Level lessons and the dictionary are not textbook content.
    expect(withoutTextbook).toContain(mark('lesson-ready-title'));
    expect(withoutTextbook).toContain(mark('topic-grammar-title'));
    expect(withoutTextbook).toContain(mark('word-public-vi'));
  });

  it('never exports exam questions, answers or explanations', () => {
    for (const name of [
      'question-content',
      'question-option',
      'question-answer',
      'question-explanation',
    ])
      expect(all).not.toContain(mark(name));
    expect(rows.map((candidate) => candidate.type)).not.toContain('question');
  });

  it('gives every row a unique key and non-empty text', () => {
    expect(new Set(rows.map((candidate) => candidate.key)).size).toBe(
      rows.length,
    );
    expect(rows.filter((candidate) => !candidate.text.trim())).toEqual([]);
  });
});
