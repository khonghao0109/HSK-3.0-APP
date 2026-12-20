import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { PlacementChoice } from '@/features/learner-placement/placement-choice';
import type {
  OnboardingStatus,
  UserGoal,
} from '@/features/onboarding/onboarding-contract';
import {
  getCurrentGoal,
  getOnboardingStatus,
} from '@/features/onboarding/onboarding-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import OnboardingPlacementPage from './page';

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

const goal: UserGoal = {
  id: 11,
  targetLevelId: 3,
  targetBand: 3,
  dailyMinutes: 15,
  learningPurpose: 'communication',
  reminderEnabled: true,
  reminderTime: '19:00',
  startDate: '2026-12-03',
  isActive: true,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
  targetLevel: { id: 3, code: 'HSK3', name: 'HSK 3', minBand: 3, maxBand: 3 },
};

function status(placementAvailable: boolean): OnboardingStatus {
  return {
    hasActiveGoal: true,
    hasActiveLearningPlan: true,
    hasUsableLearningPlan: true,
    hasCompletedPlacement: false,
    placementAvailable,
    nextStep: 'ready',
  };
}

describe('OnboardingPlacementPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getCurrentGoal).mockResolvedValue(goal);
    vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
  });

  it('renders the choice step with the saved goal when placement is available', async () => {
    const shell = (await OnboardingPlacementPage()) as ReactElement<
      Parameters<typeof OnboardingShell>[0]
    >;
    expect(shell.type).toBe(OnboardingShell);
    // Q548: the theme of the cookie for the first paint.
    expect(shell.props.theme).toBe('dark');
    const element = shell.props.children;
    if (!isValidElement<Parameters<typeof PlacementChoice>[0]>(element)) {
      throw new Error('page did not return an element');
    }
    expect(element.type).toBe(PlacementChoice);
    expect(element.props.goal).toEqual(goal);
  });

  it('never shows the step when placement is not available', async () => {
    vi.mocked(getOnboardingStatus).mockResolvedValue(status(false));
    await expect(OnboardingPlacementPage()).rejects.toThrow(
      'NEXT_REDIRECT:/learn',
    );
  });

  it('sends a learner without a goal back into onboarding', async () => {
    vi.mocked(getCurrentGoal).mockResolvedValue(null);
    await expect(OnboardingPlacementPage()).rejects.toThrow(
      'NEXT_REDIRECT:/learn',
    );
  });

  it('sends a signed-out visitor and a rejected token to sign-in', async () => {
    vi.mocked(getOnboardingStatus).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 401 })),
    );
    await expect(OnboardingPlacementPage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(OnboardingPlacementPage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
  });
});
