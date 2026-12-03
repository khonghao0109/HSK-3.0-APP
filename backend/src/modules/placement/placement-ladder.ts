/**
 * M2.3a: the placement staircase (docs/product/placement-spec.md §2.2–§2.7).
 * Pure: no I/O, no clock, no randomness. The service feeds it the answered
 * rungs in order and persists what it returns.
 */

/** Q373: no early stop (converged/floor) before this many answers. */
export const PLACEMENT_MIN_QUESTIONS = 8;
export const PLACEMENT_MAX_QUESTIONS = 20;
/** §2.1: a rung is usable only with at least this many eligible questions. */
export const PLACEMENT_MIN_POOL_PER_RUNG = 6;
/** §2.2: never start above HSK2. */
const START_RUNG_CAP = 2;

export type LadderAnswer = { rung: number; isCorrect: boolean };

export type PlacementFinishReason =
  | 'converged'
  | 'floor'
  | 'ceiling'
  | 'max_questions'
  | 'bank_exhausted';

export type PlacementConfidence = 'sufficient' | 'provisional';

export type PlacementConfidenceReason =
  | 'too_few_questions'
  | 'ceiling_reached'
  | 'not_converged'
  | 'bank_exhausted';

export type PlacementReversal = {
  /** 1-based index of the answer where the direction changed. */
  index: number;
  rung: number;
  /** peak: wrong after a right answer; valley: right after a wrong answer. */
  kind: 'peak' | 'valley';
};

export type PlacementStep =
  | { finishReason: null; nextRung: number }
  | { finishReason: PlacementFinishReason; nextRung: null };

export type PlacementSummary = {
  estimate: { rung: number; atLeast: boolean };
  confidence: PlacementConfidence;
  confidenceReasons: PlacementConfidenceReason[];
  reversals: PlacementReversal[];
};

export function placementStartRung(
  goalRung: number | null,
  rMax: number,
): number {
  const wanted =
    goalRung === null ? START_RUNG_CAP : Math.min(goalRung - 1, START_RUNG_CAP);
  return Math.min(Math.max(wanted, 1), rMax);
}

export function placementReversals(
  history: readonly LadderAnswer[],
): PlacementReversal[] {
  const reversals: PlacementReversal[] = [];
  for (let i = 1; i < history.length; i += 1) {
    const current = history[i];
    if (current.isCorrect === history[i - 1].isCorrect) continue;
    reversals.push({
      index: i + 1,
      rung: current.rung,
      kind: current.isCorrect ? 'valley' : 'peak',
    });
  }
  return reversals;
}

/**
 * §2.5 checked in order after each answer; `hasQuestion` tells whether the
 * next rung still has an unused eligible question (bank_exhausted).
 */
export function decidePlacementStep(
  history: readonly LadderAnswer[],
  options: { rMax: number; hasQuestion: (rung: number) => boolean },
): PlacementStep {
  const answered = history.length;
  const last = history[answered - 1];
  if (last === undefined) throw new Error('placement step needs an answer');
  const mayStopEarly = answered >= PLACEMENT_MIN_QUESTIONS;

  if (mayStopEarly && isConverged(history)) return finish('converged');
  if (mayStopEarly && lastTwo(history, (a) => a.rung === 1 && !a.isCorrect)) {
    return finish('floor');
  }
  if (lastTwo(history, (a) => a.rung === options.rMax && a.isCorrect)) {
    return finish('ceiling');
  }
  if (answered >= PLACEMENT_MAX_QUESTIONS) return finish('max_questions');

  const nextRung = last.isCorrect
    ? Math.min(last.rung + 1, options.rMax)
    : Math.max(last.rung - 1, 1);
  if (!options.hasQuestion(nextRung)) return finish('bank_exhausted');
  return { finishReason: null, nextRung };
}

/** §2.6 and §2.7 for a finished attempt. */
export function summarizePlacement(
  history: readonly LadderAnswer[],
  finishReason: PlacementFinishReason,
  rMax: number,
): PlacementSummary {
  const reversals = placementReversals(history);
  const estimate = estimateRung(history, reversals, finishReason, rMax);
  const atEstimate = history.filter((a) => a.rung === estimate.rung).length;

  const reasons: PlacementConfidenceReason[] = [];
  if (history.length < PLACEMENT_MIN_QUESTIONS || atEstimate < 2) {
    reasons.push('too_few_questions');
  }
  if (finishReason === 'ceiling') reasons.push('ceiling_reached');
  if (finishReason === 'max_questions') reasons.push('not_converged');
  if (finishReason === 'bank_exhausted') reasons.push('bank_exhausted');

  return {
    estimate,
    confidence:
      reasons.length === 0 &&
      (finishReason === 'converged' || finishReason === 'floor')
        ? 'sufficient'
        : 'provisional',
    confidenceReasons: reasons,
    reversals,
  };
}

function estimateRung(
  history: readonly LadderAnswer[],
  reversals: readonly PlacementReversal[],
  finishReason: PlacementFinishReason,
  rMax: number,
): { rung: number; atLeast: boolean } {
  switch (finishReason) {
    case 'converged': {
      const [a, b] = reversals.slice(-2);
      return { rung: Math.min(a.rung, b.rung), atLeast: false };
    }
    case 'floor':
      return { rung: 1, atLeast: false };
    case 'ceiling':
      return { rung: rMax, atLeast: true };
    case 'max_questions':
    case 'bank_exhausted': {
      let best = 1;
      const rungs = new Set(history.map((a) => a.rung));
      for (const rung of rungs) {
        const atRung = history.filter((a) => a.rung === rung);
        const correct = atRung.filter((a) => a.isCorrect).length;
        if (atRung.length >= 2 && correct * 2 >= atRung.length && rung > best) {
          best = rung;
        }
      }
      return { rung: best, atLeast: false };
    }
  }
}

/** "Đổi chiều hai lần quanh một cấp": the last two reversals are one rung apart. */
function isConverged(history: readonly LadderAnswer[]): boolean {
  const reversals = placementReversals(history);
  if (reversals.length < 2) return false;
  const [a, b] = reversals.slice(-2);
  return Math.abs(a.rung - b.rung) === 1;
}

function lastTwo(
  history: readonly LadderAnswer[],
  predicate: (answer: LadderAnswer) => boolean,
): boolean {
  return history.length >= 2 && history.slice(-2).every(predicate);
}

function finish(reason: PlacementFinishReason): PlacementStep {
  return { finishReason: reason, nextRung: null };
}
