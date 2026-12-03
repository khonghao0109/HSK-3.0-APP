import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const nextStep = z.enum(['set_goal', 'content_unavailable', 'generate_plan', 'ready']);
const lessonState = z.enum(['done', 'current', 'available', 'locked']);
const courseKind = z.enum(['topic', 'textbook', 'specialty']);
const id = z.number().int();
const percent = z.number().min(0).max(100);

const lesson = z.object({
  state: lessonState,
  id,
  title: z.string(),
  slug: z.string(),
  position: id,
  completionPercent: percent,
});
const pathSchema = z.object({
  nextStep,
  goal: z
    .object({
      learningPurpose: z.enum(['communication', 'study_abroad', 'hsk_exam', 'work']).nullable(),
      targetLevelCode: z.string(),
      targetBand: z.number().int().nullable(),
    })
    .nullable(),
  levels: z.array(
    z.object({
      id,
      code: z.string(),
      name: z.string(),
      orderIndex: z.number().int(),
      lessonCount: z.number().int(),
      completedCount: z.number().int(),
      lessons: z.array(lesson),
    }),
  ),
  nextLesson: z
    .object({ lessonId: id, title: z.string(), slug: z.string(), levelCode: z.string(), position: id })
    .nullable(),
});

const progress = z.object({ completedLessons: z.number().int(), totalLessons: z.number().int() });
const courseSummary = z.object({
  kind: courseKind,
  curriculumVersion: z.string().nullable(),
  description: z.string().nullable(),
  code: z.string(),
  title: z.string(),
  enrolled: z.boolean(),
  isCurrent: z.boolean(),
  progress,
});
const courseList = z.object({ courses: z.array(courseSummary) });
const courseDetail = courseSummary.extend({
  units: z.array(
    z.object({
      gradeNumber: z.number().int().nullable(),
      volume: z.enum(['upper', 'lower']).nullable(),
      levelCode: z.string().nullable(),
      orderIndex: z.number().int(),
      title: z.string(),
      lessons: z.array(lesson),
    }),
  ),
});
const enrollment = z.object({
  status: z.enum(['active', 'left']),
  leftAt: z.string().nullable(),
  courseCode: z.string(),
  isCurrent: z.boolean(),
  enrolledAt: z.string(),
});

const homeSchema = z.object({
  nextStep,
  greetingName: z.string().nullable(),
  dailyGoal: z.object({ targetMinutes: z.number(), minutesToday: z.number() }).nullable(),
  streakDays: z.number().int(),
  continueLesson: z
    .object({
      lessonId: id,
      title: z.string(),
      slug: z.string(),
      levelCode: z.string(),
      position: id,
      completionPercent: percent,
    })
    .nullable(),
  currentCourse: z
    .object({
      kind: courseKind,
      code: z.string(),
      title: z.string(),
      progress,
      nextLesson: z
        .object({ lessonId: id, title: z.string(), slug: z.string(), position: id, completionPercent: percent })
        .nullable(),
    })
    .nullable()
    .optional(),
});

export type NextStep = z.infer<typeof nextStep>;
export type LessonState = z.infer<typeof lessonState>;
export type PathLesson = z.infer<typeof lesson>;
export type LearningPath = z.infer<typeof pathSchema>;
export type LearningHome = z.infer<typeof homeSchema>;
export type CourseSummary = z.infer<typeof courseSummary>;
export type CourseDetail = z.infer<typeof courseDetail>;
export type CourseEnrollment = z.infer<typeof enrollment>;

const contractMatchesOpenApi: [
  Assignable<LearningPath, Schemas['LearningPathResponseDto']>,
  Assignable<Schemas['LearningPathResponseDto'], LearningPath>,
  Assignable<LearningHome, Schemas['LearningHomeResponseDto']>,
  Assignable<Schemas['LearningHomeResponseDto'], LearningHome>,
  Assignable<CourseSummary, Schemas['LearningCourseSummaryDto']>,
  Assignable<Schemas['LearningCourseSummaryDto'], CourseSummary>,
  Assignable<CourseDetail, Schemas['LearningCourseDetailResponseDto']>,
  Assignable<Schemas['LearningCourseDetailResponseDto'], CourseDetail>,
  Assignable<CourseEnrollment, Schemas['LearningCourseEnrollmentResponseDto']>,
  Assignable<Schemas['LearningCourseEnrollmentResponseDto'], CourseEnrollment>,
] = [true, true, true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

export const parseLearningPath = (body: unknown) => successEnvelope(pathSchema).parse(body).data;
export const parseLearningHome = (body: unknown) => successEnvelope(homeSchema).parse(body).data;
export const parseCourseList = (body: unknown) => successEnvelope(courseList).parse(body).data.courses;
export const parseCourseDetail = (body: unknown) => successEnvelope(courseDetail).parse(body).data;
export const parseEnrollment = (body: unknown) => successEnvelope(enrollment).parse(body).data;
