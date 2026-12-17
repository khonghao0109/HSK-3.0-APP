import type {
  PlayerChoice,
  PlayerExercise,
} from '@/features/learner-lesson/lesson-player-model';

// Zod-free: read by the session island. Mirrors the lesson player's result
// reading (lesson-player.tsx keeps its helpers private).

/** One queued exercise; `exercise` null when it is gone or not reviewable. */
export type SessionItem = {
  id: number;
  lessonId: number;
  /** "Bài {orderIndex} · {title} · {type}" (mockup kicker). */
  kicker: string;
  exercise: PlayerExercise | null;
  /** G5: its place in the lesson ("Câu N"); null with no exercise. */
  number: number | null;
};

/** Q-G9: the authored answer, sent only after a wrong attempt. */
export type CorrectAnswer =
  { optionId: string } | { acceptedTexts: string[] } | { tokenIds: string[] };

export type AttemptResult = {
  /** null: the backend did not grade it (speaking_repeat, Q531). */
  correct: boolean | null;
  explanation: string | null;
  correctAnswer: CorrectAnswer | null;
  attemptId?: number;
};

export const SESSION_TEXT = {
  title: 'Ôn câu sai',
  exit: 'Thoát phiên ôn câu sai',
  progress: 'Tiến độ ôn câu sai',
  position: (i: number, n: number) => `Câu ${String(i)} trên ${String(n)}`,
  chosenWrong: 'Bạn đã chọn, sai',
  rightAnswer: 'Đáp án đúng',
  rightSentence: 'Câu đúng',
  later:
    'Câu này sẽ quay lại ở phiên ôn sau. Bạn chưa thể làm lại ngay trong phiên này.',
  back: 'Về sổ lỗi',
  next: 'Tiếp tục',
  skipped: 'Câu này hiện không ôn được nên được bỏ qua.',
  doneTitle: (n: number) => `Bạn đã ôn xong ${String(n)} câu`,
  doneText: (right: number, wrong: number, skipped: number) =>
    `Đúng ${String(right)} · Chưa đúng ${String(wrong)}${skipped > 0 ? ` · Bỏ qua ${String(skipped)}` : ''}`,
  empty: 'Không có câu sai nào để ôn.',
} as const;

function isStrings(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === 'string')
  );
}

function readCorrectAnswer(data: object): CorrectAnswer | null {
  const value: unknown = Reflect.get(data, 'correctAnswer');
  if (typeof value !== 'object' || value === null) return null;
  const optionId: unknown = Reflect.get(value, 'optionId');
  if (typeof optionId === 'string') return { optionId };
  const acceptedTexts: unknown = Reflect.get(value, 'acceptedTexts');
  if (isStrings(acceptedTexts)) return { acceptedTexts };
  const tokenIds: unknown = Reflect.get(value, 'tokenIds');
  if (isStrings(tokenIds)) return { tokenIds };
  return null;
}

/** The BFF attempt body, or null when it is not one. */
export function readAttemptResult(body: unknown): AttemptResult | null {
  if (typeof body !== 'object' || body === null) return null;
  const data: unknown = Reflect.get(body, 'data');
  if (typeof data !== 'object' || data === null) return null;
  const isCorrect: unknown = Reflect.get(data, 'isCorrect');
  const explanation: unknown = Reflect.get(data, 'explanation');
  if (isCorrect !== null && typeof isCorrect !== 'boolean') return null;
  if (explanation !== null && typeof explanation !== 'string') return null;
  const attemptId: unknown = Reflect.get(data, 'attemptId');
  return {
    correct: isCorrect,
    explanation: explanation?.trim() || null,
    correctAnswer: readCorrectAnswer(data),
    ...(typeof attemptId === 'number' &&
    Number.isSafeInteger(attemptId) &&
    attemptId > 0
      ? { attemptId }
      : {}),
  };
}

/** The correct answer as text; null when it cannot be resolved. */
export function correctAnswerText(
  exercise: PlayerExercise,
  answer: CorrectAnswer,
): string | null {
  const choices: PlayerChoice[] =
    exercise.kind === 'mcq' || exercise.kind === 'listening'
      ? exercise.options
      : [];
  if ('optionId' in answer) {
    return (
      choices.find((option) => option.id === answer.optionId)?.text ?? null
    );
  }
  if ('acceptedTexts' in answer) return answer.acceptedTexts[0] ?? null;
  if (exercise.kind !== 'arrange_sentence') return null;
  const byId = new Map(exercise.tokens.map((token) => [token.id, token.text]));
  const parts = answer.tokenIds.map((id) => byId.get(id));
  return parts.every((part) => part !== undefined) ? parts.join('') : null;
}
