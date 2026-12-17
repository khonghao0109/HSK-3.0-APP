import { describe, expect, it } from 'vitest';

import type { PlayerExercise } from '@/features/learner-lesson/lesson-player-model';

import {
  correctAnswerText,
  readAttemptResult,
  SESSION_TEXT,
} from './mistakes-session-model';

const mcq: PlayerExercise = {
  id: 1,
  topicId: null,
  prompt: 'Chọn từ đúng.',
  answered: true,
  kind: 'mcq',
  options: [
    { id: 'shop', text: '商店' },
    { id: 'market', text: '超市' },
  ],
};
const arrange: PlayerExercise = {
  id: 2,
  topicId: null,
  prompt: 'Sắp xếp.',
  answered: true,
  kind: 'arrange_sentence',
  tokens: [
    { id: 'wo', text: '我' },
    { id: 'mai', text: '买' },
  ],
};

describe('attempt result of the BFF', () => {
  it('reads a wrong attempt with its answer key and attempt id (Q-G9)', () => {
    expect(
      readAttemptResult({
        success: true,
        data: {
          isCorrect: false,
          explanation: ' 超市 là siêu thị. ',
          correctAnswer: { optionId: 'market' },
          attemptId: 77,
        },
      }),
    ).toEqual({
      correct: false,
      explanation: '超市 là siêu thị.',
      correctAnswer: { optionId: 'market' },
      attemptId: 77,
    });
  });

  it('rejects a body without a boolean verdict and drops a bad attempt id', () => {
    expect(readAttemptResult({ data: { isCorrect: 'yes' } })).toBeNull();
    // Ungraded (speaking_repeat, Q531): null stays null, it is not a miss.
    expect(
      readAttemptResult({ data: { isCorrect: null, explanation: null } }),
    ).toMatchObject({ correct: null });
    expect(readAttemptResult(null)).toBeNull();
    expect(
      readAttemptResult({
        data: { isCorrect: true, explanation: null, attemptId: -1 },
      }),
    ).toEqual({ correct: true, explanation: null, correctAnswer: null });
  });
});

describe('correct answer text', () => {
  it('resolves an option, an accepted text and a token order', () => {
    expect(correctAnswerText(mcq, { optionId: 'market' })).toBe('超市');
    expect(correctAnswerText(mcq, { acceptedTexts: ['买', '買'] })).toBe('买');
    expect(correctAnswerText(arrange, { tokenIds: ['wo', 'mai'] })).toBe(
      '我买',
    );
  });

  it('gives null for an id the exercise does not have', () => {
    expect(correctAnswerText(mcq, { optionId: 'x' })).toBeNull();
    expect(correctAnswerText(arrange, { tokenIds: ['wo', 'x'] })).toBeNull();
    expect(correctAnswerText(mcq, { tokenIds: ['wo'] })).toBeNull();
  });
});

describe('session copy', () => {
  it('summarises the session, adding skips only when there are some', () => {
    expect(SESSION_TEXT.doneText(3, 2, 0)).toBe('Đúng 3 · Chưa đúng 2');
    expect(SESSION_TEXT.doneText(3, 1, 1)).toBe(
      'Đúng 3 · Chưa đúng 1 · Bỏ qua 1',
    );
    expect(SESSION_TEXT.position(1, 10)).toBe('Câu 1 trên 10');
  });
});
