import {
  levelOfLesson,
  pickLearnerLevel,
  resolveLearnerLevel,
} from './ai-learner-level';

describe('learner level sent to the AI (Q398, PO 07/12/2026)', () => {
  const at = (day: string) => new Date(`2026-12-${day}T08:00:00.000Z`);
  const none = { placement: null, goal: null };

  it('is the level of the lesson studied most recently, whatever is done or comes next', () => {
    // An old finished HSK1 lesson, a more recent HSK3 lesson.
    expect(
      pickLearnerLevel({
        studied: [
          { lastActivityAt: at('01'), level: 'HSK1' },
          { lastActivityAt: at('05'), level: 'HSK3' },
        ],
        placement: 'HSK2',
        goal: 'HSK6',
      }),
    ).toBe('HSK3');
    // The mirror: back to an HSK1 lesson after the HSK3 one.
    expect(
      pickLearnerLevel({
        studied: [
          { lastActivityAt: at('06'), level: 'HSK1' },
          { lastActivityAt: at('05'), level: 'HSK3' },
        ],
        placement: 'HSK2',
        goal: 'HSK6',
      }),
    ).toBe('HSK1');
  });

  it('without any activity in the course: the placement, then the goal, then HSK1', () => {
    expect(
      pickLearnerLevel({ studied: [], placement: 'HSK3', goal: 'HSK5' }),
    ).toBe('HSK3');
    expect(
      pickLearnerLevel({ studied: [], placement: null, goal: 'HSK5' }),
    ).toBe('HSK5');
    expect(pickLearnerLevel({ studied: [], ...none })).toBe('HSK1');
    // A progress row nobody was active on is no activity.
    expect(
      pickLearnerLevel({
        studied: [{ lastActivityAt: null, level: 'HSK6' }],
        placement: 'HSK3',
        goal: null,
      }),
    ).toBe('HSK3');
  });

  it('falls through the same way when the most recent lesson has no level', () => {
    const studied = [
      { lastActivityAt: at('01'), level: 'HSK4' as const },
      { lastActivityAt: at('05'), level: null },
    ];
    expect(pickLearnerLevel({ studied, placement: 'HSK2', goal: 'HSK6' })).toBe(
      'HSK2',
    );
    expect(pickLearnerLevel({ studied, placement: null, goal: 'HSK6' })).toBe(
      'HSK6',
    );
    expect(pickLearnerLevel({ studied, ...none })).toBe('HSK1');
  });

  describe('resolveLearnerLevel', () => {
    /** Answers every Prisma call from `answers` and records it. */
    function stub(answers: Record<string, unknown>) {
      const calls: { name: string; args: unknown }[] = [];
      const prisma = new Proxy(Object.create(null), {
        get: (_target, model: string) =>
          new Proxy(Object.create(null), {
            get: (_delegate, method: string) => (args: unknown) => {
              const name = `${model}.${method}`;
              calls.push({ name, args });
              return Promise.resolve(answers[name] ?? null);
            },
          }),
      });
      return { prisma, calls };
    }
    const course = { id: 7, code: 'HSK2_TEXTBOOK', kind: 'textbook' };
    const answers = {
      'course.findMany': [course],
      'courseEnrollment.findMany': [
        { status: 'active', isCurrent: true, course: { code: course.code } },
      ],
      'placementAttempt.findFirst': { recommendedLevel: { code: 'HSK4' } },
      'userGoal.findFirst': { targetLevel: { code: 'HSK5' } },
    };

    it('asks for the one latest progress row of the current course, in five queries', async () => {
      const { prisma, calls } = stub({
        ...answers,
        'progress.findFirst': {
          lastActivityAt: at('05'),
          lesson: { level: null, courseUnit: { gradeNumber: 8 } },
        },
      });

      expect(await resolveLearnerLevel(prisma, 42)).toBe('HSK7_9');
      expect(calls.map(({ name }) => name)).toEqual([
        'course.findMany',
        'courseEnrollment.findMany',
        'placementAttempt.findFirst',
        'userGoal.findFirst',
        'progress.findFirst',
      ]);
      expect(calls[4].args).toMatchObject({
        where: {
          userId: 42,
          lastActivityAt: { not: null },
          // A ready lesson of that course: the reader's own filter.
          lesson: {
            is: {
              AND: [
                { courseUnit: { is: { course: { is: { id: 7 } } } } },
                expect.anything(),
                expect.anything(),
              ],
            },
          },
        },
        orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
      });
    });

    it('falls back to the placement when no lesson of the course was studied, and reads no progress without a course', async () => {
      const untouched = stub(answers);
      expect(await resolveLearnerLevel(untouched.prisma, 42)).toBe('HSK4');
      expect(untouched.calls).toHaveLength(5);

      const noCourse = stub({
        ...answers,
        'course.findMany': [],
        'placementAttempt.findFirst': null,
      });
      expect(await resolveLearnerLevel(noCourse.prisma, 42)).toBe('HSK5');
      expect(noCourse.calls.map(({ name }) => name)).not.toContain(
        'progress.findFirst',
      );
    });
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
