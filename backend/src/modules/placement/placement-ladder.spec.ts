import {
  PLACEMENT_MAX_QUESTIONS,
  PLACEMENT_MIN_QUESTIONS,
  decidePlacementStep,
  placementStartRung,
  summarizePlacement,
  type LadderAnswer,
} from './placement-ladder';

/** Replays an answer pattern (true = đúng) from a start rung, as the server does. */
function run(
  pattern: boolean[],
  rMax: number,
  start = 2,
  hasQuestion: (rung: number) => boolean = () => true,
) {
  const history: LadderAnswer[] = [];
  let rung = start;
  for (const isCorrect of pattern) {
    history.push({ rung, isCorrect });
    const step = decidePlacementStep(history, { rMax, hasQuestion });
    if (step.finishReason !== null) {
      return {
        history,
        finishReason: step.finishReason,
        asked: history.length,
      };
    }
    rung = step.nextRung;
  }
  return { history, finishReason: null, asked: history.length, nextRung: rung };
}

describe('placement ladder (spec §2.2–§2.8, Q373, Q377, Q381)', () => {
  describe('start rung §2.2', () => {
    it.each([
      [null, 3, 2],
      [1, 3, 1],
      [2, 3, 1],
      [4, 3, 2],
      [7, 3, 2],
      [3, 1, 1],
    ])('goal rung %p with R_max %p starts at %p', (goal, rMax, start) => {
      expect(placementStartRung(goal, rMax)).toBe(start);
    });
  });

  describe('one up, one down §2.3', () => {
    it('moves up after a correct answer and down after a wrong one, clamped to 1..R_max', () => {
      expect(run([true], 3).nextRung).toBe(3);
      expect(run([false], 3).nextRung).toBe(1);
      expect(run([true, true], 3).nextRung).toBe(3);
      expect(run([false, false], 3).nextRung).toBe(1);
    });
  });

  describe('stop rules §2.5 with the 8-question floor (Q373)', () => {
    it('example A: Đ,S,Đ,S… does not stop before 8 answers, then converges', () => {
      const result = run(
        [true, false, true, false, true, false, true, false, true],
        3,
      );
      expect(result).toMatchObject({ finishReason: 'converged', asked: 8 });
      expect(summarizePlacement(result.history, 'converged', 3)).toMatchObject({
        estimate: { rung: 2, atLeast: false },
        confidence: 'sufficient',
        confidenceReasons: [],
      });
    });

    it('example B: Đ,Đ,S,Đ,Đ,S,Đ,S converges at 8 on HSK2, sufficient', () => {
      const result = run(
        [true, true, false, true, true, false, true, false],
        3,
      );
      expect(result).toMatchObject({ finishReason: 'converged', asked: 8 });
      const summary = summarizePlacement(result.history, 'converged', 3);
      expect(summary.estimate).toEqual({ rung: 2, atLeast: false });
      expect(summary.confidence).toBe('sufficient');
      expect(summary.reversals).toEqual([
        { index: 3, rung: 3, kind: 'peak' },
        { index: 4, rung: 2, kind: 'valley' },
        { index: 6, rung: 3, kind: 'peak' },
        { index: 7, rung: 2, kind: 'valley' },
        { index: 8, rung: 3, kind: 'peak' },
      ]);
    });

    it('example C: Đ,Đ,Đ hits the ceiling without the floor, at least HSK3, provisional', () => {
      const result = run([true, true, true, true], 3);
      expect(result).toMatchObject({ finishReason: 'ceiling', asked: 3 });
      expect(summarizePlacement(result.history, 'ceiling', 3)).toMatchObject({
        estimate: { rung: 3, atLeast: true },
        confidence: 'provisional',
        confidenceReasons: ['too_few_questions', 'ceiling_reached'],
      });
    });

    it('floor: two wrong in a row at rung 1 stop only once 8 are answered', () => {
      const result = run(Array<boolean>(20).fill(false), 3);
      expect(result).toMatchObject({ finishReason: 'floor', asked: 8 });
      expect(summarizePlacement(result.history, 'floor', 3)).toMatchObject({
        estimate: { rung: 1, atLeast: false },
        confidence: 'sufficient',
      });
    });

    it('max_questions: 20 answers without convergence, highest rung with ≥ 2 answered and ≥ 50% correct', () => {
      // Đ Đ S S repeated from rung 2 visits 2,3,4,3,…: every peak is 4 and every
      // valley is 2, two rungs apart, so it never converges.
      const pattern = Array.from({ length: 24 }, (_, i) => i % 4 < 2);
      const result = run(pattern, 6);
      expect(result).toMatchObject({
        finishReason: 'max_questions',
        asked: PLACEMENT_MAX_QUESTIONS,
      });
      const summary = summarizePlacement(result.history, 'max_questions', 6);
      expect(summary.confidence).toBe('provisional');
      expect(summary.confidenceReasons).toEqual(['not_converged']);
      // rungs visited: 2,3,4,3 repeating → rung 3 right 50%, rung 2 right 100%, rung 4 wrong 0%
      expect(summary.estimate).toEqual({ rung: 3, atLeast: false });
    });

    it('bank_exhausted: the next rung has no unused question, no floor applied', () => {
      const result = run([true], 3, 2, (rung) => rung !== 3);
      expect(result).toMatchObject({
        finishReason: 'bank_exhausted',
        asked: 1,
      });
      expect(
        summarizePlacement(result.history, 'bank_exhausted', 3),
      ).toMatchObject({
        estimate: { rung: 1, atLeast: false },
        confidence: 'provisional',
        confidenceReasons: ['too_few_questions', 'bank_exhausted'],
      });
    });

    it('max/bank estimate falls back to rung 1 when no rung has 2 answers at ≥ 50%', () => {
      expect(
        summarizePlacement([{ rung: 2, isCorrect: true }], 'bank_exhausted', 3)
          .estimate,
      ).toEqual({ rung: 1, atLeast: false });
    });

    it('sufficient also needs ≥ 2 answers at the estimated rung', () => {
      // converged on rung 1 valley with only one answer at rung 1 is impossible
      // after 8, so check the rule directly
      const history: LadderAnswer[] = [
        ...Array.from({ length: 7 }, () => ({ rung: 3, isCorrect: true })),
        { rung: 3, isCorrect: false },
        { rung: 2, isCorrect: true },
      ];
      const summary = summarizePlacement(history, 'converged', 3);
      expect(summary.estimate.rung).toBe(2);
      expect(summary.confidence).toBe('provisional');
      expect(summary.confidenceReasons).toEqual(['too_few_questions']);
    });

    it('the constants are the spec values', () => {
      expect([PLACEMENT_MIN_QUESTIONS, PLACEMENT_MAX_QUESTIONS]).toEqual([
        8, 20,
      ]);
    });
  });
});
