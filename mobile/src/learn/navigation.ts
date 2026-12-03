import { router } from 'expo-router';

/** Open a lesson route; locked lessons show lesson-locked.html. */
export function openLesson(lesson: { id: number; title: string }, meta: string, locked = false) {
  router.push({
    pathname: '/lesson/[id]',
    params: { id: String(lesson.id), title: lesson.title, meta, ...(locked ? { locked: '1' } : {}) },
  });
}
