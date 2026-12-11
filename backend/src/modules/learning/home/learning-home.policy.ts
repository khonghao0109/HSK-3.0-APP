import type { LearningPathLevel } from '../path/learning-path.policy';

/** Most recent run of consecutive local learning days, days as `YYYY-MM-DD`. */
export type LearningDayRun = {
  lastDay: string;
  runLength: number;
};

function previousDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date - 1))
    .toISOString()
    .slice(0, 10);
}

/**
 * Q13 streak: the most recent run still counts while its last day is today
 * or yesterday (the learner has not studied yet today); otherwise it broke.
 */
export function countStreak(
  run: LearningDayRun | null,
  todayLocal: string,
): number {
  if (run === null) return 0;
  if (run.lastDay === todayLocal || run.lastDay === previousDay(todayLocal)) {
    return run.runLength;
  }
  return 0;
}

/**
 * GĐ5 M2.12c: Home of a topic course picks only among that course's lessons.
 * Levels and each lesson's state stay as the per-Level path computed them.
 */
export function keepCourseLessons(
  levels: readonly LearningPathLevel[],
  lessonIds: ReadonlySet<number>,
): LearningPathLevel[] {
  return levels.map((level) => ({
    ...level,
    lessons: level.lessons.filter((lesson) => lessonIds.has(lesson.id)),
  }));
}
