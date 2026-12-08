import { randomUUID } from 'node:crypto';

import { type AiCoachSummary, pickCoachSummary } from './ai-coach-summary';

/** chat-spec §6.2: what the core backend sends to `rag-api`. No identity. */
export type RagMode = 'assistant' | 'roleplay' | 'explain' | 'coach';
export type RagHistoryItem = { role: 'user' | 'model'; text: string };
export type RagRequest = {
  /** Random, only to join log lines; unrelated to any database id. */
  turnId: string;
  mode: RagMode;
  level: string;
  message: string;
  history: RagHistoryItem[];
  scenario?: string;
  /** Mode `explain`: the question the learner asks about, read by the backend. */
  question?: RagQuestion;
  /** Mode `coach` only (chat-spec §7). */
  summary?: AiCoachSummary;
  /** Modes `assistant` and `explain`; absent when the lookup found nothing. */
  extraSources?: RagExtraSource[];
};

/** A dictionary entry the learner's message names exactly (chat-spec §3.1). */
export type RagExtraSource = { key: string; title: string; text: string };
/** What rag-api accepts (`chat-request.ts`): more or longer is a 400 there. */
const RAG_EXTRA_SOURCES = 5;
const RAG_SOURCE_TITLE_MAX_CHARS = 200;
const RAG_SOURCE_TEXT_MAX_CHARS = 2000;
const WORD_KEY = /^word:\d{1,10}$/u;

/**
 * The frozen question of an "Hỏi AI" turn, in words: no id of a question,
 * attempt, test or media file, and no title that names the exam.
 */
export type RagQuestion = {
  source: 'exam' | 'exercise';
  type: string;
  skill?: string;
  sectionTitle?: string;
  sectionInstruction?: string;
  groupTitle?: string;
  groupInstruction?: string;
  /** The text the group of questions is about. */
  passage?: string;
  content: string;
  options?: string[];
  learnerAnswer: string | null;
  correctAnswer: string | null;
  explanation?: string;
  /** Absent while the attempt is not graded. */
  isCorrect?: boolean;
  /** The question has audio or an image the model does not get. */
  hasUnseenMedia: boolean;
};

/**
 * shortcut: a fixed size for the serialized question. Options that do not fit
 * beside the question and its answers are dropped whole, before any cut (half
 * a list of options would mislead the model; both answers are sent in words
 * anyway); then the passage is cut first, so a long reading passage loses its
 * end, and a text cut to nothing is left out. Upgrade to a token budget shared
 * with the history when M7.4c6 measures real prompts.
 */
export const RAG_QUESTION_MAX_CHARS = 6000;
/**
 * rag-api refuses a longer history text (its whole body must fit its 100 kB
 * JSON limit), and one refused text would fail every later turn of the
 * conversation. The start of a long answer is kept, cut after masking.
 */
export const RAG_HISTORY_TEXT_MAX_CHARS = 2000;

// The text itself is never normalized (it would rewrite the learner's Chinese
// punctuation), so the patterns know the full-width spellings instead.
// Letters of any alphabet; Chinese stays out of the name and, when the domain
// can be read without it, out of the domain: "…是a@b.cn吗" keeps its sentence.
// shortcut: an address whose name is written in Han characters is not masked,
// upgrade if a provider ever hands such addresses out.
// shortcut: "a @ b.com", "a(at)b.com" and "wang@例子。中国" are not masked, and
// text glued to the address goes with it ("…com.Cảm ơn" loses "Cảm"), upgrade
// if learners turn out to write addresses that way.
const LOCAL = String.raw`(?!\p{Script=Han})[\p{L}\p{M}\p{N}._%+-]`;
const WORD = String.raw`(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}-])+`;
const ANY_WORD = String.raw`[\p{L}\p{M}\p{N}-]+`;
// The name starts where it really starts: without the look-behind one long
// unbroken token is scanned again from every character (seconds for 32 kB).
const EMAIL = new RegExp(
  `(?<!${LOCAL})(?:${LOCAL})+[@＠﹫]` +
    `(?:${WORD}(?:[.．。]${WORD})+|${ANY_WORD}(?:[.．]${ANY_WORD})+)`,
  'gu',
);
// A candidate: nine digits or more, ASCII or full-width, in groups up to three
// separator characters apart (the ASCII ones and what a Chinese keyboard types).
// shortcut: digits joined by , * · : are no candidate (lists, maths, times),
// upgrade if phone numbers written that way show up. `maskNumber` decides: dates and amounts are study
// content, phone and card numbers are not.
const DIGIT = '[0-9０-９]';
const PHONE = new RegExp(
  String.raw`(?<!${DIGIT})[+＋(（]?${DIGIT}(?:[\s.\-()/_–—‐‑－．（）／]{0,3}${DIGIT}){8,}`,
  'gu',
);
// 2026-12-07 (any dash of PHONE) and 07/12/2026, 07-12-2026, 07.12.2026, read
// after the digits are made ASCII; also the 01/12 of the range "01/12 -
// 07/12/2026". The year starts with 1 or 2, the month is 1-12 and the day
// 1-31, so "0912-34-56" and "2242-12-34" of a phone number are no dates.
const YEAR = String.raw`[12]\d{3}`;
const MONTH = '(?:0?[1-9]|1[0-2])';
const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`;
const DASH = '[-–—‐‑－]';
const DATE = new RegExp(
  String.raw`(?<!\d)(?:${YEAR}${DASH}${MONTH}${DASH}${DAY}|${DAY}(?:/${MONTH}/|\.${MONTH}\.|${DASH}${MONTH}${DASH})${YEAR}|${DAY}/${MONTH}(?= ?${DASH} ?${DAY}/${MONTH}/${YEAR}))(?!\d)`,
  'gu',
);
// 1.500.000, also several: "1.500.000 - 2.000.000", "99.000-120.000".
// shortcut: "912.345.678" reads as an amount and stays, upgrade if phone
// numbers written with dots and without the leading 0 show up.
const ONE_AMOUNT = String.raw`[1-9]\d{0,2}(?:\.\d{3}){1,4}`;
const AMOUNT = new RegExp(
  `^${ONE_AMOUNT}(?:(?: ?[-–] ?| )${ONE_AMOUNT})*$`,
  'u',
);

function maskNumber(candidate: string): string {
  const ascii = candidate
    .replace(/[０-９]/gu, (digit) => String(digit.charCodeAt(0) - 0xff10))
    .replace('＋', '+')
    .replace('（', '(');
  // Dates with at most two more digits on each side (a list number before, an
  // hour after) stay whole. Three digits or more on one side, or any digit
  // between two dates, are a number wearing one ("024 2242-12-30",
  // "138-1990-03-07"): masked whole.
  // shortcut: a real date beside a number is masked with it ("trang 100
  // 2026-12-07", "2026-12-07 0912345678"), upgrade if learners complain;
  // masking too much is the safe side.
  const aroundDates = ascii.split(DATE);
  if (aroundDates.length > 1)
    return aroundDates.some((part, index) => {
      const outer = index === 0 || index === aroundDates.length - 1;
      return part.replace(/\D/gu, '').length > (outer ? 2 : 0);
    })
      ? '[phone]'
      : candidate;
  // "3.14159265", "0.123456789", "1234567.89": a decimal, not a number to call.
  if (/^(?:0|[1-9]\d{0,7})\.\d+$/u.test(ascii)) return candidate;
  const groups = [...ascii.matchAll(/\d+/gu)];
  // One long run is a number of its own, whatever stands next to it.
  if (groups.some(([group]) => group.length >= 9)) return '[phone]';
  // 84.912.345.678 is a Vietnamese number with its country code, not an amount.
  if (/^8[46]\D{0,3}\d{3}\D{0,3}\d{3}\D{0,3}\d{3,4}$/u.test(ascii))
    return '[phone]';
  if (AMOUNT.test(ascii)) return candidate;
  // Counting from 0 or 1 stays: "0 1 2 3 4 5 6 7 8 9", "1 2 3 4 5 6 7 8 9 10".
  const start = Number(groups[0][0]);
  if (
    start <= 1 &&
    groups.every(([group], index) => Number(group) === start + index)
  )
    return candidate;
  let digitsLeft = groups.reduce((sum, [group]) => sum + group.length, 0);
  // A number read out digit by digit ("1 3 8 0 0 1 3 8 0 0 0", "138 0 0 …",
  // "13 80 0 …"): eleven digits or more, seven of them standing alone.
  // shortcut: other rows of single digits this long are masked too (a
  // countdown, the digits of pi), upgrade if learners complain.
  if (
    digitsLeft >= 11 &&
    groups.filter(([group]) => group.length === 1).length >= 7
  )
    return '[phone]';
  // A number starts at a group with a leading 0 or the country code 84/86 (or
  // at "+", "(028"), or at the first group of three digits or more when all from
  // there on looks like one number: 9 to 19 digits, groups of three or more (the last
  // may be shorter), one character or " - " between them. What stands before
  // it stays: "lớp 3 0912…", "1. 138 0013 8000"; not "1 2 3 4 5 6 7 8 9 10".
  // shortcut: number lists are masked too ("2024 2025 2026", "1 500 000 000"
  // keeps its 1), upgrade with a checksum test if learners complain; masking
  // too much is the safe side.
  // shortcut: "số 1 2 0912345678" loses its "1 2" and an 18-digit ID keeps
  // its final X, upgrade if such spellings show up.
  const first = groups.findIndex(([group]) => group.length >= 3);
  for (const [index, match] of groups.entries()) {
    const [group] = match;
    const opens =
      group.startsWith('0') ||
      group === '84' ||
      group === '86' ||
      (index === 0 && /^(?:\+|\(\d\d)/u.test(ascii));
    const grouped =
      index === first &&
      digitsLeft <= 19 &&
      groups.slice(index, -1).every(([other]) => other.length >= 3) &&
      ascii
        .slice(match.index)
        .split(/\d+/u)
        .slice(1, -1)
        .every((between) => between.length === 1 || between === ' - ');
    // Whatever follows (an expiry date and a CVV, a second number): a Chinese
    // mobile written 3-4-4, or a card number, four groups of four starting
    // with 3-6.
    // shortcut: cards outside the 3-6 prefix followed by an expiry ("9704 …
    // 12/27", Amex 4-6-5) are not caught here, upgrade with a Luhn test.
    // shortcut: a list of such numbers is masked too ("3000 3500 4000 4500
    // 5000"), upgrade with a Luhn test if learners complain.
    const shaped =
      /^(?:1[3-9]\d\D\d{4}\D\d{4}|[3-6]\d{3}(?:\D\d{4}){3})(?!\d)/u.test(
        ascii.slice(match.index),
      );
    if (digitsLeft >= 9 && (opens || grouped || shaped))
      return `${index === 0 ? '' : candidate.slice(0, match.index)}[phone]`;
    digitsLeft -= group.length;
  }
  return candidate;
}

/** A mitigation, not a guarantee (ADR-010 §6): learners type free text. */
export function maskPersonalData(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, maskNumber);
}

const QUESTION_TEXTS = [
  'skill',
  'sectionTitle',
  'sectionInstruction',
  'groupTitle',
  'groupInstruction',
  'passage',
  'explanation',
] as const;
/**
 * What is shortened, in this order, when a question is too long.
 * `content` and the two answers are never cut: without them there is nothing
 * to explain.
 */
const QUESTION_CUT_ORDER = [
  'passage',
  'explanation',
  'groupInstruction',
  'sectionInstruction',
  'groupTitle',
  'sectionTitle',
] as const;

/** Never ends on half of a surrogate pair: JSON writes that as six characters. */
export function cutTo(text: string, length: number): string {
  const end = Math.max(0, length);
  const last = text.charCodeAt(end - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end);
}

/**
 * The allowlist of a question: every key copied by name, every text masked.
 * `null` when the question itself and its answers are over the size limit.
 */
export function fitRagQuestion(question: RagQuestion): RagQuestion | null {
  const mask = (text: string | null) =>
    text === null ? null : maskPersonalData(text);
  const picked: RagQuestion = {
    source: question.source,
    type: maskPersonalData(question.type),
    content: maskPersonalData(question.content),
    ...(question.options === undefined
      ? {}
      : { options: question.options.map(maskPersonalData) }),
    learnerAnswer: mask(question.learnerAnswer),
    correctAnswer: mask(question.correctAnswer),
    ...(question.isCorrect === undefined
      ? {}
      : { isCorrect: question.isCorrect }),
    hasUnseenMedia: question.hasUnseenMedia,
  };
  for (const key of QUESTION_TEXTS) {
    const text = question[key];
    if (text !== undefined) picked[key] = maskPersonalData(text);
  }

  // After masking: a mask can be longer than what it hides.
  const excess = () => JSON.stringify(picked).length - RAG_QUESTION_MAX_CHARS;
  // What no cut can shorten. Options that do not fit there go first, so the
  // cuts below are not spent on making room for them.
  const uncuttable = () => {
    const rest: Partial<RagQuestion> = { ...picked };
    for (const key of QUESTION_CUT_ORDER) delete rest[key];
    return JSON.stringify(rest).length > RAG_QUESTION_MAX_CHARS;
  };
  if (uncuttable()) delete picked.options;
  if (uncuttable()) return null;
  for (const key of QUESTION_CUT_ORDER) {
    const text = picked[key];
    if (excess() <= 0 || text === undefined) continue;
    // The longest start that fits, measured as JSON: a quote or a newline is
    // two characters there, so counting characters would cut too much.
    let fits = 0;
    let over = text.length;
    while (fits < over) {
      const middle = Math.ceil((fits + over) / 2);
      picked[key] = cutTo(text, middle);
      if (excess() > 0) over = middle - 1;
      else fits = middle;
    }
    const kept = cutTo(text, fits);
    if (kept === '') delete picked[key];
    else picked[key] = kept;
  }
  return picked;
}

/**
 * The ONE place an outgoing chat payload is built (chat-spec §6.2): keys are
 * copied from an allowlist and every learner-typed text is masked here, so no
 * caller can forward a field or an unmasked text by accident.
 */
export function buildRagRequest(input: {
  mode: RagMode;
  level: string;
  message: string;
  history: readonly RagHistoryItem[];
  scenario?: string;
  question?: RagQuestion;
  summary?: AiCoachSummary;
  extraSources?: readonly RagExtraSource[];
}): RagRequest {
  const question =
    input.question === undefined ? undefined : fitRagQuestion(input.question);
  // The gateway refuses such a context before it reserves anything (§6.1).
  if (question === null) throw new Error('The question does not fit.');
  // Published dictionary content, so not masked: a number in it is no phone.
  const extraSources =
    input.mode === 'assistant' || input.mode === 'explain'
      ? (input.extraSources ?? [])
          .map(({ key, title, text }) => ({
            key,
            title: cutTo(title, RAG_SOURCE_TITLE_MAX_CHARS),
            text: cutTo(text, RAG_SOURCE_TEXT_MAX_CHARS),
          }))
          .filter(
            ({ key, title, text }) =>
              WORD_KEY.test(key) && title !== '' && text !== '',
          )
          .slice(0, RAG_EXTRA_SOURCES)
      : [];
  return {
    turnId: randomUUID(),
    mode: input.mode,
    level: input.level,
    message: maskPersonalData(input.message),
    history: input.history.map(({ role, text }) => ({
      role,
      text: cutTo(maskPersonalData(text), RAG_HISTORY_TEXT_MAX_CHARS),
    })),
    ...(input.scenario === undefined
      ? {}
      : { scenario: maskPersonalData(input.scenario) }),
    ...(question === undefined ? {} : { question }),
    // §7: figures leave only on a coach turn, and only the allowlisted keys.
    ...(input.mode !== 'coach' || input.summary === undefined
      ? {}
      : { summary: pickCoachSummary(input.summary) }),
    ...(extraSources.length === 0 ? {} : { extraSources }),
  };
}
