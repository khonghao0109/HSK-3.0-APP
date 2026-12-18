import type { Prisma, PrismaClient } from '@prisma/client';

import {
  buildAnyLessonReadyWhere,
  PUBLIC_CONTENT_WHERE,
  PUBLIC_LESSON_WORD_WHERE,
  PUBLIC_TOPIC_WHERE,
} from '../../common/policies/lesson-readiness.policy';
import { toneMarkedPinyin } from '../content-pilot/pilot-content.validator';
import { PUBLIC_WORD_WHERE } from '../dictionary/public-word.policy';

/**
 * M7.4b2 (docs/ai/chat-spec.md §3): the content `rag-api` may retrieve from,
 * one row per source. Every filter is an existing public policy, so a row is
 * always something a learner can already open. Exercises, exam questions and
 * their answers are never read.
 */
export type AiExportCitation =
  | { type: 'word'; label: string; wordId: number }
  | { type: 'grammar'; label: string; code: string }
  | { type: 'topic'; label: string; lessonId: number; topicId: number }
  | { type: 'lesson'; label: string; lessonId: number };

export type AiExportRow = {
  /** `word:{id}`, `grammar:{code}`, `topic:{lessonId}:{topicId}`, `lesson:{id}` (§6.2). */
  key: string;
  type: AiExportCitation['type'];
  level: string | null;
  title: string;
  text: string;
  citation: AiExportCitation;
  /** Web route of the source; `null` when the app has no page for it. */
  path: string | null;
  /** `Course.code` of a lesson or topic row that belongs to a course; else `null`. */
  course: string | null;
};

export type AiExportOptions = {
  /** Words are limited to these levels (chat-spec §3.1: not the whole dictionary). */
  levelCodes?: readonly string[];
  /**
   * Textbook courses are left out unless this is set (chat-spec §3.1: textbook
   * content is not ingested until PO allows it). Lesson and topic rows carry
   * no data source, so the course kind is the only reliable marker.
   */
  includeTextbookCourses?: boolean;
  batchSize?: number;
};

export const AI_EXPORT_DEFAULT_LEVEL_CODES = ['HSK1', 'HSK2', 'HSK3'] as const;

/** Topic types with instructional text; `quiz` and `ai_speaking` hold tasks. */
const EXPORTED_TOPIC_TYPES = ['vocabulary', 'grammar', 'key_text'] as const;

const PUBLIC_LEVEL = { is: PUBLIC_CONTENT_WHERE };

/**
 * A grammar point a learner can see. GrammarPoint has no `deletedAt`, so only
 * the status half of the policy applies.
 */
export const AI_PUBLIC_GRAMMAR_WHERE = {
  status: PUBLIC_CONTENT_WHERE.status,
  level: PUBLIC_LEVEL,
} satisfies Prisma.GrammarPointWhereInput;

/** A topic a learner can open: public itself, in a lesson that is ready. */
export const aiPublicTopicWhere = (
  lessonScope: Prisma.LessonWhereInput = {},
): Prisma.TopicWhereInput[] => [
  PUBLIC_TOPIC_WHERE,
  { lesson: { is: buildAnyLessonReadyWhere(lessonScope) } },
];

type Client = Pick<
  PrismaClient,
  'word' | 'grammarPoint' | 'lesson' | 'topic' | 'lessonWord'
>;

export async function* exportAiContent(
  prisma: Client,
  options: AiExportOptions = {},
): AsyncGenerator<AiExportRow> {
  const levelCodes = [...(options.levelCodes ?? AI_EXPORT_DEFAULT_LEVEL_CODES)];
  const take = Math.max(1, Math.trunc(options.batchSize ?? 500));
  yield* words(prisma, levelCodes, take);
  yield* grammarPoints(prisma);
  const scope = options.includeTextbookCourses ? {} : NOT_TEXTBOOK;
  yield* lessons(prisma, take, scope);
  yield* topics(prisma, take, scope);
}

/** Runs `page` by ascending id until a short page. */
async function* paged<T extends { id: number }>(
  take: number,
  page: (after: number) => Promise<T[]>,
): AsyncGenerator<T> {
  let after = 0;
  for (;;) {
    const batch = await page(after);
    yield* batch;
    if (batch.length === 0 || batch.length < take) return;
    after = batch[batch.length - 1].id;
  }
}

const lines = (parts: Array<string | null | undefined | false>): string =>
  parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n');

async function* words(
  prisma: Client,
  levelCodes: string[],
  take: number,
): AsyncGenerator<AiExportRow> {
  const publicLevels = {
    level: { ...PUBLIC_CONTENT_WHERE, code: { in: levelCodes } },
  } satisfies Prisma.WordLevelWhereInput;
  const rows = paged(take, (after) =>
    prisma.word.findMany({
      // AND, not spread: a key here must never replace a key of the policy.
      where: {
        AND: [
          PUBLIC_WORD_WHERE,
          {
            id: { gt: after },
            ...AI_WORD_HAS_MEANING_WHERE,
            wordLevels: { some: publicLevels },
          },
        ],
      },
      orderBy: { id: 'asc' },
      take,
      select: {
        ...AI_WORD_SELECT,
        wordLevels: {
          where: publicLevels,
          orderBy: { level: { orderIndex: 'asc' } },
          take: 1,
          select: { level: { select: { code: true } } },
        },
      },
    }),
  );
  for await (const word of rows) {
    const { title, text } = aiWordSource(word);
    yield {
      key: `word:${word.id}`,
      type: 'word',
      level: word.wordLevels[0]?.level.code ?? null,
      title,
      text,
      citation: { type: 'word', label: title, wordId: word.id },
      path: `/learn/dictionary/${word.id}`,
      course: null,
    };
  }
}

/**
 * A word the model may read has a Vietnamese meaning: one copy for the export
 * and the chat lookup (which has the same in SQL, ai-extra-sources.ts).
 */
export const AI_WORD_HAS_MEANING_WHERE = {
  meanings: { some: { meaningVi: { not: null } } },
} as const satisfies Prisma.WordWhereInput;

/** What `aiWordSource` reads of a word. */
export const AI_WORD_SELECT = {
  id: true,
  hanzi: true,
  pinyin: true,
  pinyinTone: true,
  meanings: {
    where: { meaningVi: { not: null } },
    orderBy: { meaningOrder: 'asc' },
    select: { meaningVi: true, partOfSpeech: true, usage: true },
  },
  examples: {
    where: PUBLIC_CONTENT_WHERE,
    orderBy: { orderIndex: 'asc' },
    take: 3,
    select: { hanzi: true, pinyin: true, translationVi: true },
  },
} satisfies Prisma.WordSelect;

/**
 * `Word.pinyin` is stored without tones; the model copied it or guessed the
 * tone (M7.4c6: 本 as "bén"). `pinyinTone` holds them: `ben3` → `běn`, `nu:3
 * er2` → `nǚ'ér`. A word without readable tones keeps its `pinyin`.
 */
export function aiPinyin(word: {
  pinyin: string;
  pinyinTone: string | null;
}): string {
  const marked = (word.pinyinTone ?? '')
    .split(/\s+/)
    .map(toneMarkedPinyin)
    .reduce(
      (all, next) =>
        all + (all && /^[aeoāáǎàēéěèōóǒò]/.test(next) ? "'" : '') + next,
      '',
    );
  return marked === '' || /[\d:]/.test(marked) ? word.pinyin : marked;
}

/**
 * Title and text of a word as the model reads it: the row of the export and
 * the dictionary entry the gateway sends along (chat-spec §3.1) are the same.
 */
export function aiWordSource(
  word: Prisma.WordGetPayload<{ select: typeof AI_WORD_SELECT }>,
): { title: string; text: string } {
  const title = `${word.hanzi} ${aiPinyin(word)}`;
  return {
    title,
    text: lines([
      title,
      ...word.meanings.map((meaning) =>
        [
          meaning.partOfSpeech && `(${meaning.partOfSpeech})`,
          meaning.meaningVi,
          meaning.usage,
        ]
          .filter(Boolean)
          .join(' '),
      ),
      ...word.examples.map(example),
    ]),
  };
}

const example = (row: {
  hanzi: string;
  pinyin: string | null;
  translationVi: string | null;
}): string =>
  [row.hanzi, row.pinyin, row.translationVi].filter(Boolean).join(' — ');

async function* grammarPoints(prisma: Client): AsyncGenerator<AiExportRow> {
  const points = await prisma.grammarPoint.findMany({
    where: AI_PUBLIC_GRAMMAR_WHERE,
    orderBy: [{ levelId: 'asc' }, { orderIndex: 'asc' }],
    select: {
      code: true,
      title: true,
      pattern: true,
      descriptionVi: true,
      level: { select: { code: true } },
      examples: {
        where: { ...PUBLIC_CONTENT_WHERE, word: { is: PUBLIC_WORD_WHERE } },
        orderBy: { orderIndex: 'asc' },
        take: 3,
        select: { hanzi: true, pinyin: true, translationVi: true },
      },
    },
  });
  for (const point of points) {
    yield {
      key: `grammar:${point.code}`,
      type: 'grammar',
      level: point.level.code,
      title: point.title,
      text: lines([
        point.title,
        point.pattern,
        point.descriptionVi,
        ...point.examples.map(example),
      ]),
      citation: { type: 'grammar', label: point.title, code: point.code },
      path: null,
      course: null,
    };
  }
}

/** Lessons outside textbook courses; a lesson without a course unit is kept. */
const NOT_TEXTBOOK = {
  NOT: { courseUnit: { is: { course: { is: { kind: 'textbook' } } } } },
} satisfies Prisma.LessonWhereInput;

const LESSON_LEVEL_SELECT = {
  level: { select: { code: true } },
  courseUnit: {
    select: {
      level: { select: { code: true } },
      course: { select: { code: true } },
    },
  },
} satisfies Prisma.LessonSelect;

const lessonLevel = (lesson: {
  level: { code: string } | null;
  courseUnit: { level: { code: string } | null } | null;
}): string | null =>
  lesson.level?.code ?? lesson.courseUnit?.level?.code ?? null;

async function* lessons(
  prisma: Client,
  take: number,
  scope: Prisma.LessonWhereInput,
): AsyncGenerator<AiExportRow> {
  const rows = paged(take, (after) =>
    prisma.lesson.findMany({
      where: buildAnyLessonReadyWhere({ AND: [{ id: { gt: after } }, scope] }),
      orderBy: { id: 'asc' },
      take,
      select: {
        id: true,
        title: true,
        description: true,
        ...LESSON_LEVEL_SELECT,
      },
    }),
  );
  for await (const lesson of rows) {
    yield {
      key: `lesson:${lesson.id}`,
      type: 'lesson',
      level: lessonLevel(lesson),
      title: lesson.title,
      text: lines([lesson.title, lesson.description]),
      citation: { type: 'lesson', label: lesson.title, lessonId: lesson.id },
      path: `/learn/lessons/${lesson.id}`,
      course: lesson.courseUnit?.course.code ?? null,
    };
  }
}

async function* topics(
  prisma: Client,
  take: number,
  scope: Prisma.LessonWhereInput,
): AsyncGenerator<AiExportRow> {
  const rows = paged(take, (after) =>
    prisma.topic.findMany({
      where: {
        AND: [
          ...aiPublicTopicWhere(scope),
          { id: { gt: after }, type: { in: [...EXPORTED_TOPIC_TYPES] } },
        ],
      },
      orderBy: { id: 'asc' },
      take,
      select: {
        id: true,
        lessonId: true,
        title: true,
        subtitle: true,
        type: true,
        content: true,
        lesson: { select: { title: true, ...LESSON_LEVEL_SELECT } },
      },
    }),
  );
  for await (const topic of rows) {
    const label = `${topic.lesson.title}: ${topic.title}`;
    const body = blockText(topic.content);
    yield {
      key: `topic:${topic.lessonId}:${topic.id}`,
      type: 'topic',
      level: lessonLevel(topic.lesson),
      title: label,
      text: lines([
        label,
        topic.subtitle,
        ...body,
        ...(topic.type === 'vocabulary'
          ? await topicWords(prisma, topic.id)
          : []),
      ]),
      citation: {
        type: 'topic',
        label,
        lessonId: topic.lessonId,
        topicId: topic.id,
      },
      path:
        topic.type === 'grammar'
          ? `/learn/lessons/${topic.lessonId}/grammar`
          : `/learn/lessons/${topic.lessonId}`,
      course: topic.lesson.courseUnit?.course.code ?? null,
    };
  }
}

/** The words a `vocabulary_list` block renders: public words of the topic. */
async function topicWords(prisma: Client, topicId: number): Promise<string[]> {
  const rows = await prisma.lessonWord.findMany({
    where: { topicId, ...PUBLIC_LESSON_WORD_WHERE },
    orderBy: { orderIndex: 'asc' },
    select: {
      word: {
        select: {
          hanzi: true,
          pinyin: true,
          pinyinTone: true,
          meanings: {
            where: { meaningVi: { not: null } },
            orderBy: { meaningOrder: 'asc' },
            take: 1,
            select: { meaningVi: true },
          },
        },
      },
    },
  });
  return rows.map(({ word }) =>
    [word.hanzi, aiPinyin(word), word.meanings[0]?.meaningVi]
      .filter(Boolean)
      .join(' — '),
  );
}

const text = (value: unknown): string[] =>
  typeof value === 'string' && value.trim() ? [value] : [];
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null && !Array.isArray(item),
      )
    : [];

/**
 * The text a learner reads in `Topic.content`, block by block. An allowlist
 * like the web renderer: unknown block types and keys (media URLs, ids,
 * highlight markers) contribute nothing.
 */
export function blockText(content: unknown): string[] {
  return records(content).flatMap((block) => {
    switch (block.type) {
      case 'text':
        return text(block.value);
      case 'grammar_point':
        return [
          ...text(block.title),
          ...records(block.formula).flatMap((chip) => [
            ...text(chip.zh),
            ...text(chip.vi),
          ]),
          ...text(block.explanation),
          ...records(block.examples).flatMap((item) => [
            ...text(item.hanzi),
            ...text(item.pinyin),
            ...text(item.vi),
          ]),
        ];
      case 'dialogue':
        return records(block.lines).flatMap((line) => [
          ...text(line.speaker),
          ...text(line.hanzi),
          ...text(line.pinyin),
          ...text(line.vi),
        ]);
      default:
        // `vocabulary_list` is a marker; its words are added by the caller.
        return [];
    }
  });
}
