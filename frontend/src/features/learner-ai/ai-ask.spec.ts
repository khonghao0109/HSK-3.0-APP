import { describe, expect, it } from 'vitest';

import { askExamHref, askExerciseHref, parseAsk } from './ai-ask';

const query = (href: string) =>
  Object.fromEntries(new URL(href, 'http://x').searchParams);

describe('ai-ask (M7.4d2 B2)', () => {
  it('reads back what the exam and exercise links carry, and derives the way back', () => {
    expect(parseAsk(query(askExamHref(42, 'q7', 7)))).toEqual({
      kind: 'exam',
      n: 7,
      context: { type: 'exam_question', attemptId: 42, questionKey: 'q7' },
      back: '/learn/exam/attempts/42/review?q=7#q-7',
    });
    expect(parseAsk(query(askExerciseHref(9, 3, 15)))).toEqual({
      kind: 'exercise',
      n: 3,
      context: { type: 'exercise_attempt', attemptId: 9 },
      back: '/learn/lessons/15/practice',
    });
  });

  it('goes back to an allowed page only, never a free URL (G5)', () => {
    expect(
      parseAsk(query(askExerciseHref(9, 3, 15, '/learn/review/mistakes'))),
    ).toEqual({
      kind: 'exercise',
      n: 3,
      context: { type: 'exercise_attempt', attemptId: 9 },
      back: '/learn/review/mistakes',
    });
    for (const back of [
      '//evil.example/learn/review/mistakes',
      'https://evil.example/',
      '/learn/review/mistakes/../../x',
      '/learn/review/mistakes?x=1',
      '',
    ]) {
      expect(
        parseAsk({ exerciseAttemptId: '9', n: '3', lessonId: '15', back })
          ?.back,
        back,
      ).toBe('/learn/lessons/15/practice');
    }
  });

  it('takes every int4 id and nothing above it', () => {
    const at = (attemptId: string) =>
      parseAsk({ attemptId, questionKey: 'q1', n: '1' });
    expect(at('2147483647')?.context.attemptId).toBe(2147483647);
    expect(at('2147483648')).toBeNull();
  });

  it('is undefined without any ask parameter', () => {
    expect(parseAsk({})).toBeUndefined();
    expect(parseAsk({ other: 'x' })).toBeUndefined();
  });

  it.each([
    ['a zero id', { attemptId: '0', questionKey: 'q1', n: '1' }],
    ['an 11-digit id', { attemptId: '12345678901', questionKey: 'q1', n: '1' }],
    ['a key that is not q<n>', { attemptId: '1', questionKey: 'x1', n: '1' }],
    ['no n', { attemptId: '1', questionKey: 'q1' }],
    [
      'a repeated parameter',
      { attemptId: ['1', '2'], questionKey: 'q1', n: '1' },
    ],
    [
      'both kinds',
      {
        attemptId: '1',
        questionKey: 'q1',
        n: '1',
        exerciseAttemptId: '2',
        lessonId: '3',
      },
    ],
    ['an exercise without its lesson', { exerciseAttemptId: '2', n: '1' }],
    [
      'an exam with a lesson',
      { attemptId: '1', questionKey: 'q1', n: '1', lessonId: '3' },
    ],
  ])('is null (404) for %s', (_name, q) => {
    expect(parseAsk(q)).toBeNull();
  });
});
