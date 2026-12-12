/**
 * M3.6 (R8, Q453, Q454): pure rules of the learner mistake book, kept out of
 * the service so they are unit-tested without a database.
 */

export const MISTAKE_SOURCES = ['lesson', 'exam'] as const;
export type MistakeSource = (typeof MISTAKE_SOURCES)[number];

export const MISTAKE_STATUSES = ['open', 'fixed', 'all'] as const;
export type MistakeStatus = (typeof MISTAKE_STATUSES)[number];

/**
 * One graded answer of the caller to one item: a lesson attempt (item =
 * exercise, order = `attemptNumber`) or an answered exam question (item =
 * `questionId`, order = rank of its attempt in time).
 */
export type MistakeAttemptRow = {
  id: number;
  itemId: number;
  order: number;
  isCorrect: boolean;
  at: Date;
};

export type MistakeStats = {
  itemId: number;
  wrongCount: number;
  /** `at` of the latest wrong answer. */
  lastWrongAt: Date;
  /** `id` of the latest wrong answer (the "Hỏi AI" context). */
  latestWrongId: number;
  /** R8: the latest correct answer comes after the latest wrong one. */
  fixed: boolean;
};

type Running = {
  wrongCount: number;
  lastWrong: MistakeAttemptRow | null;
  lastCorrectOrder: number;
};

/** Items with at least one wrong answer; others never enter the book. */
export function summariseAttempts(
  rows: readonly MistakeAttemptRow[],
): MistakeStats[] {
  const byItem = new Map<number, Running>();
  for (const row of rows) {
    const current = byItem.get(row.itemId) ?? {
      wrongCount: 0,
      lastWrong: null,
      lastCorrectOrder: 0,
    };
    if (row.isCorrect) {
      current.lastCorrectOrder = Math.max(current.lastCorrectOrder, row.order);
    } else {
      current.wrongCount += 1;
      if (current.lastWrong === null || row.order > current.lastWrong.order) {
        current.lastWrong = row;
      }
    }
    byItem.set(row.itemId, current);
  }

  const stats: MistakeStats[] = [];
  for (const [itemId, running] of byItem) {
    const lastWrong = running.lastWrong;
    if (lastWrong === null) continue;
    stats.push({
      itemId,
      wrongCount: running.wrongCount,
      lastWrongAt: lastWrong.at,
      latestWrongId: lastWrong.id,
      fixed: running.lastCorrectOrder > lastWrong.order,
    });
  }
  return stats;
}

export function matchesMistakeStatus(
  fixed: boolean,
  status: MistakeStatus,
): boolean {
  if (status === 'all') return true;
  return status === 'fixed' ? fixed : !fixed;
}

export type SortableMistake = {
  source: MistakeSource;
  id: number;
  wrongCount: number;
  lastWrongAt: Date;
};

/** Mockup order (`mistakes.html`): most wrong first, then most recent; ids break ties. */
export function compareMistakes(a: SortableMistake, b: SortableMistake) {
  return (
    b.wrongCount - a.wrongCount ||
    b.lastWrongAt.getTime() - a.lastWrongAt.getTime() ||
    a.source.localeCompare(b.source) ||
    a.id - b.id
  );
}

export type SnapshotQuestionRef = {
  key: string;
  questionId: number;
  type: string;
  skill: string;
  content: string;
};

export type SnapshotForMistakes = {
  test: { id: number; title: string; levelCode: string } | null;
  questions: SnapshotQuestionRef[];
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

/**
 * Reads only what the book shows from a frozen `ExamAttemptSnapshot.payload`
 * (`sections[].groups[].questions[]`). Never the live Question: the book shows
 * what the learner answered (R8). A malformed entry is skipped, not thrown, so
 * one bad snapshot cannot hide the rest of the book.
 */
export function readSnapshotForMistakes(payload: unknown): SnapshotForMistakes {
  const root = asRecord(payload);
  const test = asRecord(root?.test);
  const questions: SnapshotQuestionRef[] = [];
  for (const section of asList(root?.sections)) {
    for (const group of asList(asRecord(section)?.groups)) {
      for (const raw of asList(asRecord(group)?.questions)) {
        const question = asRecord(raw);
        if (
          question &&
          typeof question.key === 'string' &&
          isId(question.questionId) &&
          typeof question.type === 'string' &&
          typeof question.skill === 'string' &&
          typeof question.content === 'string'
        ) {
          questions.push({
            key: question.key,
            questionId: question.questionId,
            type: question.type,
            skill: question.skill,
            content: question.content,
          });
        }
      }
    }
  }
  return {
    test:
      test &&
      isId(test.id) &&
      typeof test.title === 'string' &&
      typeof test.levelCode === 'string'
        ? { id: test.id, title: test.title, levelCode: test.levelCode }
        : null,
    questions,
  };
}

/** `Result.detailJson.questions[{ key, isCorrect }]` as a key → verdict map. */
export function readDetailVerdicts(detail: unknown): Map<string, boolean> {
  const verdicts = new Map<string, boolean>();
  for (const raw of asList(asRecord(detail)?.questions)) {
    const question = asRecord(raw);
    if (
      question &&
      typeof question.key === 'string' &&
      typeof question.isCorrect === 'boolean'
    ) {
      verdicts.set(question.key, question.isCorrect);
    }
  }
  return verdicts;
}
