/**
 * What the activity player shows and sends (web frontend learner-lesson/lesson-player-model.ts,
 * M7.7b Pha 2b). The view model is built from the public question only: a past attempt is reduced
 * to `answered`, and content keys the player does not read are dropped.
 */
import { z } from 'zod';

import type { ActivityExercise } from '../api/lesson-content-contract';

export type Choice = { id: string; text: string };
export type MatchingPair = { id: string; left: string; leftReading?: string; right: string };
export type MatchingMove = { leftId: string; rightId: string };

export type PlayerExercise = { id: number; topicId: number | null; prompt: string; answered: boolean } & (
  | { kind: 'mcq'; options: Choice[] }
  | { kind: 'listening'; options: Choice[]; mediaId: number; duration: number | null }
  | { kind: 'arrange_sentence'; tokens: Choice[] }
  | { kind: 'fill_blank' }
  | { kind: 'matching'; pairs: MatchingPair[]; rightOrder: string[] }
  // Listen and type (M3.7, Q455): the sentence in Hán characters or in pinyin.
  | { kind: 'dictation'; inputMode: 'hanzi' | 'pinyin'; mediaId: number; duration: number | null }
  // Q531: listen, record on the phone, say it is done; never graded.
  | { kind: 'speaking'; referenceText: string | null; mediaId: number; duration: number | null }
  // A shape the player cannot read, or listening without audio (Q48).
  | { kind: 'unsupported' }
);

const uniqueIds = (list: { id: string }[]) => new Set(list.map((item) => item.id)).size === list.length;
const choices = z.array(z.object({ id: z.string().min(1), text: z.string() })).min(2).refine(uniqueIds);
const optionContent = z.object({ options: choices });
const tokenContent = z.object({ tokens: choices });
const dictationContent = z.object({ inputMode: z.enum(['hanzi', 'pinyin']) });
const speakingContent = z.object({ referenceText: z.string().optional() });
const matchingContent = z.object({
  pairs: z
    .array(z.object({ id: z.string().min(1), left: z.string(), leftReading: z.string().optional(), right: z.string() }))
    .min(3)
    .max(5)
    .refine(uniqueIds),
});

/** Meaning column: a Fisher–Yates shuffle seeded by the exercise id, never the left order (as on the web). */
export function matchingRightOrder(ids: string[], seed: number): string[] {
  const order = [...ids];
  let state = seed >>> 0 || 1;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4_294_967_296;
  };
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  if (order.every((id, index) => id === ids[index])) order.push(order.shift() as string);
  return order;
}

export function matchingProgress(moves: readonly MatchingMove[]) {
  const locked = new Set<string>();
  let mistakes = 0;
  for (const move of moves) {
    if (move.leftId === move.rightId) locked.add(move.leftId);
    else mistakes += 1;
  }
  return { locked, mistakes };
}

/** Right column as shown: a right move puts the meaning on its word's row; the others keep their order. */
export function matchingRows(leftIds: readonly string[], rightOrder: readonly string[], moves: readonly MatchingMove[]): string[] {
  const locked = new Set<string>();
  let order = [...rightOrder];
  for (const move of moves) {
    if (move.leftId !== move.rightId || locked.has(move.leftId)) continue;
    locked.add(move.leftId);
    const open = order.filter((id) => !locked.has(id));
    order = leftIds.map((id) => (locked.has(id) ? id : (open.shift() ?? id)));
  }
  return order;
}

/** Backend bound (`MATCHING_MAX_MOVES`). */
const MAX_MOVES = 50;

/**
 * The move log with one more tap pair. A further wrong pair is not logged once only the moves needed
 * to finish still fit: the attempt is already wrong, and a longer log could never be sent.
 */
export function addMove(moves: MatchingMove[], move: MatchingMove, pairCount: number): MatchingMove[] {
  if (move.leftId !== move.rightId && moves.length + pairCount - matchingProgress(moves).locked.size >= MAX_MOVES) return moves;
  return [...moves, move];
}

function toPlayerExercise(raw: ActivityExercise, topicId: number | null): PlayerExercise {
  const base = { id: raw.id, topicId, prompt: raw.prompt, answered: raw.latestAttempt !== null };
  if (raw.type === 'fill_blank') return { ...base, kind: 'fill_blank' };
  if (raw.type === 'mcq') {
    const content = optionContent.safeParse(raw.content);
    if (content.success) return { ...base, kind: 'mcq', options: content.data.options };
  } else if (raw.type === 'listening_choice') {
    const content = optionContent.safeParse(raw.content);
    if (content.success && raw.media?.type === 'audio') return { ...base, kind: 'listening', options: content.data.options, mediaId: raw.media.id, duration: raw.media.duration };
  } else if (raw.type === 'dictation') {
    const content = dictationContent.safeParse(raw.content);
    if (content.success && raw.media?.type === 'audio') return { ...base, kind: 'dictation', inputMode: content.data.inputMode, mediaId: raw.media.id, duration: raw.media.duration };
  } else if (raw.type === 'speaking_repeat') {
    const content = speakingContent.safeParse(raw.content);
    if (content.success && raw.media?.type === 'audio') return { ...base, kind: 'speaking', referenceText: content.data.referenceText?.trim() || null, mediaId: raw.media.id, duration: raw.media.duration };
  } else if (raw.type === 'arrange_sentence') {
    const content = tokenContent.safeParse(raw.content);
    if (content.success) return { ...base, kind: 'arrange_sentence', tokens: content.data.tokens };
  } else if (raw.type === 'matching') {
    const content = matchingContent.safeParse(raw.content);
    if (content.success) {
      const { pairs } = content.data;
      return { ...base, kind: 'matching', pairs, rightOrder: matchingRightOrder(pairs.map((p) => p.id), raw.id) };
    }
  }
  return { ...base, kind: 'unsupported' };
}

type Ordered = { id: number; orderIndex: number };
const byOrder = (a: Ordered, b: Ordered) => a.orderIndex - b.orderIndex || a.id - b.id;

/** Topic exercises by topic then exercise orderIndex, then standalone ones. */
export function orderExercises(
  topics: readonly (Ordered & { exercises: readonly ActivityExercise[] })[],
  standalone: readonly ActivityExercise[],
): PlayerExercise[] {
  const fromTopics = [...topics].sort(byOrder).flatMap((topic) => [...topic.exercises].sort(byOrder).map((raw) => toPlayerExercise(raw, topic.id)));
  return [...fromTopics, ...[...standalone].sort(byOrder).map((raw) => toPlayerExercise(raw, null))];
}

/** First exercise without an attempt; `length` when every one has one. */
export function firstPendingIndex(exercises: readonly PlayerExercise[]): number {
  const index = exercises.findIndex((exercise) => !exercise.answered);
  return index === -1 ? exercises.length : index;
}

/** Topic to close after "Tiếp tục" on `index` (Q58): its last exercise, with every one of them answered. */
export function topicToClose(exercises: readonly PlayerExercise[], index: number, answered: ReadonlySet<number>): number | null {
  const topicId = exercises[index]?.topicId ?? null;
  if (topicId === null || exercises[index + 1]?.topicId === topicId) return null;
  return exercises.filter((e) => e.topicId === topicId).every((e) => answered.has(e.id)) ? topicId : null;
}

export type PlayerInput = { optionId: string | null; tokenIds: string[]; text: string; moves: MatchingMove[]; /** speaking only: there is a take, or the phone cannot make one. */ speaking?: 'ready' | 'blocked' };
export const EMPTY_INPUT: PlayerInput = { optionId: null, tokenIds: [], text: '', moves: [] };
export type PlayerAnswer = { optionId: string } | { tokenIds: string[] } | { text: string } | { moves: MatchingMove[] } | { done: true };
/** Longest accepted text an author can save, so a longer answer can never be right. */
export const FILL_BLANK_MAX_LENGTH = 4096;
/** Longest dictation text the server takes (A.7). */
export const DICTATION_MAX_LENGTH = 512;

/** The attempt `answer` for the type, or null while it is incomplete. */
export function buildAnswer(exercise: PlayerExercise, input: PlayerInput): PlayerAnswer | null {
  switch (exercise.kind) {
    case 'mcq':
    case 'listening':
      return exercise.options.some((o) => o.id === input.optionId) && input.optionId !== null ? { optionId: input.optionId } : null;
    case 'arrange_sentence':
      return input.tokenIds.length === exercise.tokens.length ? { tokenIds: [...input.tokenIds] } : null;
    case 'fill_blank':
    case 'dictation': {
      const text = input.text.trim();
      const max = exercise.kind === 'dictation' ? DICTATION_MAX_LENGTH : FILL_BLANK_MAX_LENGTH;
      // G7: pinyin mode never sends Hán characters (the server answers 400), as the web.
      if (exercise.kind === 'dictation' && exercise.inputMode === 'pinyin' && /\p{Script=Han}/u.test(text)) return null;
      return text.length > 0 && text.length <= max ? { text } : null;
    }
    case 'matching':
      return matchingProgress(input.moves).locked.size === exercise.pairs.length ? { moves: [...input.moves] } : null;
    case 'speaking':
      return input.speaking === 'ready' ? { done: true } : null;
    case 'unsupported':
      return null;
  }
}

/** The text around the blank of a fill_blank prompt; without a marker the blank goes after it. */
export function splitBlank(prompt: string): [string, string] {
  const match = /_{2,}|＿+/u.exec(prompt);
  if (!match) return [`${prompt.trimEnd()} `, ''];
  return [prompt.slice(0, match.index), prompt.slice(match.index + match[0].length)];
}

export type CorrectAnswer = { optionId: string } | { acceptedTexts: string[]; pinyin?: string | null } | { tokenIds: string[] };

/** The revealed answer as text (G3); null when it cannot be resolved against this exercise. */
export function correctAnswerText(exercise: PlayerExercise, answer: CorrectAnswer): string | null {
  if ('optionId' in answer) {
    if (exercise.kind !== 'mcq' && exercise.kind !== 'listening') return null;
    return exercise.options.find((o) => o.id === answer.optionId)?.text ?? null;
  }
  if ('acceptedTexts' in answer) {
    const text = answer.acceptedTexts[0] ?? null;
    return text && answer.pinyin ? `${text} (${answer.pinyin})` : text;
  }
  if (exercise.kind !== 'arrange_sentence') return null;
  const parts = answer.tokenIds.map((id) => exercise.tokens.find((t) => t.id === id)?.text);
  return parts.some((part) => part === undefined) ? null : parts.join('');
}
