import {
  compareMistakes,
  readDetailVerdicts,
  readSnapshotForMistakes,
  matchesMistakeStatus,
  summariseAttempts,
  type MistakeAttemptRow,
} from './mistakes.model';

const at = (day: number) => new Date(Date.UTC(2026, 9, day));

function row(
  id: number,
  exerciseId: number,
  attemptNumber: number,
  isCorrect: boolean,
  day: number,
): MistakeAttemptRow {
  return {
    id,
    itemId: exerciseId,
    order: attemptNumber,
    isCorrect,
    at: at(day),
  };
}

describe('summariseAttempts (R8)', () => {
  it('marks wrong then right as fixed', () => {
    expect(
      summariseAttempts([row(1, 10, 1, false, 1), row(2, 10, 2, true, 2)]),
    ).toEqual([
      {
        itemId: 10,
        wrongCount: 1,
        lastWrongAt: at(1),
        latestWrongId: 1,
        fixed: true,
      },
    ]);
  });

  it('keeps right then wrong open, whatever the row order', () => {
    expect(
      summariseAttempts([row(4, 10, 2, false, 5), row(3, 10, 1, true, 1)]),
    ).toEqual([
      {
        itemId: 10,
        wrongCount: 1,
        lastWrongAt: at(5),
        latestWrongId: 4,
        fixed: false,
      },
    ]);
  });

  it('counts every wrong attempt and points at the latest one', () => {
    const [stats] = summariseAttempts([
      row(7, 10, 3, false, 9),
      row(5, 10, 1, false, 1),
      row(6, 10, 2, true, 4),
    ]);
    expect(stats).toMatchObject({
      wrongCount: 2,
      latestWrongId: 7,
      lastWrongAt: at(9),
      fixed: false,
    });
  });

  it('leaves out exercises that were never wrong', () => {
    expect(summariseAttempts([row(1, 10, 1, true, 1)])).toEqual([]);
  });
});

describe('matchesMistakeStatus (Q454)', () => {
  it.each([
    [false, 'open', true],
    [true, 'open', false],
    [true, 'fixed', true],
    [false, 'fixed', false],
    [true, 'all', true],
    [false, 'all', true],
  ] as const)('fixed=%p status=%s → %p', (fixed, status, expected) => {
    expect(matchesMistakeStatus(fixed, status)).toBe(expected);
  });
});

describe('compareMistakes', () => {
  it('sorts by wrong count, then latest wrong, then source and id', () => {
    const items = [
      { source: 'lesson' as const, id: 3, wrongCount: 1, lastWrongAt: at(2) },
      { source: 'lesson' as const, id: 2, wrongCount: 1, lastWrongAt: at(5) },
      { source: 'lesson' as const, id: 1, wrongCount: 1, lastWrongAt: at(5) },
      { source: 'exam' as const, id: 9, wrongCount: 1, lastWrongAt: at(5) },
      { source: 'lesson' as const, id: 8, wrongCount: 4, lastWrongAt: at(1) },
    ];
    expect(
      [...items].sort(compareMistakes).map((i) => `${i.source}:${i.id}`),
    ).toEqual(['lesson:8', 'exam:9', 'lesson:1', 'lesson:2', 'lesson:3']);
  });
});

describe('readSnapshotForMistakes', () => {
  it('reads nested questions and the test, skipping malformed entries', () => {
    const good = {
      key: 'q1',
      questionId: 7,
      type: 'mcq',
      skill: 'reading',
      content: '题干',
      correctAnswer: { optionId: 'a' },
    };
    expect(
      readSnapshotForMistakes({
        test: { id: 3, title: 'Đề 1', levelCode: 'HSK3' },
        sections: [
          { groups: [{ questions: [good, { ...good, questionId: 0 }, null] }] },
          { groups: 'broken' },
          'broken',
        ],
      }),
    ).toEqual({
      test: { id: 3, title: 'Đề 1', levelCode: 'HSK3' },
      questions: [
        {
          key: 'q1',
          questionId: 7,
          type: 'mcq',
          skill: 'reading',
          content: '题干',
        },
      ],
    });
  });

  it('returns nothing for a payload that is not an object', () => {
    expect(readSnapshotForMistakes(null)).toEqual({
      test: null,
      questions: [],
    });
    expect(readSnapshotForMistakes([1, 2])).toEqual({
      test: null,
      questions: [],
    });
  });
});

describe('readDetailVerdicts', () => {
  it('maps keys to verdicts and skips malformed rows', () => {
    expect(
      readDetailVerdicts({
        questions: [
          { key: 'q1', isCorrect: false },
          { key: 'q2', isCorrect: true },
          { key: 'q3', isCorrect: 'no' },
          { isCorrect: false },
        ],
      }),
    ).toEqual(
      new Map([
        ['q1', false],
        ['q2', true],
      ]),
    );
    expect(readDetailVerdicts('broken')).toEqual(new Map());
  });
});
