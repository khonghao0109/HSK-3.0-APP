import { PUBLIC_CONTENT_WHERE } from '../../common/policies/lesson-readiness.policy';
import type { PrismaService } from '../../prisma/prisma.service';
import { resolveCurrentCourseCode } from '../learning/course/learning-course.policy';
import { courseLessonWhere } from '../learning/course/learning-course.reader';
import { isMoreRecent } from '../learning/path/learning-path.policy';

/** The only levels the AI is ever told (chat-spec §6.2). */
export const AI_LEVELS = [
  'HSK1',
  'HSK2',
  'HSK3',
  'HSK4',
  'HSK5',
  'HSK6',
  'HSK7_9',
] as const;
export type AiLevel = (typeof AI_LEVELS)[number];

export function toAiLevel(code: string | null | undefined): AiLevel | null {
  return AI_LEVELS.find((level) => level === code) ?? null;
}

/** The lesson's own level, else the grade of its textbook unit (7–9 is one level). */
export function levelOfLesson(lesson: {
  levelCode: string | null;
  gradeNumber: number | null;
}): AiLevel | null {
  const grade = lesson.gradeNumber;
  return (
    toAiLevel(lesson.levelCode) ??
    (grade === null
      ? null
      : toAiLevel(grade >= 7 && grade <= 9 ? 'HSK7_9' : `HSK${String(grade)}`))
  );
}

/**
 * The level the learner studies (Q398, product owner 07/12/2026): the level
 * of the lesson of their current course they were last active on, whatever
 * its status or its place on the path. Without any activity in the course, or
 * when that lesson has no level: the level recommended by the latest completed
 * placement, else the target of the active goal, else `HSK1`.
 */
export function pickLearnerLevel(input: {
  /** Progress rows of lessons of the current course; empty without a course. */
  studied: readonly { lastActivityAt: Date | null; level: AiLevel | null }[];
  placement: AiLevel | null;
  goal: AiLevel | null;
}): AiLevel {
  let latest: (typeof input.studied)[number] | null = null;
  for (const row of input.studied)
    if (isMoreRecent(row.lastActivityAt, latest?.lastActivityAt ?? null))
      latest = row;
  return latest?.level ?? input.placement ?? input.goal ?? 'HSK1';
}

/** Reads what `pickLearnerLevel` decides on. Read-only, five queries. */
export async function resolveLearnerLevel(
  prisma: PrismaService,
  userId: number,
): Promise<AiLevel> {
  const [courses, enrollments, placement, goal] = await Promise.all([
    prisma.course.findMany({
      where: PUBLIC_CONTENT_WHERE,
      select: { id: true, code: true },
    }),
    prisma.courseEnrollment.findMany({
      where: { userId },
      select: {
        status: true,
        isCurrent: true,
        course: { select: { code: true } },
      },
    }),
    prisma.placementAttempt.findFirst({
      where: { userId, status: 'completed' },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      select: { recommendedLevel: { select: { code: true } } },
    }),
    prisma.userGoal.findFirst({
      where: { userId, isActive: true },
      orderBy: { id: 'desc' },
      select: { targetLevel: { select: { code: true } } },
    }),
  ]);
  const code = resolveCurrentCourseCode(
    enrollments.map((enrollment) => ({
      courseCode: enrollment.course.code,
      status: enrollment.status,
      isCurrent: enrollment.isCurrent,
    })),
    new Set(courses.map((course) => course.code)),
  );
  const course = courses.find((row) => row.code === code);
  // Only the newest row is needed, so the path of the course is not loaded.
  const latest =
    course === undefined
      ? null
      : await prisma.progress.findFirst({
          where: {
            userId,
            lastActivityAt: { not: null },
            lesson: { is: courseLessonWhere(course.id) },
          },
          orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
          select: {
            lastActivityAt: true,
            lesson: {
              select: {
                level: { select: { code: true } },
                courseUnit: { select: { gradeNumber: true } },
              },
            },
          },
        });
  return pickLearnerLevel({
    studied:
      latest === null
        ? []
        : [
            {
              lastActivityAt: latest.lastActivityAt,
              level: levelOfLesson({
                levelCode: latest.lesson.level?.code ?? null,
                gradeNumber: latest.lesson.courseUnit?.gradeNumber ?? null,
              }),
            },
          ],
    placement: toAiLevel(placement?.recommendedLevel?.code),
    goal: toAiLevel(goal?.targetLevel.code),
  });
}
