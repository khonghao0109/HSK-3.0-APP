import { levelOfLesson, pickLearnerLevel, toAiLevel } from './ai-learner-level';

describe('learner level sent to the AI (PO 07/12/2026)', () => {
  /** One unit per entry: "HSK2: done learning -" is three lessons of HSK2. */
  const units = (...rows: string[]) =>
    rows.map((row) => {
      const [level, states] = row.split(': ');
      return {
        lessons: states.split(' ').map((state) => ({
          status: state === '-' ? null : state,
          level: toAiLevel(level),
        })),
      };
    });
  const none = { placement: null, goal: null };

  it('X6 a learner who has not touched the course gets the placement, then the goal, then the first lesson', () => {
    const untouched = units('HSK1: - -', 'HSK2: - -', 'HSK3: - -');
    // Fresh learner placed at HSK3: an untouched course says nothing.
    expect(
      pickLearnerLevel({ units: untouched, placement: 'HSK3', goal: 'HSK5' }),
    ).toBe('HSK3');
    expect(
      pickLearnerLevel({ units: untouched, placement: null, goal: 'HSK5' }),
    ).toBe('HSK5');
    expect(pickLearnerLevel({ units: untouched, ...none })).toBe('HSK1');
    expect(pickLearnerLevel({ units: units('HSK4: - -'), ...none })).toBe(
      'HSK4',
    );
    expect(pickLearnerLevel({ units: [], ...none })).toBe('HSK1');
    // `not_started` is no progress either.
    expect(
      pickLearnerLevel({
        units: units('HSK1: not_started -', 'HSK2: - -'),
        placement: 'HSK3',
        goal: null,
      }),
    ).toBe('HSK3');
  });

  it('X6 a learner who started further along is at the unit they started in', () => {
    // Topic course, progress only on an HSK3 lesson, nothing below.
    expect(
      pickLearnerLevel({
        units: units('HSK1: - -', 'HSK2: - -', 'HSK3: - learning -'),
        placement: 'HSK1',
        goal: 'HSK6',
      }),
    ).toBe('HSK3');
    // The unit they started in is finished: on to the next lesson not done.
    expect(
      pickLearnerLevel({
        units: units('HSK1: - -', 'HSK2: done done', 'HSK3: - -'),
        ...none,
      }),
    ).toBe('HSK3');
  });

  it('X6 a textbook learner in the middle of grade 2 is HSK2', () => {
    expect(
      pickLearnerLevel({
        units: units('HSK1: done done', 'HSK2: done learning -', 'HSK3: - -'),
        placement: 'HSK4',
        goal: 'HSK6',
      }),
    ).toBe('HSK2');
  });

  it('X6 with everything done from there on, the level of the last lesson', () => {
    expect(
      pickLearnerLevel({
        units: units('HSK1: done done', 'HSK2: done done'),
        placement: 'HSK4',
        goal: null,
      }),
    ).toBe('HSK2');
    expect(
      pickLearnerLevel({
        units: units('HSK1: - -', 'HSK2: done', 'HSK3: done done'),
        ...none,
      }),
    ).toBe('HSK3');
  });

  it('X6 a studied lesson without a level falls back like an untouched course', () => {
    expect(
      pickLearnerLevel({
        units: units('none: done learning'),
        placement: null,
        goal: 'HSK2',
      }),
    ).toBe('HSK2');
  });

  it('reads the level code of the lesson, else the grade of its textbook unit', () => {
    expect(levelOfLesson({ levelCode: 'HSK4', gradeNumber: 2 })).toBe('HSK4');
    expect(levelOfLesson({ levelCode: 'HSK7_9', gradeNumber: null })).toBe(
      'HSK7_9',
    );
    expect(levelOfLesson({ levelCode: null, gradeNumber: 3 })).toBe('HSK3');
    for (const grade of [7, 8, 9])
      expect(levelOfLesson({ levelCode: null, gradeNumber: grade })).toBe(
        'HSK7_9',
      );
  });

  it('answers nothing for anything outside HSK1…HSK6 and HSK7_9', () => {
    for (const lesson of [
      { levelCode: null, gradeNumber: null },
      { levelCode: 'HSK7-9', gradeNumber: null },
      { levelCode: 'YCT1', gradeNumber: 0 },
      { levelCode: null, gradeNumber: 10 },
      { levelCode: null, gradeNumber: 1.5 },
    ])
      expect(levelOfLesson(lesson)).toBeNull();
  });
});
