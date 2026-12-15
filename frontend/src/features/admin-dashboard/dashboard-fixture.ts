import type { Dashboard } from './dashboard-contract';

const learners: Dashboard['learners'] = {
  activeLearners: 12458,
  signups: 40,
  onboarded: 31,
  activationEligible: 20,
  activated: 9,
  activationRate: 0.45,
  lessonsStarted: 100,
  lessonsCompleted: 24851,
  lessonCompletionRate: 0.686,
  completingLearners: 70,
};

/** Dữ liệu test của trang Tổng quan (không dùng trong app). */
export const DASHBOARD: Dashboard = {
  range: {
    from: '2026-12-01',
    to: '2026-12-14',
    previousFrom: '2026-11-17',
    previousTo: '2026-11-30',
  },
  learners,
  previousLearners: {
    ...learners,
    activeLearners: 10504,
    lessonsCompleted: 24851,
    lessonCompletionRate: 0.75,
  },
  exams: { submissions: 8, averageScore: 78.4 },
  previousExams: { submissions: 0, averageScore: null },
  scoreDistribution: [
    { bucket: '90-100', count: 2 },
    { bucket: '80-89', count: 4 },
    { bucket: '70-79', count: 1 },
    { bucket: '60-69', count: 0 },
    { bucket: '0-59', count: 1 },
  ],
  skills: [
    { skill: 'listening', questions: 100, correct: 78, correctRate: 0.78 },
    { skill: 'writing', questions: 50, correct: 32, correctRate: 0.64 },
  ],
  content: {
    words: [{ levelCode: 'HSK1', total: 500, missingVi: 3 }],
    lessons: { draft: 2, published: 50 },
    exercises: { draft: 0, published: 1200 },
    listeningQuestionsWithoutAudio: 4,
    failedImports: 0,
    failedSchedules: 1,
  },
  operations: {
    stuckMedia: 0,
    mediaCleanupRequired: 0,
    failedJobs: [
      { name: 'mail.study-reminders', count: 2 },
      { name: '=HYPERLINK("x")', count: 1 },
    ],
    reminderEmails: Array.from({ length: 9 }, (_, index) => ({
      date: `2026-12-0${String(index + 1)}`,
      count: index + 1,
    })),
    reminderOptOuts: 5,
    overdueContentReports: 3,
  },
  activity: [
    {
      occurredAt: '2026-12-14T03:24:00.000Z',
      learner: 'Nguyễn M. A.',
      action: 'lesson_completed',
      levelCode: 'HSK3',
      content: 'Bài 12: Du lịch',
      score: 92,
      maxScore: 100,
    },
    {
      occurredAt: '2026-12-14T02:41:00.000Z',
      learner: 'Học viên',
      action: 'login',
      levelCode: null,
      content: null,
      score: null,
      maxScore: null,
    },
  ],
};
