import { router } from 'expo-router';

// `navigate`, not `push`: a second quick tap finds the screen already on top and opens no copy.

/** Open a course's trail, or the course list without a code. */
export const openCourses = (code?: string) => router.navigate(code === undefined ? '/courses' : `/courses/${encodeURIComponent(code)}`);

/** Open a lesson route; locked lessons show lesson-locked.html. */
export function openLesson(lesson: { id: number; title: string }, meta: string, locked = false) {
  router.navigate({
    pathname: '/lesson/[id]',
    params: { id: String(lesson.id), title: lesson.title, meta, ...(locked ? { locked: '1' } : {}) },
  });
}

/** Pops back to the lesson underneath; only without one in the stack does the lesson replace this screen. */
export const backToLesson = (lessonId: number) => router.dismissTo({ pathname: '/lesson/[id]', params: { id: String(lessonId) } });

/** Kiểm tra of a lesson; also where a lesson without questions is completed. */
export const openQuiz = (lessonId: number) => router.navigate({ pathname: '/quiz/[lessonId]', params: { lessonId: String(lessonId) } });
