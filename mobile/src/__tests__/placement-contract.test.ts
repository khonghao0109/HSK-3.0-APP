/** A.6b on mobile (M7.7c Pha A): shapes, R1/R11 forbidden keys, and how each failure is read. */
import {
  parsePlacementAbandon,
  parsePlacementAnswer,
  parsePlacementCurrent,
  parsePlacementView,
} from '../api/placement-contract';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const body = (data: unknown) => ({ success: true, data, meta });
const question = {
  key: 'q-abc',
  index: 3,
  type: 'mcq',
  skill: 'reading',
  content: '我每天早上___牛奶。',
  answers: { options: [{ id: 'o1', text: '喝' }, { id: 'o2', text: '看' }] },
  image: null,
};
const view = {
  id: 7,
  status: 'in_progress',
  startedAt: meta.timestamp,
  expiresAt: '2026-12-05T00:00:00.000Z',
  serverNow: meta.timestamp,
  answeredCount: 2,
  maxQuestions: 20,
  question,
};
const answered = { id: 7, accepted: true, replayed: false, answeredCount: 3, status: 'in_progress', nextQuestion: question };

/** docs/api/api.md A.6b "Không bao giờ có trong response" (= backend/test/placement.e2e-spec.ts). */
const NEVER = [
  'correctAnswer', 'explanation', 'acceptedTexts', 'caseSensitive', 'tokenIds', 'optionId', 'isCorrect',
  'contentHash', 'questionId', 'questionVersion', 'rung', 'levelId', 'levelCode', 'score', 'correctCount',
  'recommendedLevelId', 'detailSnapshot', 'seed',
];

describe('placement contract', () => {
  it('reads the attempt a create or a resume returns', () => {
    expect(parsePlacementView(body(view))).toEqual(view);
  });

  it('reads the current attempt, or none', () => {
    expect(parsePlacementCurrent(body(view))).toEqual(view);
    expect(parsePlacementCurrent(body(null))).toBeNull();
  });

  it('reads an accepted answer and an abandoned attempt', () => {
    expect(parsePlacementAnswer(body(answered))).toEqual(answered);
    expect(parsePlacementAbandon(body({ id: 7, status: 'abandoned' }))).toEqual({ id: 7, status: 'abandoned' });
  });

  it('refuses a body that is not the A.6b shape', () => {
    expect(() => parsePlacementAnswer(body({ ...answered, accepted: false }))).toThrow();
    expect(() => parsePlacementView(body({ ...view, status: 'paused' }))).toThrow();
    expect(() => parsePlacementView(body(null))).toThrow();
  });

  it.each(NEVER)('refuses a question view that carries "%s" anywhere in it', (key) => {
    const leaking = { ...view, question: { ...question, answers: { options: [{ id: 'o1', text: '喝', [key]: true }] } } };
    expect(() => parsePlacementView(body(leaking))).toThrow();
    expect(() => parsePlacementCurrent(body({ ...view, [key]: 1 }))).toThrow();
    expect(() => parsePlacementAnswer(body({ ...answered, nextQuestion: { ...question, [key]: 'x' } }))).toThrow();
    expect(() => parsePlacementAbandon(body({ id: 7, status: 'abandoned', [key]: 'x' }))).toThrow();
  });
});
