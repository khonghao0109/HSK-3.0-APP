import { isLevel, isRecord } from '../retrieval/retrieve-request';

export type ChatMode = 'assistant' | 'roleplay' | 'explain' | 'coach';
export type ChatTurn = { role: 'user' | 'model'; text: string };
/** A dictionary entry the backend matched exactly (chat-spec §3.1). */
export type ChatSource = { key: string; title: string; text: string };

/** The question of an "Hỏi AI" turn, as the backend froze it (`RagQuestion`). */
export type ChatQuestion = {
  source: 'exam' | 'exercise';
  type: string;
  skill?: string;
  sectionTitle?: string;
  sectionInstruction?: string;
  groupTitle?: string;
  groupInstruction?: string;
  passage?: string;
  content: string;
  options?: string[];
  learnerAnswer: string | null;
  correctAnswer: string | null;
  explanation?: string;
  isCorrect?: boolean;
  hasUnseenMedia: boolean;
};

/** chat-spec §7: de-identified learning figures; every key is an allowlist entry. */
export type ChatSummary = {
  currentLevel: string;
  targetLevel: string | null;
  lessons: {
    completed: number;
    inProgress: number;
    daysSinceLastActivity: number | null;
  };
  exams: {
    level: string;
    daysAgo: number;
    skills: { skill: string; score: number }[];
  }[];
  review: { dueToday: number; frequentLapses: string[] };
  weakSkills: string[];
  suggestedActions: {
    id: string;
    label: string;
    target: { type: (typeof ACTION_TARGET_TYPES)[number] };
  }[];
};
const ACTION_TARGET_TYPES = ['review', 'exam', 'lesson'] as const;

/** chat-spec §6.2 `RagRequest`, validated. No identity (ADR-010 §3). */
export type ChatRequest = {
  turnId: string;
  mode: ChatMode;
  level: string;
  message: string;
  history: ChatTurn[];
  scenario?: string;
  question?: ChatQuestion;
  summary?: ChatSummary;
  extraSources: ChatSource[];
};

/**
 * The backend masks e-mail addresses and phone numbers before it sends, after
 * it checked its own lengths, and `[email]` (7 characters) can stand for an
 * address of 5 (`a@b.c`): a masked text is at most 7/5 of the original.
 */
const MASK_GROWTH = 7 / 5;
/**
 * Gateway limit 1000 (chat-spec §4), masked. In code points, as the gateway's
 * `@Length` counts: a surrogate pair is one character there.
 */
const MAX_MESSAGE_CODE_POINTS = 1000 * MASK_GROWTH;
/** Gateway limit 200 (chat-spec §6.1), masked; code points for the same reason. */
const MAX_SCENARIO_CODE_POINTS = 200 * MASK_GROWTH;
const MAX_HISTORY_ITEMS = 6;
/**
 * In UTF-16 units, as every cap below: the backend cuts each history text to
 * 2000 units before it sends it. The JSON parser bounds the sum of the caps:
 * Nest's default limit is 100 kB (102,400 bytes) and a larger body is a 413.
 * The largest valid body is a coach turn with extraSources and every cap of
 * this file at its top: 102,368 bytes, 32 under the limit. A cap in units
 * costs at most three bytes a unit (a pair is four bytes for two units); the
 * message, capped in code points, costs four bytes each (5,600). Six history
 * texts are 36,000 of those bytes. Raising any cap needs this sum redone.
 * Not in the sum: a control character or a lone surrogate is six bytes in
 * JSON, so a body full of them can pass the caps and still get the 413.
 */
const MAX_HISTORY_TEXT_CHARS = 2000;
/**
 * `RAG_QUESTION_MAX_CHARS` of the backend, which measures the masked question
 * as JSON; parsing and serializing again gives the same length, so no slack.
 */
const MAX_QUESTION_JSON_CHARS = 6000;
/** Bounds of the §7 lists; the backend sends 3 exams, 5 lapses and 1 action. */
const MAX_SUMMARY_ITEMS = 10;
const MAX_LAPSES = 20;
const MAX_SHORT_TEXT_CHARS = 40;
const MAX_LABEL_CHARS = 200;
const MAX_EXTRA_SOURCES = 5;
const MAX_SOURCE_KEY_CHARS = 32;
/** One chunk of the ingest (`DEFAULT_MAX_CHUNK_CHARS`). */
const MAX_SOURCE_TEXT_CHARS = 2000;

type Check = (value: unknown) => boolean;
type Shape = Record<string, Check>;

/** An object with these keys only: `required` all accepted, `optional` when present. */
function hasShape(
  value: unknown,
  required: Shape,
  optional: Shape = {},
): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    Object.keys(value).every(
      (key) => Object.hasOwn(required, key) || Object.hasOwn(optional, key),
    ) &&
    Object.entries(required).every(([key, accept]) => accept(value[key])) &&
    Object.entries(optional).every(
      ([key, accept]) => value[key] === undefined || accept(value[key]),
    )
  );
}

const isString: Check = (value) => typeof value === 'string';
const isBoolean: Check = (value) => typeof value === 'boolean';
const isCount: Check = (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const text =
  (max: number): Check =>
  (value) =>
    typeof value === 'string' && value.length >= 1 && value.length <= max;
/** As `text`, counting code points: a surrogate pair is one character. */
const codePoints =
  (max: number): Check =>
  (value) =>
    // A text over 2 × max units is too long whatever it holds: not spread.
    text(2 * max)(value) && [...String(value)].length <= max;
const matching =
  (pattern: RegExp, max: number): Check =>
  (value) =>
    typeof value === 'string' && value.length <= max && pattern.test(value);
const orNull =
  (accept: Check): Check =>
  (value) =>
    value === null || accept(value);
const listOf =
  (accept: Check, max = Infinity): Check =>
  (value) =>
    Array.isArray(value) && value.length <= max && value.every(accept);
const oneOf =
  (...values: string[]): Check =>
  (value) =>
    values.some((allowed) => allowed === value);

const isTurn: Check = (value) =>
  hasShape(value, {
    role: oneOf('user', 'model'),
    text: text(MAX_HISTORY_TEXT_CHARS),
  });

const isQuestion = (value: unknown): value is ChatQuestion =>
  hasShape(
    value,
    {
      source: oneOf('exam', 'exercise'),
      type: isString,
      content: isString,
      learnerAnswer: orNull(isString),
      correctAnswer: orNull(isString),
      hasUnseenMedia: isBoolean,
    },
    {
      skill: isString,
      sectionTitle: isString,
      sectionInstruction: isString,
      groupTitle: isString,
      groupInstruction: isString,
      passage: isString,
      options: listOf(isString),
      explanation: isString,
      isCorrect: isBoolean,
    },
  ) && JSON.stringify(value).length <= MAX_QUESTION_JSON_CHARS;

const shortText = text(MAX_SHORT_TEXT_CHARS);
const isSummary = (value: unknown): value is ChatSummary =>
  hasShape(value, {
    currentLevel: isLevel,
    targetLevel: orNull(isLevel),
    lessons: (lessons) =>
      hasShape(lessons, {
        completed: isCount,
        inProgress: isCount,
        daysSinceLastActivity: orNull(isCount),
      }),
    exams: listOf(
      (exam) =>
        hasShape(exam, {
          level: isLevel,
          daysAgo: isCount,
          skills: listOf(
            (skill) => hasShape(skill, { skill: shortText, score: isCount }),
            MAX_SUMMARY_ITEMS,
          ),
        }),
      MAX_SUMMARY_ITEMS,
    ),
    review: (review) =>
      hasShape(review, {
        dueToday: isCount,
        frequentLapses: listOf(shortText, MAX_LAPSES),
      }),
    weakSkills: listOf(shortText, MAX_SUMMARY_ITEMS),
    suggestedActions: listOf(
      (action) =>
        hasShape(action, {
          id: matching(/^[A-Za-z0-9_-]+$/, MAX_SOURCE_KEY_CHARS),
          label: text(MAX_LABEL_CHARS),
          // The backend still produces 'review' only, pinned in
          // backend/src/modules/ai/ai-coach-summary.spec.ts. 'exam' and
          // 'lesson' exist for the evaluation set (eval/questions.json,
          // coach-01..04) and for rules the backend may add (M7.4c6).
          target: (target) =>
            hasShape(target, { type: oneOf(...ACTION_TARGET_TYPES) }),
        }),
      MAX_SUMMARY_ITEMS,
    ),
  });

const isExtraSource: Check = (value) =>
  hasShape(value, {
    key: matching(/^word:\d+$/, MAX_SOURCE_KEY_CHARS),
    title: text(MAX_LABEL_CHARS),
    text: text(MAX_SOURCE_TEXT_CHARS),
  });

/** The field each mode may carry; `explain` and `coach` must carry theirs. */
const MODE_FIELD = {
  assistant: null,
  roleplay: 'scenario',
  explain: 'question',
  coach: 'summary',
} as const;

/**
 * Body of `POST /internal/v1/chat`, checked against an allowlist at every
 * level (ADR-010 §3: nothing that identifies a person reaches rag-api).
 * Returns `null` for anything else; the caller answers without echoing the
 * input. A field of another mode is refused, not ignored: the backend never
 * sends one (`plan` in ai-chat.service.ts, `buildRagRequest`), so it would be
 * a bug that leaks, for example, learning figures into an assistant turn.
 */
export function parseChatBody(body: unknown): ChatRequest | null {
  if (
    !hasShape(
      body,
      {
        turnId: matching(/^[A-Za-z0-9-]+$/, 64),
        mode: oneOf('assistant', 'roleplay', 'explain', 'coach'),
        level: isLevel,
        message: (value) =>
          codePoints(MAX_MESSAGE_CODE_POINTS)(value) &&
          String(value).trim() !== '',
        history: listOf(isTurn, MAX_HISTORY_ITEMS),
      },
      {
        scenario: codePoints(MAX_SCENARIO_CODE_POINTS),
        question: isQuestion,
        summary: isSummary,
        extraSources: listOf(isExtraSource, MAX_EXTRA_SOURCES),
      },
    )
  )
    return null;
  const mode = body.mode as ChatMode;
  const own = MODE_FIELD[mode];
  for (const field of ['scenario', 'question', 'summary'] as const)
    if (body[field] !== undefined && field !== own) return null;
  if (own !== null && own !== 'scenario' && body[own] === undefined)
    return null;
  return {
    turnId: body.turnId as string,
    mode,
    level: body.level as string,
    message: body.message as string,
    history: body.history as ChatTurn[],
    ...(body.scenario === undefined
      ? {}
      : { scenario: body.scenario as string }),
    ...(isQuestion(body.question) ? { question: body.question } : {}),
    ...(isSummary(body.summary) ? { summary: body.summary } : {}),
    extraSources: (body.extraSources ?? []) as ChatSource[],
  };
}
