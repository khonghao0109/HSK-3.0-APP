import { PUBLIC_CONTENT_WHERE } from '../../common/policies/lesson-readiness.policy';
import type { PrismaService } from '../../prisma/prisma.service';
import { resolveCurrentCourseCode } from '../learning/course/learning-course.policy';
import { loadCoursePath } from '../learning/course/learning-course.reader';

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

/** A lesson of the course path: its progress and its level. */
export type LevelPathLesson = { status: string | null; level: AiLevel | null };

/**
 * The level the learner studies (product owner, 07/12/2026, "vị trí lộ
 * trình"): where they are on the path of their current course. The search
 * starts at the first unit that holds a lesson with progress (`learning` or
 * `done`), so a learner placed at HSK3 who never opened the HSK1 lessons is
 * not HSK1: the first lesson from there on that is not done, or the last
 * lesson when all of them are. A course without any progress says nothing
 * about the learner: then the level recommended by the latest completed
 * placement, else the target of the active goal, else the level of the
 * course's first lesson, else `HSK1`.
 */
export function pickLearnerLevel(input: {
  /** The current course, units in path order; empty without a course. */
  units: readonly { lessons: readonly LevelPathLesson[] }[];
  placement: AiLevel | null;
  goal: AiLevel | null;
}): AiLevel {
  const started = input.units.findIndex((unit) =>
    unit.lessons.some(
      ({ status }) => status === 'learning' || status === 'done',
    ),
  );
  const lessons = input.units
    .slice(Math.max(started, 0))
    .flatMap((unit) => unit.lessons);
  const studied =
    started === -1
      ? undefined
      : (lessons.find(({ status }) => status !== 'done') ??
        lessons[lessons.length - 1]);
  return (
    studied?.level ??
    input.placement ??
    input.goal ??
    (started === -1 ? lessons[0]?.level : null) ??
    'HSK1'
  );
}

/** Reads what `pickLearnerLevel` decides on. Read-only, eight queries. */
export async function resolveLearnerLevel(
  prisma: PrismaService,
  userId: number,
): Promise<AiLevel> {
  const [courses, enrollments, placement, goal] = await Promise.all([
    prisma.course.findMany({
      where: PUBLIC_CONTENT_WHERE,
      select: { id: true, code: true, kind: true },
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
  const path =
    course === undefined ? [] : await loadCoursePath(prisma, userId, course);
  const levels = new Map(
    (
      await prisma.lesson.findMany({
        where: {
          id: { in: path.flatMap((unit) => unit.lessons.map(({ id }) => id)) },
        },
        select: {
          id: true,
          level: { select: { code: true } },
          courseUnit: { select: { gradeNumber: true } },
        },
      })
    ).map((lesson) => [
      lesson.id,
      levelOfLesson({
        levelCode: lesson.level?.code ?? null,
        gradeNumber: lesson.courseUnit?.gradeNumber ?? null,
      }),
    ]),
  );
  return pickLearnerLevel({
    units: path.map((unit) => ({
      lessons: unit.lessons.map(({ id, status }) => ({
        status,
        level: levels.get(id) ?? null,
      })),
    })),
    placement: toAiLevel(placement?.recommendedLevel?.code),
    goal: toAiLevel(goal?.targetLevel.code),
  });
}
