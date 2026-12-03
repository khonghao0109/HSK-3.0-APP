import type { LearningPath, PathLesson } from '../api/learning-contract';

/** Q61 (web nextStepAfter): the next lesson of the same Level by position; null after its last one. */
export function nextStepAfter(path: LearningPath, lessonId: number): { lesson: PathLesson; levelCode: string } | null {
  for (const level of path.levels) {
    const lessons = [...level.lessons].sort((a, b) => a.position - b.position);
    const index = lessons.findIndex((lesson) => lesson.id === lessonId);
    if (index === -1) continue;
    const lesson = lessons[index + 1];
    return lesson ? { lesson, levelCode: level.code } : null;
  }
  return null;
}
