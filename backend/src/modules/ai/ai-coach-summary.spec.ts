import { assembleCoachSummary, pickCoachSummary } from './ai-coach-summary';

/** Every key path of a value; array items share one `[]` path. */
function keyPaths(value: unknown, path = ''): string[] {
  if (Array.isArray(value))
    return [...new Set(value.flatMap((item) => keyPaths(item, `${path}[]`)))];
  if (typeof value === 'object' && value !== null)
    return Object.entries(value).flatMap(([key, item]) =>
      keyPaths(item, path === '' ? key : `${path}.${key}`),
    );
  return [path];
}

// 01:00 on 08/12 in Hồ Chí Minh.
const now = new Date('2026-12-07T18:00:00.000Z');
const rich = {
  now,
  timezone: 'Asia/Ho_Chi_Minh',
  currentLevel: 'HSK1',
  targetLevel: 'HSK2',
  lessons: {
    completed: 7,
    inProgress: 1,
    // 23:30 on 07/12 local: yesterday, although 90 minutes ago.
    lastActivityAt: new Date('2026-12-07T16:30:00.000Z'),
  },
  exams: [
    {
      level: 'HSK1',
      // 00:30 on 03/12 local.
      finishedAt: new Date('2026-12-02T17:30:00.000Z'),
      skills: [
        { skill: 'listening', score: 30, total: 50 },
        { skill: 'reading', score: 45, total: 50 },
      ],
    },
    {
      level: 'HSK1',
      finishedAt: new Date('2026-11-27T05:00:00.000Z'),
      skills: [
        { skill: 'listening', score: 20, total: 50 },
        { skill: 'writing', score: 10, total: 50 },
        { skill: 'speaking', score: 0, total: 0 },
      ],
    },
  ],
  dueToday: 18,
  lapses: ['几', '哪儿'],
};

describe('coach summary (chat-spec §7)', () => {
  it('has exactly the allowlisted key paths for a learner with rich data', () => {
    expect(keyPaths(assembleCoachSummary(rich)).sort()).toEqual(
      [
        'currentLevel',
        'targetLevel',
        'lessons.completed',
        'lessons.inProgress',
        'lessons.daysSinceLastActivity',
        'exams[].level',
        'exams[].daysAgo',
        'exams[].skills[].skill',
        'exams[].skills[].score',
        'review.dueToday',
        'review.frequentLapses[]',
        'weakSkills[]',
        'suggestedActions[].id',
        'suggestedActions[].label',
        'suggestedActions[].target.type',
      ].sort(),
    );
  });

  it('counts days in the learner timezone and gives no date, name or id', () => {
    const summary = assembleCoachSummary(rich);
    expect(summary).toEqual({
      currentLevel: 'HSK1',
      targetLevel: 'HSK2',
      lessons: { completed: 7, inProgress: 1, daysSinceLastActivity: 1 },
      exams: [
        {
          level: 'HSK1',
          daysAgo: 5,
          skills: [
            { skill: 'listening', score: 60 },
            { skill: 'reading', score: 90 },
          ],
        },
        {
          level: 'HSK1',
          daysAgo: 11,
          skills: [
            { skill: 'listening', score: 40 },
            { skill: 'writing', score: 20 },
          ],
        },
      ],
      review: { dueToday: 18, frequentLapses: ['几', '哪儿'] },
      // Below 60 over those exams, weakest first; listening is 50/100. A
      // skill without any point to win is no result.
      weakSkills: ['writing', 'listening'],
      suggestedActions: [
        { id: 'a1', label: 'Ôn 18 thẻ đến hạn', target: { type: 'review' } },
      ],
    });
    expect(JSON.stringify(summary)).not.toMatch(/\d{4}-\d{2}-\d{2}/u);
  });

  it('suggests nothing without due cards and says so when nothing was studied', () => {
    expect(
      assembleCoachSummary({
        ...rich,
        targetLevel: null,
        lessons: { completed: 0, inProgress: 0, lastActivityAt: null },
        exams: [],
        dueToday: 0,
        lapses: [],
      }),
    ).toEqual({
      currentLevel: 'HSK1',
      targetLevel: null,
      lessons: { completed: 0, inProgress: 0, daysSinceLastActivity: null },
      exams: [],
      review: { dueToday: 0, frequentLapses: [] },
      weakSkills: [],
      suggestedActions: [],
    });
  });

  it('suggests actions with the target types rag-api accepts, and no other', () => {
    // Every action the rules can produce: none without due cards, the review
    // action with them, whatever else the learner has.
    const types = [0, 1, 18].flatMap((dueToday) =>
      [rich, { ...rich, exams: [], lapses: [], targetLevel: null }].flatMap(
        (facts) => {
          const summary = assembleCoachSummary({ ...facts, dueToday });
          return [summary, pickCoachSummary(summary)].flatMap((sent) =>
            sent.suggestedActions.map(({ target }) => target.type),
          );
        },
      ),
    );
    // `oneOf('review')` in ai/services/rag-api/src/chat/chat-request.ts.
    expect([...new Set(types)]).toEqual(['review']);
    expect(types).toHaveLength(8);
  });

  it('pickCoachSummary drops every key outside the allowlist, at any depth', () => {
    const clean = assembleCoachSummary(rich);
    const noisy = {
      ...clean,
      userId: 7,
      email: 'lan@example.com',
      lessons: { ...clean.lessons, lastActivityAt: now.toISOString() },
      exams: clean.exams.map((exam) => ({
        ...exam,
        attemptId: 31,
        finishedAt: now.toISOString(),
        skills: exam.skills.map((skill) => ({ ...skill, total: 50 })),
      })),
      review: { ...clean.review, cardIds: [1, 2] },
      suggestedActions: clean.suggestedActions.map((action) => ({
        ...action,
        userId: 7,
        target: { ...action.target, href: '/review?user=7' },
      })),
    };
    expect(pickCoachSummary(noisy)).toEqual(clean);
  });
});
