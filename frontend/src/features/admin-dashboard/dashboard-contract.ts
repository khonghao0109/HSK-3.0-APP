import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

import { ACTIVITY_ACTIONS, SCORE_BUCKETS, SKILLS } from './dashboard-values';

/** M5.5 (api.md A.15). Kéo Zod nên CHỈ server code import. */
const count = z.number().int().nonnegative();
const ratio = z.number().min(0).max(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

const learners = z.object({
  activeLearners: count,
  signups: count,
  onboarded: count,
  activationEligible: count,
  activated: count,
  activationRate: ratio.nullable(),
  lessonsStarted: count,
  lessonsCompleted: count,
  lessonCompletionRate: ratio.nullable(),
  completingLearners: count,
});
const exams = z.object({
  submissions: count,
  averageScore: z.number().min(0).max(100).nullable(),
});
const statusCount = z.object({ draft: count, published: count });

export const dashboardSchema = backendEnvelope(
  z.object({
    range: z.object({
      from: day,
      to: day,
      previousFrom: day,
      previousTo: day,
    }),
    learners,
    previousLearners: learners,
    exams,
    previousExams: exams,
    scoreDistribution: z.array(
      z.object({ bucket: z.enum(SCORE_BUCKETS), count }),
    ),
    skills: z.array(
      z.object({
        skill: z.enum(SKILLS),
        questions: count,
        correct: count,
        correctRate: ratio,
      }),
    ),
    content: z.object({
      words: z.array(
        z.object({
          levelCode: z.string().min(1),
          total: count,
          missingVi: count,
        }),
      ),
      lessons: statusCount,
      exercises: statusCount,
      listeningQuestionsWithoutAudio: count,
      failedImports: count,
      failedSchedules: count,
    }),
    operations: z.object({
      stuckMedia: count,
      mediaCleanupRequired: count,
      failedJobs: z.array(z.object({ name: z.string().min(1), count })),
      reminderEmails: z.array(z.object({ date: day, count })),
      reminderOptOuts: count,
      overdueContentReports: count,
    }),
    activity: z.array(
      z.object({
        occurredAt: z.string().datetime(),
        learner: z.string().min(1),
        action: z.enum(ACTIVITY_ACTIONS),
        levelCode: z.string().nullable(),
        content: z.string().nullable(),
        score: count.nullable(),
        maxScore: count.nullable(),
      }),
    ),
  }),
);

export type Dashboard = z.output<typeof dashboardSchema>['data'];
