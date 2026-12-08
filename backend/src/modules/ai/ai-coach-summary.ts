import { Prisma } from '@prisma/client';

import type { PrismaService } from '../../prisma/prisma.service';
import { examHistoryWhere } from '../exam/exam-history.model';
import { EXAM_SAVE_GRACE_SECONDS } from '../exam/exam.service';
import {
  addLocalDays,
  localDateOf,
  localMidnight,
} from '../learning/review/review-calendar';
import { readReviewSettings } from '../learning/review/review-preferences';
import { activeCardWhere } from '../learning/review/review-queue';
import { toAiLevel } from './ai-learner-level';

/**
 * chat-spec §7: the de-identified learning figures of a coach turn. Every key
 * is an allowlist entry; adding one means changing the spec first.
 */
export type AiCoachSummary = {
  currentLevel: string;
  targetLevel: string | null;
  lessons: {
    completed: number;
    inProgress: number;
    daysSinceLastActivity: number | null;
  };
  exams: {
    level: string;
    daysAgo: number;
    skills: { skill: string; score: number }[];
  }[];
  review: { dueToday: number; frequentLapses: string[] };
  weakSkills: string[];
  suggestedActions: {
    id: string;
    label: string;
    target: { type: 'review' };
  }[];
};

/** Q399 / chat-spec §7 (product owner 07/12/2026); to be tuned after M7.4c6. */
const EXAMS = 3;
const WEAK_BELOW_PERCENT = 60;
const LAPSE_WORDS = 5;
const MIN_LAPSES = 2;
const DAY_MS = 86_400_000;

export type CoachSummaryFacts = {
  now: Date;
  /** Day differences are counted on the learner's calendar. */
  timezone: string;
  currentLevel: string;
  targetLevel: string | null;
  lessons: {
    completed: number;
    inProgress: number;
    lastActivityAt: Date | null;
  };
  exams: {
    level: string;
    finishedAt: Date;
    skills: { skill: string; score: number; total: number }[];
  }[];
  dueToday: number;
  lapses: string[];
};

const percent = (score: number, total: number) =>
  Math.round((100 * score) / total);

/** Pure: facts in, exactly the §7 object out. No date, name or id. */
export function assembleCoachSummary(facts: CoachSummaryFacts): AiCoachSummary {
  const today = localDateOf(facts.now, facts.timezone);
  const daysSince = (instant: Date) =>
    Math.max(
      0,
      Math.round(
        (Date.parse(today) - Date.parse(localDateOf(instant, facts.timezone))) /
          DAY_MS,
      ),
    );

  const totals = new Map<string, { score: number; total: number }>();
  const exams = facts.exams.map((exam) => {
    // A skill without any point to win says nothing.
    const skills = exam.skills.filter(({ total }) => total > 0);
    for (const { skill, score, total } of skills) {
      const sum = totals.get(skill) ?? { score: 0, total: 0 };
      totals.set(skill, {
        score: sum.score + score,
        total: sum.total + total,
      });
    }
    return {
      level: exam.level,
      daysAgo: daysSince(exam.finishedAt),
      skills: skills.map(({ skill, score, total }) => ({
        skill,
        score: percent(score, total),
      })),
    };
  });
  const weakSkills = [...totals]
    .map(([skill, sum]) => ({ skill, score: percent(sum.score, sum.total) }))
    .filter(({ score }) => score < WEAK_BELOW_PERCENT)
    .sort((left, right) => left.score - right.score)
    .map(({ skill }) => skill);

  return {
    currentLevel: facts.currentLevel,
    targetLevel: facts.targetLevel,
    lessons: {
      completed: facts.lessons.completed,
      inProgress: facts.lessons.inProgress,
      daysSinceLastActivity:
        facts.lessons.lastActivityAt === null
          ? null
          : daysSince(facts.lessons.lastActivityAt),
    },
    exams,
    review: { dueToday: facts.dueToday, frequentLapses: facts.lapses },
    weakSkills,
    // The backend chooses by rule, the model only picks from this list (§7).
    // The spec names no other rule yet. rag-api refuses a `target.type` it
    // does not know (ai/services/rag-api/src/chat/chat-request.ts), so a new
    // type goes into that file in the same change, or every coach turn is a
    // 400 there. ai-coach-summary.spec.ts pins the set.
    suggestedActions:
      facts.dueToday > 0
        ? [
            {
              id: 'a1',
              label: `Ôn ${String(facts.dueToday)} thẻ đến hạn`,
              target: { type: 'review' },
            },
          ]
        : [],
  };
}

/**
 * The allowlist itself: copies the §7 keys one by one, so a key added to the
 * loader by mistake never reaches rag-api. `buildRagRequest` sends only this.
 */
export function pickCoachSummary(summary: AiCoachSummary): AiCoachSummary {
  return {
    currentLevel: summary.currentLevel,
    targetLevel: summary.targetLevel,
    lessons: {
      completed: summary.lessons.completed,
      inProgress: summary.lessons.inProgress,
      daysSinceLastActivity: summary.lessons.daysSinceLastActivity,
    },
    exams: summary.exams.map((exam) => ({
      level: exam.level,
      daysAgo: exam.daysAgo,
      skills: exam.skills.map(({ skill, score }) => ({ skill, score })),
    })),
    review: {
      dueToday: summary.review.dueToday,
      frequentLapses: [...summary.review.frequentLapses],
    },
    weakSkills: [...summary.weakSkills],
    suggestedActions: summary.suggestedActions.map((action) => ({
      id: action.id,
      label: action.label,
      target: { type: action.target.type },
    })),
  };
}

/**
 * Reads the facts of one learner (read-only, eight queries at most) and
 * assembles the summary. `currentLevel` is the level of the turn.
 */
export async function loadCoachSummary(
  prisma: PrismaService,
  userId: number,
  now: Date,
  currentLevel: string,
): Promise<AiCoachSummary> {
  // The same timezone and level filter as the review screen, so the number
  // of due cards is the one the learner sees there.
  const { timezone, levelCodes } = await readReviewSettings(prisma, userId);
  const tomorrow = localMidnight(
    addLocalDays(localDateOf(now, timezone), 1),
    timezone,
  );
  const cards = activeCardWhere(userId, levelCodes);
  const [goal, progress, attempts, dueToday, lapses] = await Promise.all([
    prisma.userGoal.findFirst({
      where: { userId, isActive: true },
      orderBy: { id: 'desc' },
      select: { targetLevel: { select: { code: true } } },
    }),
    prisma.progress.groupBy({
      by: ['status'],
      where: { userId, status: { in: ['done', 'learning'] } },
      _count: { _all: true },
      _max: { lastActivityAt: true },
    }),
    // Finished and graded, read-only: an attempt past its time that nobody
    // opened yet has no result and nothing to say.
    prisma.examAttempt.findMany({
      where: {
        ...examHistoryWhere(userId, now, EXAM_SAVE_GRACE_SECONDS),
        result: { isNot: null },
      },
      orderBy: { id: 'desc' },
      take: EXAMS,
      select: {
        id: true,
        submittedAt: true,
        expiresAt: true,
        result: {
          select: {
            skillScores: {
              orderBy: { skill: 'asc' },
              select: { skill: true, score: true, total: true },
            },
          },
        },
      },
    }),
    prisma.reviewCard.count({ where: { ...cards, dueAt: { lt: tomorrow } } }),
    prisma.reviewCard.findMany({
      where: { ...cards, lapses: { gte: MIN_LAPSES } },
      orderBy: [{ lapses: 'desc' }, { id: 'asc' }],
      take: LAPSE_WORDS,
      select: { word: { select: { hanzi: true } } },
    }),
  ]);
  // Only the level code of each frozen exam, not the whole snapshot.
  const levels =
    attempts.length === 0
      ? []
      : await prisma.$queryRaw<{ attemptId: number; level: string | null }[]>`
          SELECT "attemptId", payload #>> '{test,levelCode}' AS "level"
          FROM "ExamAttemptSnapshot"
          WHERE "attemptId" IN (${Prisma.join(attempts.map(({ id }) => id))})`;
  const levelOf = new Map(levels.map((row) => [row.attemptId, row.level]));
  const count = (status: 'done' | 'learning') =>
    progress.find((row) => row.status === status)?._count._all ?? 0;
  const lastActivity = progress
    .map((row) => row._max.lastActivityAt)
    .filter((at): at is Date => at !== null)
    .sort((left, right) => right.getTime() - left.getTime());

  return assembleCoachSummary({
    now,
    timezone,
    currentLevel,
    targetLevel: toAiLevel(goal?.targetLevel.code),
    lessons: {
      completed: count('done'),
      inProgress: count('learning'),
      lastActivityAt: lastActivity[0] ?? null,
    },
    exams: attempts.flatMap((attempt) => {
      const level = toAiLevel(levelOf.get(attempt.id));
      return level === null
        ? []
        : [
            {
              level,
              finishedAt: attempt.submittedAt ?? attempt.expiresAt,
              skills: attempt.result?.skillScores ?? [],
            },
          ];
    }),
    dueToday,
    lapses: lapses.map(({ word }) => word.hanzi),
  });
}
