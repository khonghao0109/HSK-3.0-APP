import {
  PUBLIC_TOPIC_WHERE,
  buildAnyLessonReadyWhere,
  buildLessonReadyWhere,
  isLessonReady,
} from './lesson-readiness.policy';

const PUBLIC_TOPIC = {
  status: 'published',
  deletedAt: null,
  NOT: {
    type: 'key_text',
    lesson: {
      is: {
        courseUnit: {
          is: { course: { is: { keyTextVisible: false } } },
        },
      },
    },
  },
};

describe('PUBLIC_TOPIC_WHERE (Q363)', () => {
  it('hides key_text topics of a course whose key text is switched off', () => {
    expect(PUBLIC_TOPIC_WHERE).toEqual(PUBLIC_TOPIC);
  });

  it('keeps topics of lessons without a course unit: NOT matches no courseUnit', () => {
    // Prisma `is` on a null relation is false, so NOT(...) is true (D1).
    expect(PUBLIC_TOPIC_WHERE.NOT.lesson.is.courseUnit).toEqual({
      is: { course: { is: { keyTextVisible: false } } },
    });
  });
});

describe('lesson readiness policy', () => {
  const ready = {
    status: 'published',
    deletedAt: null,
    levelStatus: 'published',
    levelDeletedAt: null,
    publishedTopicCount: 1,
    publishedStoryCount: 0,
  } as const;

  it('requires a public lesson, public parent level and an instructional block', () => {
    expect(isLessonReady(ready)).toBe(true);
    expect(isLessonReady({ ...ready, status: 'draft' })).toBe(false);
    expect(isLessonReady({ ...ready, deletedAt: new Date() })).toBe(false);
    expect(isLessonReady({ ...ready, levelStatus: 'draft' })).toBe(false);
    expect(isLessonReady({ ...ready, levelDeletedAt: new Date() })).toBe(false);
    expect(
      isLessonReady({
        ...ready,
        publishedTopicCount: 0,
        publishedStoryCount: 0,
      }),
    ).toBe(false);
    expect(
      isLessonReady({
        ...ready,
        publishedTopicCount: 0,
        publishedStoryCount: 1,
      }),
    ).toBe(true);
  });

  it('builds the shared Prisma predicate used by public APIs and onboarding', () => {
    expect(buildLessonReadyWhere({ levelId: 7 })).toEqual({
      levelId: 7,
      status: 'published',
      deletedAt: null,
      level: { is: { status: 'published', deletedAt: null } },
      OR: [
        { topics: { some: PUBLIC_TOPIC } },
        { stories: { some: { status: 'published', deletedAt: null } } },
      ],
    });
  });
});

describe('buildAnyLessonReadyWhere (ADR-009 C3b-1)', () => {
  const PUBLIC = { status: 'published', deletedAt: null };
  const where = buildAnyLessonReadyWhere({ id: 5 });
  const parentRule = where.AND?.[2];

  it('keeps the caller filter, the public lesson rule and the instructional block', () => {
    expect(where.AND?.[0]).toEqual({ id: 5 });
    expect(where.AND?.[1]).toEqual({
      ...PUBLIC,
      OR: [{ topics: { some: PUBLIC_TOPIC } }, { stories: { some: PUBLIC } }],
    });
  });

  it('accepts a lesson with a public Level, whatever its unit', () => {
    expect(parentRule).toEqual({
      OR: [
        { levelId: { not: null }, level: { is: PUBLIC } },
        {
          levelId: null,
          courseUnit: { is: { ...PUBLIC, course: { is: PUBLIC } } },
        },
      ],
    });
  });
});
