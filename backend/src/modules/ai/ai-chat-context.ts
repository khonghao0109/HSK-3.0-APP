import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../prisma/prisma.service';
import { readExamResultDetail } from '../exam/exam-result.reader';
import type { ExamSnapshotPayload } from '../exam/exam-snapshot.builder';
import { readExamSnapshotPayload } from '../exam/exam-snapshot.reader';
import { projectAnswers } from '../exam/exam.serializer';
import { EXAM_SAVE_GRACE_SECONDS } from '../exam/exam.service';
import { aiContextNotAllowed, aiContextNotFound } from './ai-errors';
import type { RagQuestion } from './ai-rag-payload';

/**
 * chat-spec §6.1: a context names a row by id and nothing else. These readers
 * find the row of the caller, check that it is finished, and build the
 * question from its frozen snapshot. They only read: an exam that ran out of
 * time is not marked or graded here.
 */

type Item = { id: string; text: string };

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

function itemsOf(value: unknown): Item[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const item = recordOf(raw);
    return typeof item?.id === 'string' && typeof item.text === 'string'
      ? [{ id: item.id, text: item.text }]
      : [];
  });
}

/**
 * An answer in words. The stored shapes of the exam and of lesson exercises
 * differ only in key names: one option (`choice`, `optionId`), a boolean
 * (`value`), typed text (`text`, `acceptedTexts`), an order of tokens
 * (`order`, `tokenIds`). Ids are looked up, never forwarded.
 */
function answerText(value: unknown, items: readonly Item[]): string | null {
  const answer = recordOf(value);
  if (answer === null) return null;
  const textOf = (id: unknown) =>
    items.find((item) => item.id === id)?.text ?? null;
  const option = answer.choice ?? answer.optionId;
  if (typeof option === 'string') return textOf(option);
  if (typeof answer.value === 'boolean') return String(answer.value);
  if (typeof answer.text === 'string') return answer.text;
  const accepted = strings(answer.acceptedTexts);
  if (accepted.length > 0) return accepted.join(' | ');
  const order = strings(answer.order ?? answer.tokenIds);
  if (order.length > 0)
    return order.flatMap((id) => textOf(id) ?? []).join(' ');
  return null;
}

/** Group content is free JSON: only its texts are a passage, never a number. */
function passageOf(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [] : [value];
  if (Array.isArray(value)) return value.flatMap(passageOf);
  const record = recordOf(value);
  return record === null ? [] : Object.values(record).flatMap(passageOf);
}

const optional = <K extends string>(key: K, text: string | null | undefined) =>
  typeof text === 'string' && text.trim() !== ''
    ? ({ [key]: text } as Record<K, string>)
    : {};

/** `null`: the snapshot has no question under that key. */
export function buildExamQuestion(
  payload: ExamSnapshotPayload,
  questionKey: string,
  answer: Prisma.JsonValue | undefined,
  isCorrect: boolean | undefined,
): RagQuestion | null {
  for (const section of payload.sections)
    for (const group of section.groups)
      for (const question of group.questions) {
        if (question.key !== questionKey) continue;
        // The projection of the review screen: options or tokens, in words.
        const shown = projectAnswers(question.type, question.answers);
        const items = shown.options ?? shown.tokens ?? [];
        const passage = passageOf(group.content).join('\n');
        return {
          source: 'exam',
          type: question.type,
          skill: question.skill,
          ...optional('sectionTitle', section.title),
          ...optional('sectionInstruction', section.instruction),
          ...optional('groupTitle', group.title),
          ...optional('groupInstruction', group.instruction),
          ...optional('passage', passage),
          content: question.content,
          ...(items.length === 0
            ? {}
            : { options: items.map(({ text }) => text) }),
          learnerAnswer: answerText(answer, items),
          correctAnswer: answerText(question.correctAnswer, items),
          ...optional('explanation', question.explanation),
          ...(isCorrect === undefined ? {} : { isCorrect }),
          hasUnseenMedia: [
            section.audio,
            group.audio,
            group.image,
            question.audio,
            question.image,
          ].some((media) => media !== null && media !== undefined),
        };
      }
  return null;
}

/** `null`: not a content snapshot written by the lesson activity. */
export function buildExerciseQuestion(
  contentSnapshot: unknown,
  answer: unknown,
  isCorrect: boolean | null,
): RagQuestion | null {
  const snapshot = recordOf(contentSnapshot);
  if (
    snapshot === null ||
    typeof snapshot.type !== 'string' ||
    typeof snapshot.prompt !== 'string'
  )
    return null;
  const content = recordOf(snapshot.content);
  const items = itemsOf(content?.options ?? content?.tokens);
  // Matching has no answer key: the pairs themselves are the answer.
  const pairs = (Array.isArray(content?.pairs) ? content.pairs : []).flatMap(
    (raw) => {
      const pair = recordOf(raw);
      return typeof pair?.left === 'string' && typeof pair.right === 'string'
        ? [`${pair.left} = ${pair.right}`]
        : [];
    },
  );
  return {
    source: 'exercise',
    type: snapshot.type,
    content: snapshot.prompt,
    ...(items.length === 0 ? {} : { options: items.map(({ text }) => text) }),
    learnerAnswer: answerText(answer, items),
    correctAnswer:
      pairs.length > 0
        ? pairs.join('; ')
        : answerText(snapshot.authoritativeAnswer, items),
    ...optional(
      'explanation',
      typeof snapshot.explanation === 'string' ? snapshot.explanation : null,
    ),
    ...(isCorrect === null ? {} : { isCorrect }),
    hasUnseenMedia: recordOf(snapshot.media) !== null,
  };
}

/** `exam_question`: an attempt of the caller that is over, and one of its questions. */
export async function loadExamQuestion(
  prisma: PrismaService,
  userId: number,
  context: { attemptId: number; questionKey: string },
  now: Date,
): Promise<RagQuestion> {
  // Another learner's attempt answers exactly like a missing one.
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: context.attemptId, userId },
    select: {
      status: true,
      expiresAt: true,
      snapshot: { select: { payload: true } },
      answers: {
        where: { snapshotQuestionKey: context.questionKey },
        select: { answer: true },
      },
      result: { select: { detailJson: true } },
    },
  });
  if (attempt === null || attempt.snapshot === null) throw aiContextNotFound();
  // Over: handed in, timed out, or past its time and the save grace (the
  // boundary of the lazy timeout) even though no request marked it yet.
  const over =
    attempt.status === 'submitted' ||
    attempt.status === 'timed_out' ||
    (attempt.status === 'in_progress' &&
      now.getTime() >=
        attempt.expiresAt.getTime() + EXAM_SAVE_GRACE_SECONDS * 1000);
  if (!over) throw aiContextNotAllowed();

  const isCorrect =
    attempt.result === null
      ? undefined
      : readExamResultDetail(attempt.result.detailJson).questions.find(
          ({ key }) => key === context.questionKey,
        )?.isCorrect;
  const question = buildExamQuestion(
    readExamSnapshotPayload(attempt.snapshot.payload),
    context.questionKey,
    attempt.answers[0]?.answer,
    isCorrect,
  );
  if (question === null) throw aiContextNotFound();
  return question;
}

/** `exercise_attempt`: a graded attempt of the caller. */
export async function loadExerciseQuestion(
  prisma: PrismaService,
  userId: number,
  attemptId: number,
): Promise<RagQuestion> {
  const attempt = await prisma.lessonExerciseAttempt.findFirst({
    where: { id: attemptId, userId },
    select: {
      submittedAt: true,
      contentSnapshot: true,
      answer: true,
      isCorrect: true,
    },
  });
  if (attempt === null) throw aiContextNotFound();
  if (attempt.submittedAt === null) throw aiContextNotAllowed();
  const question = buildExerciseQuestion(
    attempt.contentSnapshot,
    attempt.answer,
    attempt.isCorrect,
  );
  if (question === null) throw aiContextNotFound();
  return question;
}
