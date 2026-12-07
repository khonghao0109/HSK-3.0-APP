/**
 * A.9d mock exam, the learner routes (M7.7c Pha E, review and history Pha F; docs/api/api.md A.9d).
 * Unknown keys are dropped, missing or wrong ones fail. R11: a body read while the exam is open
 * (attempt view, answer save, version conflict, submit, media grants) fails as a whole when it
 * carries answer-key material anywhere. Only the review of a finished attempt may carry it.
 */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';
import { carriesForbiddenKey } from './placement-contract';

type Schemas = components['schemas'];

/** Not the placement list: `levelCode`, `score` and `correctCount` are legitimate exam fields. */
export const EXAM_FORBIDDEN_KEYS: readonly string[] = [
  'correctAnswer',
  'explanation',
  'acceptedTexts',
  'caseSensitive',
  'tokenIds',
  'optionId',
  'isCorrect',
  'contentHash',
  'questionId',
  'questionVersion',
];

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const instant = z.iso.datetime();
const skill = z.enum(['listening', 'reading', 'writing', 'speaking']);
const attemptStatus = z.enum(['in_progress', 'submitted', 'timed_out', 'invalidated']);

/** `GET /exam/tests`: one page; `duration` is minutes for the whole test. */
const listItem = z.object({
  testId: id,
  title: z.string(),
  levelCode: z.string(),
  duration: count,
  questionCount: count,
  skills: z.array(skill),
  status: z.enum(['not_started', 'in_progress', 'done']),
  activeAttempt: z.object({ attemptId: id, expiresAt: instant }).nullable(),
  latestAttempt: z
    .object({
      attemptId: id,
      status: z.enum(['submitted', 'timed_out']),
      score: count.nullable(),
      maxScore: count.nullable(),
      submittedAt: instant,
      resultAvailable: z.boolean(),
    })
    .nullable(),
});
const pagination = z.object({ page: id, limit: id, total: count, totalPages: count });
const listEnvelope = z.object({ success: z.literal(true), data: z.array(listItem), meta: z.object({ pagination }) });

/** `GET /exam/tests/:testId`. */
const intro = z.object({
  id,
  title: z.string(),
  instruction: z.string().nullable(),
  levelCode: z.string(),
  durationMinutes: count,
  questionCount: count,
  sectionCount: count,
  maxScore: count,
  passScore: count.nullable(),
  sections: z.array(z.object({ orderIndex: z.number().int(), title: z.string(), skill, questionCount: count, maxScore: count })),
  activeAttempt: z.object({ id, startedAt: instant, expiresAt: instant, answeredCount: count, questionCount: count }).nullable(),
});

// No URL here: the bytes come through `media-grants`. `durationMs` is seconds in older attempts
// (api.md A.9d), so the length of a file is read from the player, never from this field.
const media = z.object({
  mediaId: id,
  kind: z.enum(['audio', 'image', 'pdf', 'video']),
  mimeType: z.string().nullable(),
  durationMs: count.nullable(),
  altText: z.string().min(1).optional(),
});
const option = z.object({ id: z.string(), text: z.string() });
const question = z.object({
  key: z.string().min(1),
  orderIndex: z.number().int(),
  // Only mcq, true_false, fill_blank and arrange_sentence can be answered in an exam.
  type: z.enum(['mcq', 'listening', 'reading', 'writing', 'speaking', 'true_false', 'fill_blank', 'arrange_sentence']),
  skill,
  content: z.string(),
  answers: z.object({ options: z.array(option).optional(), tokens: z.array(option).optional() }),
  audio: media.nullable(),
  image: media.nullable(),
});
// `group.content` is arbitrary JSON the web does not render either: left out, so it is dropped.
const group = z.object({
  key: z.string().min(1),
  orderIndex: z.number().int(),
  title: z.string().nullable(),
  instruction: z.string().nullable(),
  audio: media.nullable(),
  image: media.nullable(),
  questions: z.array(question),
});
const section = z.object({
  key: z.string().min(1),
  orderIndex: z.number().int(),
  title: z.string(),
  instruction: z.string().nullable(),
  skill,
  /** Q387: one file for the whole Listening section, played from the attempt's `startedAt`. */
  audio: media.optional(),
  groups: z.array(group),
});

const answer = z.union([
  z.strictObject({ choice: z.string().min(1) }),
  z.strictObject({ value: z.boolean() }),
  z.strictObject({ text: z.string() }),
  z.strictObject({ order: z.array(z.string().min(1)) }),
]);
const answerRow = z.object({
  questionKey: z.string().regex(/^q[1-9]\d{0,8}$/),
  answer: answer.nullable(),
  isFlagged: z.boolean(),
  /** Sent back as `expectedVersion` by the next save of this question. */
  version: id,
  answeredAt: instant.nullable(),
  lastSavedAt: instant,
});
/** Deadlines follow `remainingSeconds`; `serverNow` - `startedAt` is only the Listening position. */
const clock = { serverNow: instant, remainingSeconds: count };

/** `POST /exam/tests/:testId/attempts` and `GET /exam/attempts/:attemptId`. */
const attempt = z.object({
  id,
  testId: id,
  status: attemptStatus,
  startedAt: instant,
  expiresAt: instant,
  ...clock,
  maxScore: count,
  questionCount: count,
  test: z.object({ title: z.string(), instruction: z.string().nullable(), levelCode: z.string(), durationMinutes: count, passScore: count.nullable() }),
  sections: z.array(section),
  answers: z.array(answerRow),
});
const answerSave = answerRow.extend(clock);
const conflict = z.object({ success: z.literal(false), error: z.object({ details: z.object({ current: answerRow.nullable() }) }) });

const submit = z.object({
  id,
  status: z.literal('submitted'),
  submittedAt: instant,
  serverNow: instant,
  answeredCount: count,
  unansweredCount: count,
  flaggedCount: count,
  replayed: z.boolean(),
});

/** `url` is relative; the caller puts the API origin in front (as lesson audio does). */
const grants = z.object({
  grants: z.array(z.object({ mediaId: id, kind: media.shape.kind, url: z.string().regex(/^\/api\/v1\/media\/\d+\/content\?/), expiresAt: instant })),
  unavailable: z.array(id),
});

const result = z.object({
  attemptId: id,
  testId: id,
  status: z.enum(['submitted', 'timed_out']),
  testTitle: z.string(),
  startedAt: instant,
  submittedAt: instant,
  score: count,
  maxScore: count,
  passScore: count.nullable(),
  /** null: the test has no pass score. */
  passed: z.boolean().nullable(),
  scoringVersion: z.string(),
  gradedAt: instant,
  counts: z.object({ answeredCount: count, correctCount: count, incorrectCount: count, unansweredCount: count }),
  sections: z.array(z.object({ key: z.string(), title: z.string(), skill, questionCount: count, correctCount: count, score: count, maxScore: count })),
  skills: z.array(z.object({ skill, score: count, maxScore: count })),
  weakAreas: z.array(
    z.object({ slug: z.string().min(1), name: z.string().min(1), answered: count, correct: count, accuracy: z.number().min(0).max(100), level: z.enum(['weak', 'medium']) }),
  ),
});

/** `GET /exam/attempts`: finished attempts, newest first; `score` null until the first result read grades it. */
const historyItem = z.object({
  attemptId: id,
  testId: id,
  testTitle: z.string(),
  levelCode: z.string(),
  status: z.enum(['submitted', 'timed_out']),
  finishedAt: instant,
  score: count.nullable(),
  maxScore: count.nullable(),
  passScore: count.nullable(),
  passed: z.boolean().nullable(),
  skills: result.shape.skills,
});
const historyEnvelope = z.object({ success: z.literal(true), data: z.array(historyItem), meta: z.object({ pagination }) });

const answerObject = z.record(z.string(), z.unknown());
/**
 * `GET /exam/attempts/:attemptId/review`, served only once the attempt is over. The one exam body
 * with the answer key: it never passes `checked()`, and no schema of the room is built from it.
 */
const reviewQuestion = z.object({
  key: answerRow.shape.questionKey,
  orderIndex: id,
  type: question.shape.type,
  skill,
  sectionKey: z.string().regex(/^s[1-9]\d{0,8}$/),
  groupKey: z.string().regex(/^s[1-9]\d{0,8}-g[1-9]\d{0,8}$/),
  content: z.string(),
  answers: question.shape.answers,
  /** null: never answered, or cleared. The shape follows `type` (api.md A.9d); read defensively. */
  learnerAnswer: answerObject.nullable(),
  correctAnswer: answerObject,
  explanation: z.string().nullable(),
  isCorrect: z.boolean(),
  isFlagged: z.boolean(),
  groupMedia: z.object({ audio: media.nullable(), image: media.nullable() }),
  audio: media.nullable(),
  image: media.nullable(),
});
const review = z.object({
  attemptId: id,
  status: z.enum(['submitted', 'timed_out']),
  testTitle: z.string(),
  startedAt: instant,
  submittedAt: instant,
  questions: z.array(reviewQuestion),
});

export type ExamSkill = z.infer<typeof skill>;
export type ExamAttemptStatus = z.infer<typeof attemptStatus>;
export type ExamTestListItem = z.infer<typeof listItem>;
export type ExamPagination = z.infer<typeof pagination>;
export type ExamTestList = { items: ExamTestListItem[]; pagination: ExamPagination };
export type ExamTestIntro = z.infer<typeof intro>;
export type ExamMedia = z.infer<typeof media>;
export type ExamQuestion = z.infer<typeof question>;
export type ExamGroup = z.infer<typeof group>;
export type ExamSection = z.infer<typeof section>;
/** What a save sends for one question; `null` clears it. */
export type ExamAnswer = z.infer<typeof answer>;
export type ExamAnswerRow = z.infer<typeof answerRow>;
export type ExamAttemptView = z.infer<typeof attempt>;
export type ExamAnswerSave = z.infer<typeof answerSave>;
export type ExamSubmit = z.infer<typeof submit>;
export type ExamGrants = z.infer<typeof grants>;
export type ExamResult = z.infer<typeof result>;
export type ExamHistoryItem = z.infer<typeof historyItem>;
export type ExamHistoryPage = { items: ExamHistoryItem[]; pagination: ExamPagination };
export type ExamReviewQuestion = z.infer<typeof reviewQuestion>;
export type ExamReview = z.infer<typeof review>;

// One way where this side is narrower on purpose: no `group.content`, an answer of four known
// shapes (`unknown` in openapi.json), a submit that is always `submitted`.
const contractMatchesOpenApi: [
  Assignable<ExamTestListItem, Schemas['ExamTestListItemDto']>,
  Assignable<Schemas['ExamTestListItemDto'], ExamTestListItem>,
  Assignable<ExamTestIntro, Schemas['ExamTestIntroDto']>,
  Assignable<Schemas['ExamTestIntroDto'], ExamTestIntro>,
  Assignable<Schemas['ExamAttemptViewDto'], Omit<ExamAttemptView, 'answers'>>,
  Assignable<ExamAnswerRow, Schemas['ExamAnswerViewDto']>,
  Assignable<ExamAnswerSave, Schemas['ExamAnswerSaveViewDto']>,
  Assignable<ExamSubmit, Schemas['ExamSubmitViewDto']>,
  Assignable<ExamGrants, Schemas['ExamMediaGrantsDto']>,
  Assignable<Schemas['ExamMediaGrantsDto'], ExamGrants>,
  Assignable<ExamResult, Schemas['ExamResultViewDto']>,
  Assignable<Schemas['ExamResultViewDto'], ExamResult>,
  Assignable<ExamHistoryItem, Schemas['ExamHistoryItemDto']>,
  Assignable<Schemas['ExamHistoryItemDto'], ExamHistoryItem>,
  Assignable<ExamReview, Schemas['ExamReviewViewDto']>,
  Assignable<Schemas['ExamReviewViewDto'], ExamReview>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

/** The body, unless it carries a forbidden key; `requestJson` turns the throw into a ContractError. */
function checked(body: unknown): unknown {
  if (carriesForbiddenKey(body, EXAM_FORBIDDEN_KEYS)) throw new Error('exam response carries a forbidden key');
  return body;
}

export function parseExamTests(body: unknown): ExamTestList {
  const page = listEnvelope.parse(body);
  return { items: page.data, pagination: page.meta.pagination };
}
/** The intro with the server time of its reply (`meta.timestamp`): what the resume card counts from. */
export function parseExamTestAt(body: unknown) {
  const reply = successEnvelope(intro).parse(body);
  return { intro: reply.data, at: instant.parse(reply.meta.timestamp) };
}
export const parseExamAttempt = (body: unknown) => successEnvelope(attempt).parse(checked(body)).data;
export const parseExamAnswerSave = (body: unknown) => successEnvelope(answerSave).parse(checked(body)).data;
/** The error body of `409 EXAM_ANSWER_VERSION_CONFLICT`: the row that won, null when there is none. */
export const parseExamAnswerConflict = (body: unknown) => conflict.parse(checked(body)).error.details.current;
export const parseExamSubmit = (body: unknown) => successEnvelope(submit).parse(checked(body)).data;
export const parseExamGrants = (body: unknown) => successEnvelope(grants).parse(checked(body)).data;
export const parseExamResult = (body: unknown) => successEnvelope(result).parse(body).data;
export function parseExamAttempts(body: unknown): ExamHistoryPage {
  const page = historyEnvelope.parse(body);
  return { items: page.data, pagination: page.meta.pagination };
}
/** Not through `checked()`: the answer key is what this body is for. */
export const parseExamReview = (body: unknown) => successEnvelope(review).parse(body).data;
