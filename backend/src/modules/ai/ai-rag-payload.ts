import { randomUUID } from 'node:crypto';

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
};

// The text itself is never normalized (it would rewrite the learner's Chinese
// punctuation), so the patterns know the full-width spellings instead.
// Letters of any alphabet; Chinese stays out of the name and, when the domain
// can be read without it, out of the domain: "…是a@b.cn吗" keeps its sentence.
// shortcut: an address whose name is written in Han characters is not masked,
// upgrade if a provider ever hands such addresses out.
const WORD = String.raw`(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}-])+`;
const ANY_WORD = String.raw`[\p{L}\p{M}\p{N}-]+`;
const EMAIL = new RegExp(
  String.raw`(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}._%+-])+[@＠﹫]` +
    `(?:${WORD}(?:\\.${WORD})+|${ANY_WORD}(?:\\.${ANY_WORD})+)`,
  'gu',
);
// A candidate: nine digits or more, ASCII or full-width, in groups up to three
// separator characters apart. `maskNumber` decides: dates and amounts are study
// content, phone and card numbers are not.
const DIGIT = '[0-9０-９]';
const PHONE = new RegExp(
  String.raw`(?<!${DIGIT})[+＋(（]?${DIGIT}(?:[\s.\-()/_–]{0,3}${DIGIT}){8,}`,
  'gu',
);
// 2026-12-07 and 07/12/2026. The year starts with 1 or 2, so "0912-34-56" of a
// phone number is not a date.
const YEAR = `[12１２]${DIGIT}{3}`;
const DATE = new RegExp(
  `((?<!${DIGIT})(?:${YEAR}-${DIGIT}{1,2}-${DIGIT}{1,2}|` +
    `${DIGIT}{1,2}/${DIGIT}{1,2}/${YEAR})(?!${DIGIT}))`,
  'u',
);
// 1.500.000, also as a range "1.500.000 - 2.000.000".
// shortcut: "912.345.678" reads as an amount and stays, upgrade if phone
// numbers written with dots and without the leading 0 show up.
const AMOUNT =
  /^[1-9]\d{0,2}(?:\.\d{3}){1,3}(?: - [1-9]\d{0,2}(?:\.\d{3}){1,3})*$/u;

function maskNumber(candidate: string): string {
  // Dates stay; what stands around them is looked at on its own.
  const parts = candidate.split(DATE);
  if (parts.length > 1)
    return parts
      .map((part, index) =>
        index % 2 === 1 ? part : part.replace(PHONE, maskNumber),
      )
      .join('');

  const ascii = candidate
    .replace(/[０-９]/gu, (digit) => String(digit.charCodeAt(0) - 0xff10))
    .replace('＋', '+')
    .replace('（', '(');
  // "3.14159265", "0.123456789": a decimal, not a number to call.
  if (/^\d{1,2}\.\d+$/u.test(ascii)) return candidate;
  const groups = [...ascii.matchAll(/\d+/gu)];
  // One long run is a number of its own, whatever stands next to it.
  if (groups.some(([group]) => group.length >= 9)) return '[phone]';
  // 84.912.345.678 is a Vietnamese number with its country code, not an amount.
  if (/^8[46]\D{0,3}\d{3}\D{0,3}\d{3}\D{0,3}\d{3,4}$/u.test(ascii))
    return '[phone]';
  if (AMOUNT.test(ascii)) return candidate;
  // A phone number starts at a group with a leading 0 or the country code 84/86
  // (or at "+", "("), however many loose numbers stand before it: "lớp 3 0912…".
  let digitsLeft = groups.reduce((sum, [group]) => sum + group.length, 0);
  for (const [index, match] of groups.entries()) {
    const [group] = match;
    const opens =
      group.startsWith('0') ||
      group === '84' ||
      group === '86' ||
      (index === 0 && /^[+(]/u.test(ascii));
    if (opens && digitsLeft >= 9)
      return index === 0
        ? '[phone]'
        : `${candidate.slice(0, match.index)}[phone]`;
    digitsLeft -= group.length;
  }
  // 138-0013-8000, 4111 1111 1111 1111; not "1 2 3 4 5 6 7 8 9 10".
  // shortcut: "năm 2024 2025 2026" is masked too (it looks like a card number),
  // upgrade with a checksum test if learners complain; masking too much is the
  // safe side.
  const digits = groups.reduce((sum, [group]) => sum + group.length, 0);
  const separators = ascii.split(/\d+/u).slice(1, -1);
  return digits <= 19 &&
    groups.every(([group]) => group.length >= 3) &&
    separators.every((between) => between.length === 1 || between === ' - ')
    ? '[phone]'
    : candidate;
}

/** A mitigation, not a guarantee (ADR-010 §6): learners type free text. */
export function maskPersonalData(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, maskNumber);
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
}): RagRequest {
  return {
    turnId: randomUUID(),
    mode: input.mode,
    level: input.level,
    message: maskPersonalData(input.message),
    history: input.history.map(({ role, text }) => ({
      role,
      text: maskPersonalData(text),
    })),
    ...(input.scenario === undefined
      ? {}
      : { scenario: maskPersonalData(input.scenario) }),
  };
}
