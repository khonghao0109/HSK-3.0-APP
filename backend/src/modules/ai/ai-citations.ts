import type { Prisma } from '@prisma/client';

import { buildAnyLessonReadyWhere } from '../../common/policies/lesson-readiness.policy';
import {
  AI_PUBLIC_GRAMMAR_WHERE,
  aiPinyin,
  aiPublicTopicWhere,
} from '../ai-export/ai-content-export';
import { PUBLIC_WORD_WHERE } from '../dictionary/public-word.policy';
import { cutTo } from './ai-rag-payload';

/** chat-spec §3.2: the client builds routes from these ids. */
export type AiCitation =
  | { type: 'word'; wordId: number }
  | { type: 'grammar'; code: string }
  | { type: 'topic'; lessonId: number; topicId: number }
  | { type: 'lesson'; lessonId: number };

// No space and no control or format character: PostgreSQL refuses a NUL.
const KEY =
  /^(?:(word|lesson):(\d+)|topic:(\d+):(\d+)|grammar:([^\s\p{C}]{1,64}))$/u;
/** rag-api is another process: what it returns is bounded here. */
const MAX_CITATIONS = 20;
const INT4_MAX = 2_147_483_647;

/**
 * Source keys of a rag-api result (chat-spec §6.2) as citations, in order.
 * Anything that is not one of the four key shapes is dropped. Whether a key
 * names public content is `resolveCitations`' question.
 */
export function toCitations(sourceKeys: readonly string[]): AiCitation[] {
  return sourceKeys
    .flatMap((key): AiCitation[] => {
      const match = KEY.exec(key);
      if (match === null) return [];
      const [, single, id, lessonId, topicId, code] = match;
      if (code !== undefined) return [{ type: 'grammar', code }];
      // Ids are int4 columns: a larger one cannot name a row.
      if ([id, lessonId, topicId].some((part) => Number(part) > INT4_MAX))
        return [];
      if (single === 'word') return [{ type: 'word', wordId: Number(id) }];
      if (single === 'lesson')
        return [{ type: 'lesson', lessonId: Number(id) }];
      return [
        { type: 'topic', lessonId: Number(lessonId), topicId: Number(topicId) },
      ];
    })
    .slice(0, MAX_CITATIONS);
}

/** What is stored of a citation is its ids: read back through the parser. */
export function storedCitations(value: unknown): AiCitation[] {
  if (!Array.isArray(value)) return [];
  return toCitations(
    value.map((item: unknown) => {
      const { type, wordId, lessonId, topicId, code } = (
        typeof item === 'object' && item !== null ? item : {}
      ) as Record<string, unknown>;
      const id = (part: unknown) => (typeof part === 'number' ? part : '');
      if (type === 'word') return `word:${id(wordId)}`;
      if (type === 'lesson') return `lesson:${id(lessonId)}`;
      if (type === 'topic') return `topic:${id(lessonId)}:${id(topicId)}`;
      return type === 'grammar' && typeof code === 'string'
        ? `grammar:${code}`
        : '';
    }),
  );
}

/** chat-spec §3.2: what a learner gets, the ids and a text to show. */
export type AiLabelledCitation = AiCitation & { label: string };
const LABEL_MAX_CHARS = 120;

type Rows<Where, Row> = {
  findMany(args: {
    where: Where;
    select: { [Key in keyof Row]: true };
  }): PromiseLike<Row[]>;
};
/** The four reads of `resolveCitations`; the Prisma client fits. */
export type CitationDb = {
  word: Rows<
    Prisma.WordWhereInput,
    { id: number; hanzi: string; pinyin: string; pinyinTone: string | null }
  >;
  grammarPoint: Rows<
    Prisma.GrammarPointWhereInput,
    { code: string; title: string }
  >;
  topic: Rows<
    Prisma.TopicWhereInput,
    { id: number; lessonId: number; title: string }
  >;
  lesson: Rows<Prisma.LessonWhereInput, { id: number; title: string }>;
};

/**
 * chat-spec §3.2: the ONE place citations get their label, and lose every
 * source a learner cannot open now: unpublished since, deleted, or never a
 * row. Used when an answer is given, replayed and listed, so what is stored
 * is ids only. Each list keeps its order; a whole page of answers costs one
 * query per source type present.
 * shortcut: the label of a topic is its title only (§3.2), the backend has
 * no Vietnamese names of the topic types to put before it. Upgrade when it
 * gets them.
 */
export async function resolveCitations(
  prisma: CitationDb,
  lists: readonly (readonly AiCitation[])[],
): Promise<AiLabelledCitation[][]> {
  const all = lists.flat();
  const present = <T>(pick: (citation: AiCitation) => T[]): T[] => [
    ...new Set(all.flatMap(pick)),
  ];
  const wordIds = present((c) => (c.type === 'word' ? [c.wordId] : []));
  const codes = present((c) => (c.type === 'grammar' ? [c.code] : []));
  const topicIds = present((c) => (c.type === 'topic' ? [c.topicId] : []));
  const lessonIds = present((c) => (c.type === 'lesson' ? [c.lessonId] : []));
  // AND, not spread: a key here must never replace a key of a policy.
  const [words, points, topics, lessons] = await Promise.all([
    wordIds.length === 0
      ? []
      : prisma.word.findMany({
          where: { AND: [PUBLIC_WORD_WHERE, { id: { in: wordIds } }] },
          select: { id: true, hanzi: true, pinyin: true, pinyinTone: true },
        }),
    codes.length === 0
      ? []
      : prisma.grammarPoint.findMany({
          where: { AND: [AI_PUBLIC_GRAMMAR_WHERE, { code: { in: codes } }] },
          select: { code: true, title: true },
        }),
    topicIds.length === 0
      ? []
      : prisma.topic.findMany({
          where: { AND: [...aiPublicTopicWhere(), { id: { in: topicIds } }] },
          select: { id: true, lessonId: true, title: true },
        }),
    lessonIds.length === 0
      ? []
      : prisma.lesson.findMany({
          where: buildAnyLessonReadyWhere({ id: { in: lessonIds } }),
          select: { id: true, title: true },
        }),
  ]);
  // By source key (§6.2), so a topic counts only under its own lesson.
  const labels = new Map<string, string>([
    ...words.map((w): [string, string] => [
      `word:${w.id}`,
      `${w.hanzi} ${aiPinyin(w)}`,
    ]),
    ...points.map((p): [string, string] => [`grammar:${p.code}`, p.title]),
    ...topics.map((t): [string, string] => [
      `topic:${t.lessonId}:${t.id}`,
      t.title,
    ]),
    ...lessons.map((l): [string, string] => [`lesson:${l.id}`, l.title]),
  ]);
  const keyOf = (c: AiCitation) =>
    c.type === 'word'
      ? `word:${c.wordId}`
      : c.type === 'grammar'
        ? `grammar:${c.code}`
        : c.type === 'topic'
          ? `topic:${c.lessonId}:${c.topicId}`
          : `lesson:${c.lessonId}`;
  return lists.map((list) =>
    list.flatMap((citation) => {
      const label = labels.get(keyOf(citation));
      return label === undefined
        ? []
        : [{ ...citation, label: cutTo(label, LABEL_MAX_CHARS) }];
    }),
  );
}
