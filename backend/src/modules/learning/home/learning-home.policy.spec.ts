import {
  selectNextLesson,
  type LearningPathLesson,
} from '../path/learning-path.policy';
import { countStreak, keepCourseLessons } from './learning-home.policy';

describe('countStreak', () => {
  const today = '2026-10-07';

  it('[H1] returns 0 without a learning day', () => {
    expect(countStreak(null, today)).toBe(0);
  });

  it('[H2] keeps a run that ends today', () => {
    expect(countStreak({ lastDay: '2026-10-07', runLength: 3 }, today)).toBe(3);
  });

  it('[H3] keeps a run that ended yesterday', () => {
    expect(countStreak({ lastDay: '2026-10-06', runLength: 2 }, today)).toBe(2);
  });

  it('[H4] drops a run that ended the day before yesterday', () => {
    expect(countStreak({ lastDay: '2026-10-05', runLength: 5 }, today)).toBe(0);
  });

  it('[H5] treats the last day of February as yesterday on 1 March', () => {
    expect(
      countStreak({ lastDay: '2026-02-28', runLength: 4 }, '2026-03-01'),
    ).toBe(4);
  });

  it('[H6] treats 31 December as yesterday on 1 January', () => {
    expect(
      countStreak({ lastDay: '2025-12-31', runLength: 6 }, '2026-01-01'),
    ).toBe(6);
  });
});

describe('keepCourseLessons (GĐ5 M2.12c)', () => {
  const lesson = (
    id: number,
    state: LearningPathLesson['state'],
    status: LearningPathLesson['status'] = null,
    lastActivityAt: Date | null = null,
  ): LearningPathLesson => ({
    id,
    title: `L${id}`,
    slug: `l${id}`,
    position: id,
    state,
    completionPercent: 0,
    status,
    lastActivityAt,
  });

  it('[H7] keeps only the lessons of the course, with their level and state', () => {
    const levels = [
      {
        code: 'HSK1',
        orderIndex: 1,
        lessons: [lesson(1, 'done'), lesson(2, 'current')],
      },
      { code: 'HSK2', orderIndex: 2, lessons: [lesson(3, 'locked')] },
    ];
    const own = new Map([
      [2, lesson(2, 'current')],
      [3, lesson(3, 'locked')],
    ]);
    expect(keepCourseLessons(levels, own)).toEqual([
      { code: 'HSK1', orderIndex: 1, lessons: [lesson(2, 'current')] },
      { code: 'HSK2', orderIndex: 2, lessons: [lesson(3, 'locked')] },
    ]);
  });

  it('[H8] a more recent lesson of another topic course is not picked', () => {
    const levels = [
      {
        code: 'HSK1',
        orderIndex: 1,
        lessons: [
          lesson(1, 'current', 'learning', new Date('2026-10-01T00:00:00Z')),
          lesson(9, 'current', 'learning', new Date('2026-10-06T00:00:00Z')),
        ],
      },
    ];
    expect(
      selectNextLesson({
        levels: keepCourseLessons(levels, new Map([[1, levels[0].lessons[0]]])),
        targetLevelOrderIndex: 1,
      }),
    ).toMatchObject({ lessonId: 1 });
  });

  it('[H9] takes the course-path state when the Level marker sits on another course (final review)', () => {
    // Per-Level path: lesson 1 (other course) is current, lesson 2 (this course) locked.
    const levels = [
      {
        code: 'HSK1',
        orderIndex: 1,
        lessons: [lesson(1, 'current'), lesson(2, 'locked')],
      },
    ];
    // Course path of this course: lesson 2 is its first lesson, so current.
    const own = new Map([[2, { ...lesson(2, 'current'), position: 1 }]]);
    expect(
      selectNextLesson({
        levels: keepCourseLessons(levels, own),
        targetLevelOrderIndex: 1,
      }),
    ).toMatchObject({ lessonId: 2, position: 1 });
  });
});
