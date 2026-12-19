import 'server-only';

import { cache } from 'react';

import { backend } from '@/lib/api/server-backend';

import {
  currentGoalResponseSchema,
  levelsResponseSchema,
  onboardingStatusResponseSchema,
  type LevelItem,
  type OnboardingStatus,
  type UserGoal,
} from './onboarding-contract';

export async function getOnboardingStatus(
  token: string,
): Promise<OnboardingStatus> {
  const response = await backend.request('/api/v1/onboarding/status', {
    token,
  });
  return onboardingStatusResponseSchema.parse(response).data;
}

/** `cache`: the sidebar and the page share one read per render (Q545). */
export const getCurrentGoal = cache(
  async (token: string): Promise<UserGoal | null> => {
    const response = await backend.request('/api/v1/onboarding/goals/current', {
      token,
    });
    return currentGoalResponseSchema.parse(response).data;
  },
);

/** Q503: levels of the goal step, only those with a ready lesson. */
export async function getGoalLevels(token: string): Promise<LevelItem[]> {
  const response = await backend.request('/api/v1/onboarding/levels', {
    token,
  });
  return levelsResponseSchema.parse(response).data;
}

/** Every published level (exams, videos, dictionary). */
export async function getPublicLevels(token: string): Promise<LevelItem[]> {
  const response = await backend.request('/api/v1/levels', { token });
  return levelsResponseSchema.parse(response).data;
}
