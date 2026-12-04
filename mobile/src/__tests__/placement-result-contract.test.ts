/** A.6b result, review and apply on mobile (M7.7c Pha B): shapes and which keys each may carry. */
import {
  parsePlacementApplied,
  parsePlacementLatestResult,
  parsePlacementResult,
  parsePlacementReview,
} from '../api/placement-result-contract';
import { PLACEMENT_FORBIDDEN_KEYS } from '../api/placement-contract';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const body = (data: unknown) => ({ success: true, data, meta });

const result = {
  id: 7,
  status: 'completed',
  completedAt: '2026-12-04T05:00:00.000Z',
  durationSeconds: 760,
  recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
  recommendedBand: null,
  atLeast: false,
  confidence: 'provisional',
  confidenceReasons: ['too_few_questions'],
  finishReason: 'converged',
  answeredCount: 9,
  correctCount: 6,
  skills: [{ skill: 'reading', answered: 6, correct: 4 }, { skill: 'writing', answered: 3, correct: 2 }],
  applied: { appliedAt: null, learningPlanId: null },
  currentGoal: { id: 11, targetLevelId: 4, targetBand: 4 },
};
const item = {
  index: 1,
  type: 'mcq',
  skill: 'reading',
  content: '我每天早上___牛奶。',
  answers: { options: [{ id: 'o0', text: '喝' }, { id: 'o1', text: '看' }] },
  image: null,
  learnerAnswer: { choice: 'o1' },
  correctAnswer: { optionId: 'o0' },
  isCorrect: false,
  explanation: 'Giải thích 1',
};
const review = { id: 7, items: [item] };
/** Shape of `POST …/apply` (A.6 UserGoal and LearningPlan, as in placement-result.e2e-spec). */
const applied = {
  placementId: 7,
  goal: {
    id: 12, targetLevelId: 3, targetBand: 3, dailyMinutes: 15, learningPurpose: 'hsk_exam',
    reminderEnabled: false, reminderTime: null, startDate: '2026-12-04', isActive: true,
    createdAt: meta.timestamp, updatedAt: meta.timestamp,
    targetLevel: { id: 3, code: 'HSK3', name: 'HSK 3', minBand: 3, maxBand: 3 },
  },
  learningPlan: {
    id: 21, targetLevelId: 3, targetBand: 3, generatedFromPlacementId: 7, status: 'active',
    startDate: '2026-12-04', endDate: null, createdAt: meta.timestamp, updatedAt: meta.timestamp,
    targetLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
    items: [{ id: 1, orderIndex: 1, scheduledDate: '2026-12-04', status: 'pending', lesson: { id: 5, title: 'A', description: null, orderIndex: 1, slug: 'a' } }],
  },
};

/** Keys that tell the answer or the ladder state; `correctCount` belongs to the result. */
const NEVER_ON_RESULT = PLACEMENT_FORBIDDEN_KEYS.filter((key) => key !== 'correctCount');
/** The review shows the key, the verdict and the explanation (Q378), nothing of the bank or ladder. */
const NEVER_ON_REVIEW = ['contentHash', 'questionId', 'questionVersion', 'rung', 'levelId', 'levelCode', 'score', 'correctCount', 'recommendedLevelId', 'detailSnapshot', 'seed'];

describe('placement result contract', () => {
  it('reads a result, and the latest one or none', () => {
    expect(parsePlacementResult(body(result))).toEqual(result);
    expect(parsePlacementLatestResult(body(result))).toEqual(result);
    expect(parsePlacementLatestResult(body(null))).toBeNull();
  });

  it('refuses a result that is not completed or misses what the screen shows', () => {
    expect(() => parsePlacementResult(body({ ...result, status: 'in_progress' }))).toThrow();
    expect(() => parsePlacementResult(body({ ...result, confidence: 'high' }))).toThrow();
    const { correctCount: _gone, ...missing } = result;
    expect(() => parsePlacementResult(body(missing))).toThrow();
    expect(() => parsePlacementResult(body(null))).toThrow();
  });

  it.each(NEVER_ON_RESULT)('refuses a result that carries "%s" anywhere in it', (key) => {
    const tainted = { ...result, skills: [{ ...result.skills[0], [key]: 'x' }] };
    expect(() => parsePlacementResult(body(tainted))).toThrow();
    expect(() => parsePlacementLatestResult(body(tainted))).toThrow();
  });

  it('reads the review with the answers and explanations A.6b gives for it', () => {
    expect(parsePlacementReview(body(review))).toEqual(review);
    const others = {
      id: 7,
      items: [
        { ...item, index: 2, type: 'true_false', answers: {}, learnerAnswer: { value: true }, correctAnswer: { value: false } },
        { ...item, index: 3, type: 'fill_blank', answers: {}, learnerAnswer: { text: '喝' }, correctAnswer: { acceptedTexts: ['喝'], caseSensitive: false }, explanation: null },
        { ...item, index: 4, type: 'arrange_sentence', answers: { tokens: [{ id: 't1', text: '我' }] }, learnerAnswer: { order: ['t1'] }, correctAnswer: { tokenIds: ['t1'] }, image: { mediaId: 9, kind: 'image' } },
      ],
    };
    expect(parsePlacementReview(body(others))).toEqual(others);
  });

  it.each(NEVER_ON_REVIEW)('refuses a review that carries "%s" anywhere in it', (key) => {
    expect(() => parsePlacementReview(body({ id: 7, items: [{ ...item, [key]: 'x' }] }))).toThrow();
    expect(() => parsePlacementReview(body({ id: 7, items: [{ ...item, correctAnswer: { optionId: 'o0', [key]: 'x' } }] }))).toThrow();
  });

  it.each(['correctAnswer', 'explanation', 'isCorrect', 'optionId', 'tokenIds', 'acceptedTexts'])(
    'refuses "%s" in the options of a review item: the key only comes in its own field',
    (key) => {
      const tainted = { ...item, answers: { options: [{ id: 'o0', text: '喝', [key]: 'x' }] } };
      expect(() => parsePlacementReview(body({ id: 7, items: [tainted] }))).toThrow();
    },
  );

  it('refuses a key of another shape in the correct answer', () => {
    expect(() => parsePlacementReview(body({ id: 7, items: [{ ...item, correctAnswer: { answer: 'o0' } }] }))).toThrow();
    expect(() => parsePlacementReview(body({ id: 7, items: [{ ...item, correctAnswer: { optionId: 'o0', value: true } }] }))).toThrow();
  });

  it('reads what apply returns', () => {
    expect(parsePlacementApplied(body(applied))).toEqual({ placementId: 7, goal: { id: 12 }, learningPlan: { id: 21 } });
  });

  it('refuses an apply reply without the new goal, or with a question key in it', () => {
    expect(() => parsePlacementApplied(body({ placementId: 7, learningPlan: { id: 21 } }))).toThrow();
    expect(() => parsePlacementApplied(body({ ...applied, learningPlan: { ...applied.learningPlan, correctAnswer: 'x' } }))).toThrow();
  });
});
