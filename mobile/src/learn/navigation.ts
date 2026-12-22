import { router } from 'expo-router';

// `navigate`, not `push`: a second quick tap finds the screen already on top and opens no copy.

/** Open a course's trail, or the course list without a code. */
export const openCourses = (code?: string) => router.navigate(code === undefined ? '/courses' : `/courses/${encodeURIComponent(code)}`);

/** Open a lesson route; locked lessons show lesson-locked.html. */
export const openLesson = (lesson: { id: number; title?: string }, meta: string, locked = false) =>
  router.navigate(lessonRoute(lesson, meta, locked));

/** "Bài tiếp theo": the next lesson takes the finished run's place, so back leads to the finished lesson. */
export const replaceWithLesson = (lesson: { id: number; title: string }, meta: string, locked: boolean) =>
  router.replace(lessonRoute(lesson, meta, locked));

const lessonRoute = (lesson: { id: number; title?: string }, meta: string, locked: boolean) => ({
  pathname: '/lesson/[id]' as const,
  params: { id: String(lesson.id), ...(lesson.title === undefined ? {} : { title: lesson.title }), meta, ...(locked ? { locked: '1' } : {}) },
});

/** Pops back to the lesson underneath; only without one in the stack does the lesson replace this screen. */
export const backToLesson = (lessonId: number) => router.dismissTo({ pathname: '/lesson/[id]', params: { id: String(lessonId) } });

/** Chi tiết từ; `navigate`, so related words stack while a double tap opens one screen. */
export const openReviewSession = () => router.navigate('/review/session');

export const openHanzi = (hanzi: string) => router.navigate({ pathname: '/dictionary/hanzi/[hanzi]', params: { hanzi } });
/** Tra từ with `q` in its box, already searched for (Q562). */
export const openSearch = (q: string) => router.navigate({ pathname: '/dictionary', params: { q } });
export const openWord = (id: number) => router.navigate({ pathname: '/dictionary/[id]', params: { id: String(id) } });

/** Kiểm tra of a lesson; also where a lesson without questions is completed. */
export const openQuiz = (lessonId: number) => router.navigate({ pathname: '/quiz/[lessonId]', params: { lessonId: String(lessonId) } });

/** Thi thử: the list, the intro of one test, the room, the result and the review of one attempt, the history. */
export const openExams = () => router.navigate('/exam');
export const openExam = (testId: number) => router.navigate(`/exam/${testId}`);
export const openExamRoom = (attemptId: number) => router.navigate(`/exam/attempt/${attemptId}`);
/** `from`: the history, so that back on the result returns to it instead of the intro of the test. */
export const openExamResult = (attemptId: number, from?: 'history') => router.navigate(`/exam/result/${attemptId}${from ? `?from=${from}` : ''}`);
/** `questionKey` (Q476): the review opens on that question, as the web's `?q=`. */
export const openExamReview = (attemptId: number, questionKey?: string) =>
  router.navigate(`/exam/review/${attemptId}${questionKey ? `?q=${encodeURIComponent(questionKey)}` : ''}`);
export const openExamHistory = () => router.navigate('/exam/history');

/** "Phát âm" and "Hỗ trợ" on Home (Q530): the tab itself, like the tab bar, with a hint line or at one section. */
export const openPronunciation = () => router.replace({ pathname: '/dictionary', params: { from: 'phat-am' } });
export const openSupport = () => router.replace({ pathname: '/profile', params: { section: 'yeu-cau-ho-tro' } });

/** Trợ lý AI: the conversation list, then a new conversation or one of the list (chat-spec §1.3: only while the status says so). */
export const openAssistant = () => router.navigate('/assistant');

/** Tra từ bằng camera (M7.5b Pha B1): from "Nhận diện chữ" on Home and the camera of Tra từ. */
export const openOcr = () => router.navigate('/ocr');

/** Tra bằng chữ viết tay (M7.5a): the Viết tay tab of Nhận diện chữ, the mockup's #viet-tay. */
export const openHandwriting = () => router.navigate({ pathname: '/ocr', params: { tab: 'viet-tay' } });
/** Video (M3.8b, Q473): the list from the Home tile, then one video. */
export const openVideos = () => router.navigate('/videos');
export const openVideo = (id: number) => router.navigate({ pathname: '/videos/[id]', params: { id: String(id) } });
export const openConversation = (id: number | 'new') => router.navigate(`/assistant/${id}`);
/** "Hỏi AI" about one question of a finished mock exam: a new conversation that carries the ids only (chat-spec §6.1). */
export const openAskAboutExam = (attemptId: number, questionKey: string, n: number) =>
  router.navigate({ pathname: '/assistant/[id]', params: { id: 'new', attemptId: String(attemptId), questionKey, n: String(n) } });
/** "Hỏi AI" under an exercise answered wrong: the attempt's id only; `n` is the number the player showed. */
export const openAskAboutExercise = (attemptId: number, n: number) =>
  router.navigate({ pathname: '/assistant/[id]', params: { id: 'new', exerciseAttemptId: String(attemptId), n: String(n) } });
