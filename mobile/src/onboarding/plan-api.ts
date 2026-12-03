import { requestJson } from '../api/client';
import { parseLevels, parseOnboardingStatus, type LearningPurpose } from '../api/onboarding-contract';
import { ApiError, type AuthSession } from '../auth/session';
import { levelForBand } from './goal-model';
import { vietnamDate } from '../learn/format';

type Requester = Pick<AuthSession, 'request'>;

export type PlanInput = {
  purpose: LearningPurpose;
  band: number;
  dailyMinutes: number;
  reminderEnabled: boolean;
  reminderTime: string;
  today: string;
};
export type PlanResult = 'ok' | 'level_unavailable' | 'content_unavailable' | 'conflict';

/** YYYY-MM-DD in Vietnam time. */
export function todayInVietnam(now = new Date()): string {
  const { year, month, day } = vietnamDate(now);
  return `${year}-${month}-${day}`;
}

/** Same steps as the web plan action: resolve level, save goal, generate plan. */
export async function savePlan(session: Requester, input: PlanInput): Promise<PlanResult> {
  const level = levelForBand(await requestJson(session, '/levels', parseLevels), input.band);
  if (!level) return 'level_unavailable';
  try {
    await requestJson(session, '/onboarding/goals', () => null, {
      method: 'POST',
      body: {
        targetLevelId: level.id,
        targetBand: input.band,
        dailyMinutes: input.dailyMinutes,
        learningPurpose: input.purpose,
        reminderEnabled: input.reminderEnabled,
        startDate: input.today,
        ...(input.reminderEnabled ? { reminderTime: input.reminderTime } : {}),
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'level_unavailable';
    throw error;
  }
  try {
    await requestJson(session, '/learning-plans', () => null, { method: 'POST', body: {} });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const status = await requestJson(session, '/onboarding/status', parseOnboardingStatus);
      return status.nextStep === 'content_unavailable' ? 'content_unavailable' : 'conflict';
    }
    throw error;
  }
  return 'ok';
}
