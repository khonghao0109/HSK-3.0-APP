/** The result, review and profile wording of A.6b on mobile (M7.7c Pha B; web placement-result-model). */
import type { PlacementResult, PlacementReviewItem } from '../api/placement-result-contract';
import {
  applyLabel,
  CONFIDENCE_LABELS,
  CONFIDENCE_REASONS,
  goalRungOf,
  placementDuration,
  radarPoint,
  recommendedLabel,
  recommendedRung,
  resultSummary,
  reviewAnswerText,
  reviewOptions,
  skillPercent,
  skillSummary,
} from '../placement/placement-result-model';

const result: PlacementResult = {
  id: 7,
  status: 'completed',
  completedAt: '2026-12-03T20:00:00.000Z',
  durationSeconds: 760,
  recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
  recommendedBand: null,
  atLeast: false,
  confidence: 'sufficient',
  confidenceReasons: [],
  finishReason: 'converged',
  answeredCount: 9,
  correctCount: 6,
  skills: [
    { skill: 'reading', answered: 6, correct: 4 },
    { skill: 'writing', answered: 3, correct: 1 },
  ],
  applied: { appliedAt: null, learningPlanId: null },
  currentGoal: { id: 11, targetLevelId: 4, targetBand: 4 },
};
const upper = { ...result, recommendedLevel: { id: 7, code: 'HSK7_9', name: 'HSK 7–9' }, recommendedBand: 8 };

describe('placement result wording', () => {
  it('names the confidence and why a result is provisional (Q381)', () => {
    expect(CONFIDENCE_LABELS).toEqual({ sufficient: 'Đủ tin cậy', provisional: 'Kết quả tạm' });
    expect(CONFIDENCE_REASONS).toEqual({
      too_few_questions: 'Bạn mới làm ít câu nên kết quả chưa chắc chắn.',
      ceiling_reached: 'Bạn đã tới cấp cao nhất hiện có câu hỏi, nên trình độ thật có thể cao hơn.',
      not_converged: 'Các câu trả lời chưa ổn định quanh một cấp.',
      bank_exhausted: 'Đã hết câu hỏi phù hợp trước khi xác định được cấp.',
    });
  });

  it('names the recommended level, by band above HSK 6', () => {
    expect([recommendedLabel(result), recommendedRung(result)]).toEqual(['HSK 3', 3]);
    expect([recommendedLabel(upper), recommendedRung(upper)]).toEqual(['HSK 8', 8]);
  });

  it('reads the goal rung from its band, else from its level', () => {
    const levels = [{ id: 4, code: 'HSK4', name: 'HSK 4', orderIndex: 4, minBand: 4, maxBand: 4 }];
    expect(goalRungOf({ id: 1, targetLevelId: 9, targetBand: 8 }, levels)).toBe(8);
    expect(goalRungOf({ id: 1, targetLevelId: 4, targetBand: null }, levels)).toBe(4);
    expect(goalRungOf({ id: 1, targetLevelId: 5, targetBand: null }, levels)).toBeNull();
    expect(goalRungOf(null, levels)).toBeNull();
  });

  it('says when the recommendation is below the goal', () => {
    expect(applyLabel(result, 4)).toBe('Học từ HSK 3 (thấp hơn mục tiêu HSK 4)');
    expect(applyLabel(result, 3)).toBe('Bắt đầu học HSK 3');
    expect(applyLabel(result, null)).toBe('Bắt đầu học HSK 3');
    expect(applyLabel(upper, 9)).toBe('Học từ HSK 8 (thấp hơn mục tiêu HSK 9)');
  });

  it('shows the working time as a clock', () => {
    expect([placementDuration(760), placementDuration(59), placementDuration(3_725), placementDuration(-4)]).toEqual([
      '12:40',
      '00:59',
      '1:02:05',
      '00:00',
    ]);
  });

  it('counts right answers per skill asked, never a mark out of 100 (Q383)', () => {
    expect(skillSummary(result.skills)).toBe('Đọc hiểu 4/6 câu đúng, Viết 1/3 câu đúng.');
    expect(result.skills.map(skillPercent)).toEqual([67, 33]);
    expect(skillPercent({ skill: 'listening', answered: 0, correct: 0 })).toBe(0);
  });

  it('places one radar axis per skill, whatever their number', () => {
    expect(radarPoint(0, 4, 96)).toEqual([160, 54]);
    expect(radarPoint(1, 4, 96)).toEqual([256, 150]);
    expect(radarPoint(1, 2, 96)).toEqual([160, 246]);
    for (const count of [1, 2, 3, 4]) {
      for (let index = 0; index < count; index += 1) expect(radarPoint(index, count, 96).every(Number.isFinite)).toBe(true);
    }
  });

  it('sums up the latest result in one line for Hồ sơ, dated in Vietnam', () => {
    expect(resultSummary(result)).toBe('HSK 3 · Đủ tin cậy · 04/12/2026');
    expect(resultSummary({ ...upper, atLeast: true, confidence: 'provisional' })).toBe('Ít nhất HSK 8 · Kết quả tạm · 04/12/2026');
  });
});

const base = { index: 1, skill: 'reading', content: 'q', image: null, explanation: null, isCorrect: false } as const;
const mcq: PlacementReviewItem = {
  ...base,
  type: 'mcq',
  answers: { options: [{ id: 'o0', text: '喝' }, { id: 'o1', text: '看' }] },
  learnerAnswer: { choice: 'o1' },
  correctAnswer: { optionId: 'o0' },
};
const arrange: PlacementReviewItem = {
  ...base,
  type: 'arrange_sentence',
  answers: { tokens: [{ id: 't0', text: '我' }, { id: 't1', text: '好' }] },
  learnerAnswer: { order: ['t1', 't0'] },
  correctAnswer: { tokenIds: ['t0', 't1'] },
};

describe('placement review wording', () => {
  it('marks what the learner chose and what was right', () => {
    expect(reviewOptions(mcq)).toEqual([
      { id: 'o0', text: '喝', chosen: false, correct: true },
      { id: 'o1', text: '看', chosen: true, correct: false },
    ]);
    expect(reviewOptions({ ...base, type: 'true_false', answers: {}, learnerAnswer: { value: false }, correctAnswer: { value: false } })).toEqual([
      { id: 'true', text: 'Đúng', chosen: false, correct: false },
      { id: 'false', text: 'Sai', chosen: true, correct: true },
    ]);
    expect(reviewOptions(arrange)).toBeNull();
  });

  it('writes out typed and arranged answers', () => {
    expect(reviewAnswerText(arrange, arrange.learnerAnswer)).toBe('好我');
    expect(reviewAnswerText(arrange, arrange.correctAnswer)).toBe('我好');
    expect(reviewAnswerText(arrange, { acceptedTexts: ['喝', '吃'] })).toBe('喝 hoặc 吃');
    expect(reviewAnswerText(arrange, { text: '喝' })).toBe('喝');
    expect(reviewAnswerText(arrange, { value: true })).toBe('Đúng');
    expect(reviewAnswerText(mcq, mcq.correctAnswer)).toBe('喝');
    expect(reviewAnswerText(arrange, { tokenIds: ['t9'] })).toBeNull();
    expect(reviewAnswerText(arrange, null)).toBeNull();
  });
});
