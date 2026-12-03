import type { MediaType, Prisma, QuestionType, Skill } from '@prisma/client';

import type {
  PlacementConfidence,
  PlacementConfidenceReason,
  PlacementFinishReason,
  PlacementReversal,
} from './placement-ladder';

/** `PlacementAttempt.detailSnapshot`, spec §3.1. Server-only: has the answers. */
export const PLACEMENT_ALGORITHM = 'placement-v1';

/** §1.2: an attempt not finished within 24 hours of `startedAt` is abandoned. */
export const PLACEMENT_TTL_MS = 24 * 60 * 60 * 1000;

export type PlacementPresented = {
  content: string;
  answers: Prisma.JsonValue;
  image: { mediaId: number; kind: MediaType } | null;
};

export type PlacementItem = {
  index: number;
  /** Opaque key the client answers with; never the bank question id. */
  key: string;
  rung: number;
  levelId: number;
  questionId: number;
  questionVersion: number;
  contentHash: string | null;
  skill: Skill;
  type: QuestionType;
  tags: string[];
  presented: PlacementPresented;
  correctAnswer: Prisma.JsonValue;
  explanation: string | null;
  servedAt: string;
  answer: Prisma.JsonValue;
  answeredAt: string | null;
  isCorrect: boolean | null;
  idempotencyKey: string | null;
  /** sha256 of the canonical `{questionKey, answer}` body, for replay checks. */
  answerHash: string | null;
};

export type PlacementRung = { rung: number; levelId: number; code: string };

export type PlacementSnapshot = {
  algorithm: typeof PLACEMENT_ALGORITHM;
  seed: string;
  flag: { minQuestions: number; maxQuestions: number };
  rungs: { min: 1; max: number; start: number; available: PlacementRung[] };
  goalAtStart: {
    goalId: number;
    targetLevelId: number;
    targetBand: number | null;
  } | null;
  items: PlacementItem[];
  reversals: PlacementReversal[];
  finishReason: PlacementFinishReason | null;
  estimate: { rung: number; atLeast: boolean } | null;
  confidence: PlacementConfidence | null;
  confidenceReasons: PlacementConfidenceReason[];
  skills: Partial<Record<Skill, { answered: number; correct: number }>>;
  vocabularyEstimate: null;
  grammarEstimate: null;
  abandonReason: 'learner' | 'expired' | null;
  /** §4.5/§4.6: set once by `apply`; absent on Pha A snapshots. */
  applied?: PlacementApplied | null;
};

/** `apply` outcome; a key replay re-reads this goal and plan. */
export type PlacementApplied = {
  appliedAt: string;
  idempotencyKey: string;
  requestHash: string;
  goalId: number;
  learningPlanId: number;
};

/** Structural check of a stored snapshot; a broken one is a server bug (500). */
export function isPlacementSnapshot(
  value: unknown,
): value is PlacementSnapshot {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.algorithm === PLACEMENT_ALGORITHM &&
    typeof record.seed === 'string' &&
    Array.isArray(record.items) &&
    record.rungs !== null &&
    typeof record.rungs === 'object'
  );
}
