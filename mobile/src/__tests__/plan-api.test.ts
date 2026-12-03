import { savePlan, todayInVietnam } from '../onboarding/plan-api';

const meta = { requestId: 'r', timestamp: '2026-12-02T00:00:00.000Z' };
const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });
const levels = [{ id: 7, name: 'HSK 3', orderIndex: 3, code: 'HSK3', minBand: 3, maxBand: 3 }];
const input = {
  purpose: 'hsk_exam' as const,
  band: 3,
  dailyMinutes: 15,
  reminderEnabled: true,
  reminderTime: '19:00',
  today: '2026-12-02',
};

function fakeSession(responses: Record<string, Response>) {
  const calls: { path: string; init?: RequestInit }[] = [];
  return {
    calls,
    request: jest.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      return responses[`${init?.method ?? 'GET'} ${path}`] ?? fail(500, 'X');
    }),
  };
}

describe('savePlan', () => {
  it('saves the goal with the level for the band, then generates the plan', async () => {
    const session = fakeSession({
      'GET /levels': ok(levels),
      'POST /onboarding/goals': ok({}, 201),
      'POST /learning-plans': ok({}, 201),
    });
    await expect(savePlan(session, input)).resolves.toBe('ok');
    expect(JSON.parse(String(session.calls[1].init?.body))).toEqual({
      targetLevelId: 7,
      targetBand: 3,
      dailyMinutes: 15,
      learningPurpose: 'hsk_exam',
      reminderEnabled: true,
      startDate: '2026-12-02',
      reminderTime: '19:00',
    });
  });

  it('reports level_unavailable without saving when no level holds the band', async () => {
    const session = fakeSession({ 'GET /levels': ok(levels) });
    await expect(savePlan(session, { ...input, band: 5 })).resolves.toBe('level_unavailable');
    expect(session.calls).toHaveLength(1);
  });

  it('maps a 409 on plan generation to content_unavailable from the status', async () => {
    const session = fakeSession({
      'GET /levels': ok(levels),
      'POST /onboarding/goals': ok({}, 201),
      'POST /learning-plans': fail(409, 'CONFLICT'),
      'GET /onboarding/status': ok({
        hasActiveGoal: true,
        hasActiveLearningPlan: false,
        hasUsableLearningPlan: false,
        hasCompletedPlacement: false,
        nextStep: 'content_unavailable',
      }),
    });
    await expect(savePlan(session, input)).resolves.toBe('content_unavailable');
  });

  it('dates the plan in Vietnam time', () => {
    expect(todayInVietnam(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02');
  });
});
