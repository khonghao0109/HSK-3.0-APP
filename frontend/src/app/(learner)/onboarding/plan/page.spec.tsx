import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { OnboardingStatus } from '@/features/onboarding/onboarding-contract';
import { OnboardingPlanForm } from '@/features/onboarding/onboarding-plan-form';
import {
  getCurrentGoal,
  getOnboardingStatus,
} from '@/features/onboarding/onboarding-service';
import type { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import OnboardingPlanPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('@/features/learner-landing/server-landing-theme', () => ({
  serverLandingTheme: () => Promise.resolve('dark'),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getCurrentGoal: vi.fn(),
  getOnboardingStatus: vi.fn(),
}));

function status(placementAvailable?: boolean): OnboardingStatus {
  return {
    hasActiveGoal: false,
    hasActiveLearningPlan: false,
    hasUsableLearningPlan: false,
    hasCompletedPlacement: false,
    nextStep: 'set_goal',
    ...(placementAvailable === undefined ? {} : { placementAvailable }),
  };
}

async function nextHref(params: Record<string, string> = {}) {
  const element = await OnboardingPlanPage({
    searchParams: Promise.resolve({
      purpose: 'communication',
      band: '3',
      ...params,
    }),
  });
  // Q548: the shell gets the theme of the cookie for the first paint.
  const { theme, children } = (
    element as ReactElement<Parameters<typeof OnboardingShell>[0]>
  ).props;
  expect(theme).toBe('dark');
  if (!isValidElement<Parameters<typeof OnboardingPlanForm>[0]>(children)) {
    throw new Error('page did not return an element');
  }
  expect(children.type).toBe(OnboardingPlanForm);
  return children.props.nextHref;
}

describe('OnboardingPlanPage: where the plan step leads (M2.3b, Q8, Q374)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getCurrentGoal).mockResolvedValue(null);
  });

  it('leads to the placement step when placement is available', async () => {
    vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
    expect(await nextHref()).toBe('/onboarding/placement');
  });

  it('keeps today’s /learn when placement is off or the field is absent', async () => {
    for (const available of [false, undefined]) {
      vi.mocked(getOnboardingStatus).mockResolvedValue(status(available));
      expect(await nextHref()).toBe('/learn');
    }
  });

  it('never offers placement to the textbook flow', async () => {
    vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
    expect(await nextHref({ course: 'HSK1_STANDARD' })).toBe('/learn');
    expect(getOnboardingStatus).not.toHaveBeenCalled();
  });

  it('keeps today’s flow when the status read fails', async () => {
    vi.mocked(getOnboardingStatus).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
    );
    expect(await nextHref()).toBe('/learn');
  });
});
