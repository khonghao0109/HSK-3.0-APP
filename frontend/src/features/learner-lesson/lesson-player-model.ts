// Kept free of Zod: the player is a client component and the CSP blocks
// Zod's Function() probe (frontend/AGENTS.md).

export type PlayerChoice = { id: string; text: string };

export type PlayerExercise = {
  id: number;
  /** Topic it belongs to; null for a standalone exercise. */
  topicId: number | null;
  prompt: string;
  answered: boolean;
} & (
  | { kind: 'mcq'; options: PlayerChoice[] }
  | { kind: 'arrange_sentence'; tokens: PlayerChoice[] }
  | { kind: 'fill_blank' }
  | { kind: 'listening'; options: PlayerChoice[]; media: PlayerMedia }
  // M3.7 (Q455): listen, then type the sentence in Hán characters or pinyin.
  | { kind: 'dictation'; inputMode: DictationMode; media: PlayerMedia }
  // Q531: listen, record on the device, say it is done; never graded.
  | { kind: 'speaking'; referenceText: string | null; media: PlayerMedia }
  // Pha E: rightOrder is the meaning column, shuffled apart from the left.
  | { kind: 'matching'; pairs: MatchingPair[]; rightOrder: string[] }
  // listening_choice without media, and any shape the player cannot read (Q48).
  | { kind: 'unsupported' }
);

export type DictationMode = 'hanzi' | 'pinyin';

/** Audio of a listening_choice; `duration` (seconds) until metadata loads. */
export type PlayerMedia = { id: number; duration: number | null };

export type MatchingPair = {
  id: string;
  left: string;
  leftReading?: string;
  right: string;
};

/** One tap pair of a matching exercise; equal ids lock the pair. */
export type MatchingMove = { leftId: string; rightId: string };

export type PlayerAnswer =
  | { optionId: string }
  | { tokenIds: string[] }
  | { text: string }
  | { moves: MatchingMove[] }
  | { done: true };

/** Backend validator bounds (`MATCHING_LIMITS`). */
const MATCHING_PAIRS = { min: 3, max: 5 } as const;
/** Backend scorer bound (`MATCHING_MAX_MOVES`). */
export const MATCHING_MAX_MOVES = 50;

/**
 * The attempt DTO sets no length; 4096 is the longest accepted text an
 * author can save (LESSON_EXERCISE_AUTHORING_LIMITS.maxStringLength), so a
 * longer answer can never be right.
 */
export const FILL_BLANK_MAX_LENGTH = 4096;

/** Longest dictation text the backend takes (docs/api/api.md A.7). */
export const DICTATION_MAX_LENGTH = 512;

/** Backend `IDEMPOTENCY_KEY_PATTERN` (docs/api/api.md §A.7). */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

type RawExercise = {
  id: number;
  type: string;
  prompt: string;
  content: unknown;
  orderIndex: number;
  latestAttempt: unknown;
  media?: unknown;
};

type RawTopic = { id: number; orderIndex: number; exercises: RawExercise[] };

function byOrder<T extends { id: number; orderIndex: number }>(
  a: T,
  b: T,
): number {
  return a.orderIndex - b.orderIndex || a.id - b.id;
}

function readChoices(content: unknown, key: string): PlayerChoice[] | null {
  if (typeof content !== 'object' || content === null) return null;
  const list: unknown = Reflect.get(content, key);
  if (!Array.isArray(list) || list.length < 2) return null;
  const choices: PlayerChoice[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null) return null;
    const id: unknown = Reflect.get(item, 'id');
    const text: unknown = Reflect.get(item, 'text');
    if (typeof id !== 'string' || typeof text !== 'string' || !id) return null;
    if (choices.some((choice) => choice.id === id)) return null;
    choices.push({ id, text });
  }
  return choices;
}

function readPairs(content: unknown): MatchingPair[] | null {
  if (typeof content !== 'object' || content === null) return null;
  const list: unknown = Reflect.get(content, 'pairs');
  if (
    !Array.isArray(list) ||
    list.length < MATCHING_PAIRS.min ||
    list.length > MATCHING_PAIRS.max
  ) {
    return null;
  }
  const pairs: MatchingPair[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null) return null;
    const id: unknown = Reflect.get(item, 'id');
    const left: unknown = Reflect.get(item, 'left');
    const right: unknown = Reflect.get(item, 'right');
    const leftReading: unknown = Reflect.get(item, 'leftReading');
    if (typeof id !== 'string' || !id || pairs.some((p) => p.id === id)) {
      return null;
    }
    if (typeof left !== 'string' || typeof right !== 'string') return null;
    pairs.push(
      typeof leftReading === 'string' && leftReading
        ? { id, left, leftReading, right }
        : { id, left, right },
    );
  }
  return pairs;
}

/**
 * Meaning column order: a Fisher–Yates shuffle seeded by the exercise id, so
 * one exercise keeps its board across reloads, and never the left order.
 */
export function matchingRightOrder(ids: string[], seed: number): string[] {
  const order = [...ids];
  let state = seed >>> 0 || 1;
  const random = () => {
    // xorshift32: small, deterministic, enough to shuffle five cells.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4_294_967_296;
  };
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  if (order.every((id, index) => id === ids[index])) {
    order.push(order.shift() as string);
  }
  return order;
}

/** Pairs locked so far and wrong moves, replayed like the backend does. */
export function matchingProgress(moves: readonly MatchingMove[]): {
  locked: Set<string>;
  mistakes: number;
} {
  const locked = new Set<string>();
  let mistakes = 0;
  for (const move of moves) {
    if (move.leftId === move.rightId) locked.add(move.leftId);
    else mistakes += 1;
  }
  return { locked, mistakes };
}

/**
 * Right column as shown (PO 20/11/2026): a right move puts the meaning on
 * the row of its word; the open meanings keep their relative order in the
 * rows still open. A wrong move changes nothing. Display only: the answer
 * stays the move log.
 */
export function matchingRows(
  leftIds: readonly string[],
  rightOrder: readonly string[],
  moves: readonly MatchingMove[],
): string[] {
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

function readMedia(media: unknown): PlayerMedia | null {
  if (typeof media !== 'object' || media === null) return null;
  const id: unknown = Reflect.get(media, 'id');
  const duration: unknown = Reflect.get(media, 'duration');
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    return null;
  }
  return {
    id,
    duration:
      typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? duration
        : null,
  };
}

function toPlayerExercise(
  raw: RawExercise,
  topicId: number | null,
): PlayerExercise {
  const base = {
    id: raw.id,
    topicId,
    prompt: raw.prompt,
    answered: raw.latestAttempt !== null,
  };
  if (raw.type === 'mcq') {
    const options = readChoices(raw.content, 'options');
    if (options) return { ...base, kind: 'mcq', options };
  } else if (raw.type === 'arrange_sentence') {
    const tokens = readChoices(raw.content, 'tokens');
    if (tokens) return { ...base, kind: 'arrange_sentence', tokens };
  } else if (raw.type === 'fill_blank') {
    return { ...base, kind: 'fill_blank' };
  } else if (raw.type === 'matching') {
    const pairs = readPairs(raw.content);
    if (pairs) {
      const rightOrder = matchingRightOrder(
        pairs.map((pair) => pair.id),
        raw.id,
      );
      return { ...base, kind: 'matching', pairs, rightOrder };
    }
  } else if (raw.type === 'listening_choice') {
    const options = readChoices(raw.content, 'options');
    const media = readMedia(raw.media);
    if (options && media) return { ...base, kind: 'listening', options, media };
  } else if (raw.type === 'dictation') {
    const inputMode: unknown =
      typeof raw.content === 'object' && raw.content !== null
        ? Reflect.get(raw.content, 'inputMode')
        : null;
    const media = readMedia(raw.media);
    if ((inputMode === 'hanzi' || inputMode === 'pinyin') && media) {
      return { ...base, kind: 'dictation', inputMode, media };
    }
  } else if (raw.type === 'speaking_repeat') {
    const text: unknown =
      typeof raw.content === 'object' && raw.content !== null
        ? Reflect.get(raw.content, 'referenceText')
        : null;
    const media = readMedia(raw.media);
    const referenceText = typeof text === 'string' && text.trim() ? text : null;
    if (media) return { ...base, kind: 'speaking', referenceText, media };
  }
  return { ...base, kind: 'unsupported' };
}

/** Topic exercises by topic then exercise orderIndex, then standalone ones. */
export function orderPlayerExercises(
  topics: RawTopic[],
  standalone: RawExercise[],
): PlayerExercise[] {
  const fromTopics = [...topics]
    .sort(byOrder)
    .flatMap((topic) =>
      [...topic.exercises]
        .sort(byOrder)
        .map((raw) => toPlayerExercise(raw, topic.id)),
    );
  return [
    ...fromTopics,
    ...[...standalone].sort(byOrder).map((raw) => toPlayerExercise(raw, null)),
  ];
}

/**
 * Topic to close after Tiếp tục on exercise `index` (Q58): the exercise is
 * the topic's last one and every exercise of the topic has an attempt.
 */
export function topicToClose(
  exercises: PlayerExercise[],
  index: number,
  answered: ReadonlySet<number>,
): number | null {
  const topicId = exercises[index]?.topicId ?? null;
  if (topicId === null || exercises[index + 1]?.topicId === topicId) {
    return null;
  }
  const ofTopic = exercises.filter((exercise) => exercise.topicId === topicId);
  return ofTopic.every((exercise) => answered.has(exercise.id))
    ? topicId
    : null;
}

/** First exercise without an attempt; `length` when every one has one. */
export function firstPendingIndex(exercises: PlayerExercise[]): number {
  const index = exercises.findIndex((exercise) => !exercise.answered);
  return index === -1 ? exercises.length : index;
}

export type PlayerInput = {
  optionId: string | null;
  tokenIds: string[];
  text: string;
  /** matching only: every move so far, in tap order. */
  moves?: MatchingMove[];
  /** speaking only: there is a take, or the browser cannot make one. */
  speaking?: 'ready' | 'blocked';
};

/** Attempt `answer` for the exercise type, or null while it is incomplete. */
export function buildAnswer(
  exercise: PlayerExercise,
  input: PlayerInput,
): PlayerAnswer | null {
  switch (exercise.kind) {
    case 'mcq':
    case 'listening': {
      const { optionId } = input;
      return optionId !== null &&
        exercise.options.some((option) => option.id === optionId)
        ? { optionId }
        : null;
    }
    case 'arrange_sentence': {
      const { tokenIds } = input;
      const all = exercise.tokens.map((token) => token.id);
      return tokenIds.length === all.length &&
        new Set(tokenIds).size === tokenIds.length &&
        tokenIds.every((id) => all.includes(id))
        ? { tokenIds: [...tokenIds] }
        : null;
    }
    case 'fill_blank':
    case 'dictation': {
      const text = input.text.trim();
      const max =
        exercise.kind === 'dictation'
          ? DICTATION_MAX_LENGTH
          : FILL_BLANK_MAX_LENGTH;
      // Pinyin mode never sends Hán characters: the server answers 400 (api.md A.7).
      if (
        exercise.kind === 'dictation' &&
        exercise.inputMode === 'pinyin' &&
        hasHan(text)
      )
        return null;
      return text.length > 0 && text.length <= max ? { text } : null;
    }
    case 'matching': {
      const moves = input.moves ?? [];
      return matchingProgress(moves).locked.size === exercise.pairs.length
        ? { moves: [...moves] }
        : null;
    }
    case 'speaking':
      return input.speaking === 'ready' ? { done: true } : null;
    case 'unsupported':
      return null;
  }
}

/** What a dictation miss adds to the result (A.7): authored pinyin, tone flag. */
export type DictationMiss = { pinyin: string | null; toneMismatch: boolean };

/** Reads {@link DictationMiss} from an attempt body; anything odd is dropped. */
export function readDictationMiss(body: unknown): DictationMiss {
  const data: unknown =
    typeof body === 'object' && body !== null
      ? Reflect.get(body, 'data')
      : null;
  if (typeof data !== 'object' || data === null) {
    return { pinyin: null, toneMismatch: false };
  }
  const answer: unknown = Reflect.get(data, 'correctAnswer');
  const pinyin: unknown =
    typeof answer === 'object' && answer !== null
      ? Reflect.get(answer, 'pinyin')
      : null;
  return {
    pinyin: typeof pinyin === 'string' && pinyin.trim() ? pinyin.trim() : null,
    toneMismatch: Reflect.get(data, 'toneMismatch') === true,
  };
}

/** "Đáp án đúng" text of a dictation: the sentence, then "(pinyin)" if any. */
export function withPinyin(text: string, pinyin: string | null): string {
  return pinyin?.trim() ? `${text} (${pinyin.trim()})` : text;
}

/**
 * Splits a fill_blank prompt around its blank (a run of two or more `_`
 * or full-width `＿`). Without a marker the blank goes after the prompt.
 */
export function splitBlank(prompt: string): [string, string] {
  const match = /_{2,}|＿+/u.exec(prompt);
  if (!match) return [prompt.trimEnd() + ' ', ''];
  return [
    prompt.slice(0, match.index),
    prompt.slice(match.index + match[0].length),
  ];
}

/** True when the text holds a Han character (gets `lang="zh-Hans"`). */
export function hasHan(text: string): boolean {
  return /\p{Script=Han}/u.test(text);
}

/** `.pct-N` class (learner.css) for `done` of `total`. */
export function progressClass(done: number, total: number): string {
  if (total <= 0) return 'pct-0';
  return `pct-${Math.min(100, Math.max(0, Math.round((done / total) * 100)))}`;
}

/** Fresh Idempotency-Key for one attempt; reused only to retry it. */
export function newAttemptKey(): string {
  return `attempt-${crypto.randomUUID()}`;
}

/**
 * Bars of the decorative wave of mẫu 05 (Q55): [x, height] on its 268×24
 * track, so `x / 268` is the bar's left edge as a share of the width.
 */
export const WAVE_BARS: ReadonlyArray<readonly [number, number]> = [
  [1, 20],
  [5.5, 21],
  [10, 10],
  [11.5, 23],
  [15, 26],
  [18.5, 23],
  [22, 21],
  [25.5, 4],
  [29.5, 4],
  [34, 4],
  [38, 4],
  [42, 4],
  [46.5, 5],
  [50.5, 5],
  [54.5, 6],
  [59, 4],
  [63, 5],
  [67, 6],
  [71, 10],
  [75, 6],
  [79, 8],
  [83, 13],
  [87, 18],
  [91, 11],
  [95, 7],
  [99, 12],
  [103, 17],
  [107.5, 9],
  [111.5, 10],
  [116, 16],
  [120, 13],
  [124, 9],
  [128, 16],
  [132, 24],
  [137, 14],
  [141, 6],
  [145.5, 8],
  [149.5, 7],
  [153.5, 8],
  [157.5, 12],
  [161.5, 18],
  [165.5, 12],
  [169.5, 8],
  [173.5, 6],
  [177.5, 7],
  [182, 6],
  [186.5, 5],
  [190.5, 6],
  [194.5, 5],
  [198.5, 4],
  [202.5, 5],
  [207, 5],
  [211.5, 6],
  [215.5, 8],
  [219.5, 12],
  [223.5, 7],
  [227.5, 6],
  [231.5, 4],
  [235.5, 3],
  [239.5, 4],
  [243.5, 4],
  [247.5, 3],
  [251.5, 3],
  [255.5, 3],
  [259.5, 2],
  [263.5, 2],
  [267.5, 2],
];
export const WAVE_TRACK_WIDTH = 268;

/** True when the bar starting at `x` lies before the played share. */
export function isBarPlayed(x: number, played: number): boolean {
  return x / WAVE_TRACK_WIDTH < played;
}

/** `m:ss` for a whole number of seconds (negative or NaN shows 0:00). */
export function formatClock(seconds: number): string {
  const total =
    Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
