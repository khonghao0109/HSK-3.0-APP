import { randomBytes } from 'node:crypto';

import { Injectable, UnauthorizedException } from '@nestjs/common';
import {
  ContentStatus,
  Prisma,
  type PlacementAttempt,
  type Skill,
} from '@prisma/client';

import { sha256CanonicalJson } from '../../common/utils/canonical-json';
import { PrismaService } from '../../prisma/prisma.service';
import { validateExamAnswerShape } from '../exam/exam-answer.validator';
import { ExamQuestionAnswersDto } from '../exam/dto/exam-response.dto';
import { maskArrangeTokens } from '../exam/exam-snapshot.builder';
import { projectAnswers } from '../exam/exam.serializer';
import {
  placementAnswerInvalid,
  placementBankUnavailable,
  placementExpired,
  placementIdempotencyKeyReused,
  placementNotFound,
  placementNotInProgress,
  placementQuestionMismatch,
} from './placement-errors';
import { gradePlacementAnswer } from './placement-grading';
import {
  PLACEMENT_MAX_QUESTIONS,
  PLACEMENT_MIN_POOL_PER_RUNG,
  PLACEMENT_MIN_QUESTIONS,
  decidePlacementStep,
  placementStartRung,
  summarizePlacement,
} from './placement-ladder';
import {
  PLACEMENT_QUESTION_TYPES,
  isSelfContainedQuestion,
  pickPlacementQuestion,
  seededUnitInterval,
} from './placement-question-picker';
import {
  PLACEMENT_ALGORITHM,
  isPlacementSnapshot,
  type PlacementItem,
  type PlacementRung,
  type PlacementSnapshot,
} from './placement-snapshot';

/** §1.2: an attempt not finished within 24 hours of `startedAt` is abandoned. */
export const PLACEMENT_TTL_MS = 24 * 60 * 60 * 1000;
/** §2.4: questions of the last two attempts are avoided when possible. */
const RECENT_ATTEMPTS = 2;
/** §2.1: rungs 1–6 map to HSK1…HSK6; HSK7_9 bands wait for band tags (Q377). */
const RUNG_CODES = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] as const;

export type PlacementQuestionView = {
  key: string;
  index: number;
  type: PlacementItem['type'];
  skill: Skill;
  content: string;
  answers: ExamQuestionAnswersDto;
  image: PlacementItem['presented']['image'];
};

export type PlacementView = {
  id: number;
  status: PlacementAttempt['status'];
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  answeredCount: number;
  maxQuestions: number;
  question: PlacementQuestionView | null;
};

export type PlacementAnswerView = {
  id: number;
  accepted: true;
  replayed: boolean;
  answeredCount: number;
  status: 'in_progress' | 'completed';
  nextQuestion: PlacementQuestionView | null;
};

type Tx = Prisma.TransactionClient;
type Candidate = { id: number; skill: Skill };

@Injectable()
export class PlacementService {
  constructor(private readonly prisma: PrismaService) {}

  async start(
    userId: number,
    idempotencyKey: string,
  ): Promise<{ created: boolean; data: PlacementView }> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await lockActiveUser(tx, userId);

      const replay = await tx.placementAttempt.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
      });
      if (replay) return { created: false, data: toView(replay, now) };

      const live = await tx.placementAttempt.findFirst({
        where: { userId, status: 'in_progress' },
      });
      if (live) {
        if (!isExpired(live, now)) {
          return { created: false, data: toView(live, now) };
        }
        await abandon(tx, live, 'expired');
      }

      const rungs = await this.usableRungs(tx);
      if (rungs.length === 0) throw placementBankUnavailable();
      const rMax = rungs[rungs.length - 1].rung;

      const goal = await tx.userGoal.findFirst({
        where: { userId, isActive: true },
        select: {
          id: true,
          targetLevelId: true,
          targetBand: true,
          targetLevel: { select: { code: true } },
        },
      });
      const start = placementStartRung(
        goal ? rungOfCode(goal.targetLevel.code) : null,
        rMax,
      );
      const snapshot: PlacementSnapshot = {
        algorithm: PLACEMENT_ALGORITHM,
        seed: randomBytes(8).toString('hex'),
        flag: {
          minQuestions: PLACEMENT_MIN_QUESTIONS,
          maxQuestions: PLACEMENT_MAX_QUESTIONS,
        },
        rungs: { min: 1, max: rMax, start, available: rungs },
        goalAtStart: goal
          ? {
              goalId: goal.id,
              targetLevelId: goal.targetLevelId,
              targetBand: goal.targetBand,
            }
          : null,
        items: [],
        reversals: [],
        finishReason: null,
        estimate: null,
        confidence: null,
        confidenceReasons: [],
        skills: {},
        vocabularyEstimate: null,
        grammarEstimate: null,
        abandonReason: null,
      };
      const recentIds = await this.recentQuestionIds(tx, userId);
      const first = await this.serveQuestion(
        tx,
        snapshot,
        start,
        recentIds,
        now,
      );
      if (!first) throw placementBankUnavailable();

      const attempt = await tx.placementAttempt.create({
        data: {
          userId,
          idempotencyKey,
          startedAt: now,
          detailSnapshot: toJson(snapshot),
        },
      });
      return { created: true, data: toView(attempt, now) };
    });
  }

  async current(userId: number): Promise<PlacementView | null> {
    const now = new Date();
    const live = await this.prisma.placementAttempt.findFirst({
      where: { userId, status: 'in_progress' },
    });
    return live && !isExpired(live, now) ? toView(live, now) : null;
  }

  async answer(
    userId: number,
    attemptId: number,
    body: { questionKey: string; answer: unknown; idempotencyKey: string },
  ): Promise<PlacementAnswerView> {
    const now = new Date();
    const outcome = await this.prisma.$transaction(async (tx) => {
      await lockActiveUser(tx, userId);
      const attempt = await lockOwnAttempt(tx, userId, attemptId);
      const snapshot = readSnapshot(attempt);

      const keyed = snapshot.items.find(
        (item) => item.idempotencyKey === body.idempotencyKey,
      );
      if (keyed) {
        if (keyed.answerHash !== answerHash(body)) {
          throw placementIdempotencyKeyReused();
        }
        return {
          kind: 'view' as const,
          view: replayView(attempt, snapshot, keyed),
        };
      }

      if (attempt.status !== 'in_progress') throw placementNotInProgress();
      if (isExpired(attempt, now)) {
        await abandon(tx, attempt, 'expired');
        return { kind: 'expired' as const };
      }

      const pending = snapshot.items[snapshot.items.length - 1];
      if (pending === undefined || pending.answeredAt !== null) {
        throw new Error(
          `placement ${String(attempt.id)} has no pending question`,
        );
      }
      if (pending.key !== body.questionKey) {
        throw placementQuestionMismatch(toView(attempt, now));
      }
      const shape = validateExamAnswerShape(
        { type: pending.type, answers: pending.presented.answers },
        body.answer,
      );
      if (!shape.ok) throw placementAnswerInvalid(shape.field);
      const answer = storedJson(shape.value);

      const isCorrect = gradePlacementAnswer(
        {
          questionId: pending.questionId,
          questionVersion: pending.questionVersion,
          type: pending.type,
          skill: pending.skill,
          content: pending.presented.content,
          answers: pending.presented.answers,
          correctAnswer: pending.correctAnswer,
          explanation: pending.explanation,
        },
        answer,
      );
      pending.answer = answer;
      pending.answeredAt = now.toISOString();
      pending.isCorrect = isCorrect;
      pending.idempotencyKey = body.idempotencyKey;
      pending.answerHash = answerHash(body);
      const skill = snapshot.skills[pending.skill] ?? {
        answered: 0,
        correct: 0,
      };
      skill.answered += 1;
      if (isCorrect) skill.correct += 1;
      snapshot.skills[pending.skill] = skill;

      const history = snapshot.items.map((item) => ({
        rung: item.rung,
        isCorrect: item.isCorrect === true,
      }));
      const pools = new Map<number, Candidate[]>();
      for (const rung of snapshot.rungs.available) {
        pools.set(rung.rung, await this.candidates(tx, rung.levelId));
      }
      const used = new Set(snapshot.items.map((item) => item.questionId));
      const step = decidePlacementStep(history, {
        rMax: snapshot.rungs.max,
        hasQuestion: (rung) =>
          (pools.get(rung) ?? []).some((c) => !used.has(c.id)),
      });

      if (step.finishReason === null) {
        const recentIds = await this.recentQuestionIds(tx, userId, attempt.id);
        await this.serveQuestion(
          tx,
          snapshot,
          step.nextRung,
          recentIds,
          now,
          pools,
        );
        await tx.placementAttempt.update({
          where: { id: attempt.id },
          data: { detailSnapshot: toJson(snapshot) },
        });
        const next = snapshot.items[snapshot.items.length - 1];
        return {
          kind: 'view' as const,
          view: answerView(attempt.id, snapshot, 'in_progress', next, false),
        };
      }

      const summary = summarizePlacement(
        history,
        step.finishReason,
        snapshot.rungs.max,
      );
      snapshot.finishReason = step.finishReason;
      snapshot.reversals = summary.reversals;
      snapshot.estimate = summary.estimate;
      snapshot.confidence = summary.confidence;
      snapshot.confidenceReasons = summary.confidenceReasons;
      const level = snapshot.rungs.available.find(
        (rung) => rung.rung === summary.estimate.rung,
      );
      if (!level) throw new Error('placement estimate has no level');
      await tx.placementAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'completed',
          completedAt: now,
          score: history.filter((a) => a.isCorrect).length,
          recommendedLevelId: level.levelId,
          // §2.6: band only for HSK7_9 rungs, which Q377 does not enable yet.
          recommendedBand: null,
          detailSnapshot: toJson(snapshot),
        },
      });
      return {
        kind: 'view' as const,
        view: answerView(attempt.id, snapshot, 'completed', null, false),
      };
    });
    if (outcome.kind === 'expired') throw placementExpired();
    return outcome.view;
  }

  async abandon(
    userId: number,
    attemptId: number,
  ): Promise<{ id: number; status: 'abandoned' }> {
    return this.prisma.$transaction(async (tx) => {
      await lockActiveUser(tx, userId);
      const attempt = await lockOwnAttempt(tx, userId, attemptId);
      if (attempt.status === 'completed') throw placementNotInProgress();
      if (attempt.status === 'in_progress') {
        await abandon(tx, attempt, 'learner');
      }
      return { id: attempt.id, status: 'abandoned' as const };
    });
  }

  /** §2.1: the longest run HSK1, HSK2, … of published levels with enough questions. */
  private async usableRungs(tx: Tx): Promise<PlacementRung[]> {
    const levels = await tx.level.findMany({
      where: {
        code: { in: [...RUNG_CODES] },
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        deletedAt: null,
      },
      select: { id: true, code: true },
    });
    const rungs: PlacementRung[] = [];
    for (const [index, code] of RUNG_CODES.entries()) {
      const level = levels.find((l) => l.code === code);
      if (!level) break;
      const pool = await this.candidates(tx, level.id);
      if (pool.length < PLACEMENT_MIN_POOL_PER_RUNG) break;
      rungs.push({ rung: index + 1, levelId: level.id, code });
    }
    return rungs;
  }

  /** §2.4 eligibility, evaluated on the live bank each time a question is served. */
  private async candidates(tx: Tx, levelId: number): Promise<Candidate[]> {
    const rows = await tx.question.findMany({
      where: {
        levelId,
        status: ContentStatus.published,
        deletedAt: null,
        level: { status: ContentStatus.published, deletedAt: null },
        skill: { in: ['reading', 'writing'] },
        audioId: null,
        type: { in: [...PLACEMENT_QUESTION_TYPES] },
      },
      select: {
        id: true,
        skill: true,
        type: true,
        answers: true,
        imageId: true,
        tags: { select: { tag: { select: { slug: true } } } },
      },
      orderBy: { id: 'asc' },
    });
    return rows
      .filter((row) =>
        isSelfContainedQuestion({
          type: row.type,
          answers: row.answers,
          imageId: row.imageId,
          tagSlugs: row.tags.map((t) => t.tag.slug),
        }),
      )
      .map((row) => ({ id: row.id, skill: row.skill }));
  }

  private async recentQuestionIds(
    tx: Tx,
    userId: number,
    exceptAttemptId?: number,
  ): Promise<Set<number>> {
    const recent = await tx.placementAttempt.findMany({
      where: {
        userId,
        ...(exceptAttemptId ? { id: { not: exceptAttemptId } } : {}),
      },
      orderBy: { id: 'desc' },
      take: RECENT_ATTEMPTS,
      select: { detailSnapshot: true },
    });
    const ids = new Set<number>();
    for (const row of recent) {
      if (!isPlacementSnapshot(row.detailSnapshot)) continue;
      for (const item of row.detailSnapshot.items) ids.add(item.questionId);
    }
    return ids;
  }

  /** Picks, freezes and appends the next question of `rung`; false when none is left. */
  private async serveQuestion(
    tx: Tx,
    snapshot: PlacementSnapshot,
    rung: number,
    recentIds: ReadonlySet<number>,
    now: Date,
    pools?: ReadonlyMap<number, Candidate[]>,
  ): Promise<boolean> {
    const level = snapshot.rungs.available.find((r) => r.rung === rung);
    if (!level) return false;
    const index = snapshot.items.length + 1;
    const skillCounts = new Map<Skill, number>(
      Object.entries(snapshot.skills).map(([skill, stats]) => [
        skill as Skill,
        stats.answered,
      ]),
    );
    const picked = pickPlacementQuestion(
      pools?.get(rung) ?? (await this.candidates(tx, level.levelId)),
      {
        usedIds: new Set(snapshot.items.map((item) => item.questionId)),
        recentIds,
        index,
        skillCounts,
        random: seededUnitInterval(snapshot.seed, index),
      },
    );
    if (!picked) return false;

    const question = await tx.question.findUniqueOrThrow({
      where: { id: picked.id },
      select: {
        id: true,
        version: true,
        contentHash: true,
        type: true,
        skill: true,
        content: true,
        answers: true,
        correctAnswer: true,
        explanation: true,
        image: { select: { id: true, type: true } },
        tags: { select: { tag: { select: { slug: true } } } },
      },
    });
    let draw = 0;
    const masked = maskArrangeTokens(
      question.answers,
      question.correctAnswer,
      (max) =>
        Math.floor(
          seededUnitInterval(
            `${snapshot.seed}:arrange:${String(index)}`,
            draw++,
          ) * max,
        ),
    );
    snapshot.items.push({
      index,
      key: `pq_${randomBytes(12).toString('hex')}`,
      rung,
      levelId: level.levelId,
      questionId: question.id,
      questionVersion: question.version,
      contentHash: question.contentHash,
      skill: question.skill,
      type: question.type,
      tags: question.tags.map((t) => t.tag.slug),
      presented: {
        content: question.content,
        answers: masked.answers,
        image: question.image
          ? { mediaId: question.image.id, kind: question.image.type }
          : null,
      },
      correctAnswer: masked.correctAnswer,
      explanation: question.explanation,
      servedAt: now.toISOString(),
      answer: null,
      answeredAt: null,
      isCorrect: null,
      idempotencyKey: null,
      answerHash: null,
    });
    return true;
  }
}

async function lockActiveUser(tx: Tx, userId: number): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "User"
    WHERE "id" = ${userId} AND "status" = 'active' AND "deletedAt" IS NULL
    FOR UPDATE
  `;
  if (rows.length !== 1)
    throw new UnauthorizedException('Account is not available.');
}

async function lockOwnAttempt(
  tx: Tx,
  userId: number,
  attemptId: number,
): Promise<PlacementAttempt> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "PlacementAttempt"
    WHERE "id" = ${attemptId} AND "userId" = ${userId}
    FOR UPDATE
  `;
  if (rows.length !== 1) throw placementNotFound();
  return tx.placementAttempt.findUniqueOrThrow({ where: { id: attemptId } });
}

async function abandon(
  tx: Tx,
  attempt: PlacementAttempt,
  reason: 'learner' | 'expired',
): Promise<void> {
  const snapshot = readSnapshot(attempt);
  snapshot.abandonReason = reason;
  await tx.placementAttempt.update({
    where: { id: attempt.id },
    data: { status: 'abandoned', detailSnapshot: toJson(snapshot) },
  });
}

function readSnapshot(attempt: PlacementAttempt): PlacementSnapshot {
  if (!isPlacementSnapshot(attempt.detailSnapshot)) {
    throw new Error(`placement ${String(attempt.id)} has no readable snapshot`);
  }
  return attempt.detailSnapshot;
}

function isExpired(attempt: PlacementAttempt, now: Date): boolean {
  return now.getTime() >= expiresAt(attempt).getTime();
}

function expiresAt(attempt: PlacementAttempt): Date {
  return new Date(attempt.startedAt.getTime() + PLACEMENT_TTL_MS);
}

function rungOfCode(code: string): number | null {
  const index = RUNG_CODES.findIndex((c) => c === code);
  if (index >= 0) return index + 1;
  return code === 'HSK7_9' ? 7 : null;
}

function answerHash(body: { questionKey: string; answer: unknown }): string {
  try {
    return sha256CanonicalJson({
      questionKey: body.questionKey,
      answer: body.answer,
    });
  } catch {
    // Too deep to hash: cannot equal any stored hash.
    return '';
  }
}

/** Allow-listed learner projection; never `correctAnswer`, `isCorrect`, ids or rungs. */
function questionView(item: PlacementItem): PlacementQuestionView {
  return {
    key: item.key,
    index: item.index,
    type: item.type,
    skill: item.skill,
    content: item.presented.content,
    answers: projectAnswers(item.type, item.presented.answers),
    image: item.presented.image,
  };
}

function toView(attempt: PlacementAttempt, now: Date): PlacementView {
  const snapshot = readSnapshot(attempt);
  const pending = snapshot.items.find((item) => item.answeredAt === null);
  return {
    id: attempt.id,
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: expiresAt(attempt).toISOString(),
    serverNow: now.toISOString(),
    answeredCount: snapshot.items.filter((item) => item.answeredAt !== null)
      .length,
    maxQuestions: PLACEMENT_MAX_QUESTIONS,
    question:
      attempt.status === 'in_progress' && pending
        ? questionView(pending)
        : null,
  };
}

function answerView(
  id: number,
  snapshot: PlacementSnapshot,
  status: 'in_progress' | 'completed',
  next: PlacementItem | null | undefined,
  replayed: boolean,
): PlacementAnswerView {
  return {
    id,
    accepted: true,
    replayed,
    answeredCount: snapshot.items.filter((item) => item.answeredAt !== null)
      .length,
    status,
    nextQuestion: next ? questionView(next) : null,
  };
}

/** §4.6: the original response of the answer that used this key. */
function replayView(
  attempt: PlacementAttempt,
  snapshot: PlacementSnapshot,
  keyed: PlacementItem,
): PlacementAnswerView {
  const next = snapshot.items[keyed.index];
  const view = answerView(
    attempt.id,
    snapshot,
    next ? 'in_progress' : 'completed',
    next,
    true,
  );
  return { ...view, answeredCount: keyed.index };
}

/** The validated answer as it reads back from the JSON column. */
function storedJson(value: Prisma.InputJsonValue): Prisma.JsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.JsonValue;
}

function toJson(snapshot: PlacementSnapshot): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue;
}
