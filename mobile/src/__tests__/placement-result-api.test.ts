/** The A.6b calls after the test: result, review and apply (M7.7c Pha B). */
import { ContractError } from '../api/client';
import { applyPlacement, latestPlacementResult, placementResult, placementReview } from '../placement/placement-api';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const result = {
  id: 7,
  status: 'completed',
  completedAt: meta.timestamp,
  durationSeconds: 760,
  recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
  recommendedBand: null,
  atLeast: false,
  confidence: 'sufficient',
  confidenceReasons: [],
  finishReason: 'converged',
  answeredCount: 9,
  correctCount: 6,
  skills: [{ skill: 'reading', answered: 9, correct: 6 }],
  applied: { appliedAt: null, learningPlanId: null },
  currentGoal: null,
};
const KEY = '6f1b7e0a-2c41-4a57-9d0e-8b3f5a1c2d4e';

function fakeSession(response: () => Response | Promise<Response>) {
  return { request: jest.fn(async (_path: string, _init?: RequestInit) => response()) };
}
const sent = (session: ReturnType<typeof fakeSession>) => {
  const [path, init] = session.request.mock.calls[0] ?? [];
  return [init?.method ?? 'GET', path, init?.body === undefined ? undefined : JSON.parse(String(init.body))];
};

describe('placement result calls', () => {
  it('reads the latest result, or null before any', async () => {
    const session = fakeSession(() => ok(null));
    await expect(latestPlacementResult(session)).resolves.toBeNull();
    expect(sent(session)).toEqual(['GET', '/onboarding/placements/latest-result', undefined]);
  });

  it('reads one result', async () => {
    const session = fakeSession(() => ok(result));
    await expect(placementResult(session, 7)).resolves.toMatchObject({ id: 7, correctCount: 6 });
    expect(sent(session)).toEqual(['GET', '/onboarding/placements/7/result', undefined]);
  });

  it('reads the review', async () => {
    const session = fakeSession(() => ok({ id: 7, items: [] }));
    await expect(placementReview(session, 7)).resolves.toEqual({ id: 7, items: [] });
    expect(sent(session)).toEqual(['GET', '/onboarding/placements/7/review', undefined]);
  });

  it.each([12, null])('applies with the goal the learner saw (%s) and the caller’s key', async (expectedGoalId) => {
    const session = fakeSession(() => ok({ placementId: 7, goal: { id: 12 }, learningPlan: { id: 21 } }, 201));
    await applyPlacement(session, 7, { idempotencyKey: KEY, expectedGoalId });
    expect(sent(session)).toEqual(['POST', '/onboarding/placements/7/apply', { idempotencyKey: KEY, expectedGoalId }]);
  });

  it('refuses a result that carries an answer key', async () => {
    const session = fakeSession(() => ok({ ...result, correctAnswer: { optionId: 'o1' } }));
    await expect(placementResult(session, 7)).rejects.toBeInstanceOf(ContractError);
  });
});
