import { Injectable } from '@nestjs/common';
import { ExerciseType } from '@prisma/client';

import type {
  ApiSuccessResponse,
  PaginationMeta,
} from '../../../common/interfaces/api-response.interface';
import { buildAnyLessonReadyWhere } from '../../../common/policies/lesson-readiness.policy';
import { PrismaService } from '../../../prisma/prisma.service';
import { EXAM_LEVEL_CODES } from '../../exam/exam-list.model';
import { PUBLIC_LESSON_EXERCISE_WHERE } from '../public-exercise.policy';
import type {
  ListMistakesQueryDto,
  MistakeItemDto,
  MistakeSummaryDto,
  MistakeSummaryQueryDto,
} from './dto/mistakes.dto';
import {
  compareMistakes,
  matchesMistakeStatus,
  readDetailVerdicts,
  readSnapshotForMistakes,
  summariseAttempts,
  type MistakeAttemptRow,
  type SnapshotForMistakes,
  type SnapshotQuestionRef,
} from './mistakes.model';

type Filters = {
  source?: ListMistakesQueryDto['source'];
  status: ListMistakesQueryDto['status'];
  lessonId?: number;
  levelCode?: string;
};

/**
 * M3.6 (R8, Q453, Q454): the caller's wrong answers, read from the immutable
 * attempt history. Read-only: it never writes a row, so "fixed" is derived on
 * every read instead of being stored.
 *
 * shortcut: aggregates the caller's attempts in memory (2 queries); measured
 * 11/12/2026 at p95 52 ms (list) and 60 ms (summary) for 1,900 attempts over
 * 300 exercises. Move the aggregation to SQL if one learner gets far bigger.
 */
@Injectable()
export class MistakesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: number,
    query: ListMistakesQueryDto,
  ): Promise<ApiSuccessResponse<MistakeItemDto[], PaginationMeta>> {
    const items = await this.collect(userId, query);
    const start = (query.page - 1) * query.limit;
    return {
      success: true,
      data: items.slice(start, start + query.limit),
      meta: {
        page: query.page,
        limit: query.limit,
        total: items.length,
        totalPages: Math.ceil(items.length / query.limit),
      },
    };
  }

  async summary(
    userId: number,
    query: MistakeSummaryQueryDto,
  ): Promise<ApiSuccessResponse<MistakeSummaryDto>> {
    const items = await this.collect(userId, query);
    const lessons = new Map<
      number,
      { id: number; title: string; orderIndex: number; count: number }
    >();
    const levels = new Map<string, number>();
    for (const item of items) {
      if (item.lesson) {
        const entry = lessons.get(item.lesson.id) ?? {
          ...item.lesson,
          count: 0,
        };
        entry.count += 1;
        lessons.set(item.lesson.id, entry);
      }
      if (item.levelCode !== null) {
        levels.set(item.levelCode, (levels.get(item.levelCode) ?? 0) + 1);
      }
    }
    const levelRank = (code: string) => {
      const index = (EXAM_LEVEL_CODES as readonly string[]).indexOf(code);
      return index === -1 ? EXAM_LEVEL_CODES.length : index;
    };
    return {
      success: true,
      data: {
        total: items.length,
        lessons: [...lessons.values()].sort(
          (a, b) => a.orderIndex - b.orderIndex || a.id - b.id,
        ),
        levels: [...levels.entries()]
          .map(([levelCode, count]) => ({ levelCode, count }))
          .sort(
            (a, b) =>
              levelRank(a.levelCode) - levelRank(b.levelCode) ||
              a.levelCode.localeCompare(b.levelCode),
          ),
      },
    };
  }

  /** Every mistake matching the filters, in list order. */
  private async collect(
    userId: number,
    filters: Filters,
  ): Promise<MistakeItemDto[]> {
    const [lessons, exams] = await Promise.all([
      filters.source === 'exam' ? [] : this.collectLessons(userId, filters),
      filters.source === 'lesson' ? [] : this.collectExams(userId, filters),
    ]);
    return [...lessons, ...exams].sort(compareMistakes);
  }

  private async collectLessons(
    userId: number,
    filters: Filters,
  ): Promise<MistakeItemDto[]> {
    const attempts = await this.prisma.lessonExerciseAttempt.findMany({
      where: { userId, submittedAt: { not: null }, isCorrect: { not: null } },
      select: {
        id: true,
        exerciseId: true,
        attemptNumber: true,
        isCorrect: true,
        submittedAt: true,
      },
    });
    const stats = summariseAttempts(
      attempts.map((attempt) => ({
        id: attempt.id,
        itemId: attempt.exerciseId,
        order: attempt.attemptNumber,
        isCorrect: attempt.isCorrect === true,
        // Both filtered to non-null above.
        at: attempt.submittedAt ?? new Date(0),
      })),
    ).filter((entry) => matchesMistakeStatus(entry.fixed, filters.status));
    if (stats.length === 0) return [];

    const exercises = await this.prisma.lessonExercise.findMany({
      where: {
        id: { in: stats.map((entry) => entry.itemId) },
        // Retyped after the miss (Q531): never graded again, so never fixed.
        type: { not: ExerciseType.speaking_repeat },
        AND: [
          PUBLIC_LESSON_EXERCISE_WHERE,
          {
            lesson: {
              is: buildAnyLessonReadyWhere(
                filters.lessonId === undefined ? {} : { id: filters.lessonId },
              ),
            },
          },
        ],
      },
      select: {
        id: true,
        type: true,
        prompt: true,
        lesson: {
          select: {
            id: true,
            title: true,
            orderIndex: true,
            level: { select: { code: true } },
            courseUnit: { select: { level: { select: { code: true } } } },
          },
        },
      },
    });
    const exerciseById = new Map(exercises.map((row) => [row.id, row]));

    const items: MistakeItemDto[] = [];
    for (const entry of stats) {
      const exercise = exerciseById.get(entry.itemId);
      if (!exercise) continue;
      const lesson = exercise.lesson;
      const levelCode =
        lesson.level?.code ?? lesson.courseUnit?.level?.code ?? null;
      if (filters.levelCode !== undefined && levelCode !== filters.levelCode)
        continue;
      items.push({
        source: 'lesson',
        id: exercise.id,
        type: exercise.type,
        skill: null,
        // Only the prompt: content can hold the answer (arrange tokens in
        // order, matching pairs), and `answer` never leaves the server.
        preview: exercise.prompt,
        wrongCount: entry.wrongCount,
        lastWrongAt: entry.lastWrongAt,
        fixed: entry.fixed,
        levelCode,
        lesson: {
          id: lesson.id,
          title: lesson.title,
          orderIndex: lesson.orderIndex,
        },
        test: null,
        ai: { attemptId: entry.latestWrongId, questionKey: null },
      });
    }
    return items;
  }

  /**
   * Q453/Q454: answered exam questions graded wrong, by `questionId` across the
   * caller's graded attempts, read from each attempt's frozen snapshot and its
   * `Result`. An attempt not graded yet (a timed-out attempt whose result page
   * was never opened) has no `Result` and is left out: this route never grades.
   */
  private async collectExams(
    userId: number,
    filters: Filters,
  ): Promise<MistakeItemDto[]> {
    // Exam questions belong to no lesson.
    if (filters.lessonId !== undefined) return [];

    // A Result exists only for a submitted or timed-out attempt and that status
    // can no longer change (DB triggers), so no status filter is needed here.
    const results = await this.prisma.result.findMany({
      where: { userId, attemptId: { not: null } },
      select: {
        createdAt: true,
        detailJson: true,
        attempt: {
          select: {
            id: true,
            submittedAt: true,
            snapshot: { select: { payload: true } },
          },
        },
      },
    });
    const graded = results
      .flatMap((result) =>
        result.attempt
          ? [
              {
                attemptId: result.attempt.id,
                at: result.attempt.submittedAt ?? result.createdAt,
                snapshot: readSnapshotForMistakes(
                  result.attempt.snapshot?.payload,
                ),
                verdicts: readDetailVerdicts(result.detailJson),
              },
            ]
          : [],
      )
      .sort(
        (a, b) => a.at.getTime() - b.at.getTime() || a.attemptId - b.attemptId,
      );
    if (graded.length === 0) return [];

    // Q453: a blank (no row, or a JSON null answer) never enters nor fixes the book.
    const answers = await this.prisma.examAnswer.findMany({
      where: { attemptId: { in: graded.map((entry) => entry.attemptId) } },
      select: { attemptId: true, snapshotQuestionKey: true, answer: true },
    });
    const answered = new Set(
      answers
        .filter((row) => row.answer !== null)
        .map((row) => `${row.attemptId}:${row.snapshotQuestionKey}`),
    );

    const occurrences: Array<{
      attemptId: number;
      question: SnapshotQuestionRef;
      test: SnapshotForMistakes['test'];
    }> = [];
    const rows: MistakeAttemptRow[] = [];
    graded.forEach((attempt, rank) => {
      for (const question of attempt.snapshot.questions) {
        const isCorrect = attempt.verdicts.get(question.key);
        if (isCorrect === undefined) continue;
        if (!answered.has(`${attempt.attemptId}:${question.key}`)) continue;
        rows.push({
          id: occurrences.length,
          itemId: question.questionId,
          order: rank + 1,
          isCorrect,
          at: attempt.at,
        });
        occurrences.push({
          attemptId: attempt.attemptId,
          question,
          test: attempt.snapshot.test,
        });
      }
    });

    const items: MistakeItemDto[] = [];
    for (const entry of summariseAttempts(rows)) {
      if (!matchesMistakeStatus(entry.fixed, filters.status)) continue;
      const { attemptId, question, test } = occurrences[entry.latestWrongId];
      const levelCode = test?.levelCode ?? null;
      if (filters.levelCode !== undefined && levelCode !== filters.levelCode)
        continue;
      items.push({
        source: 'exam',
        id: question.questionId,
        type: question.type,
        skill: question.skill,
        // The question text frozen in the snapshot; never answers or the key.
        preview: question.content,
        wrongCount: entry.wrongCount,
        lastWrongAt: entry.lastWrongAt,
        fixed: entry.fixed,
        levelCode,
        lesson: null,
        test: test ? { id: test.id, title: test.title } : null,
        ai: { attemptId, questionKey: question.key },
      });
    }
    return items;
  }
}
