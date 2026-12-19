import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type {
  LevelItem,
  UserGoal,
} from '@/features/onboarding/onboarding-contract';
import { OnboardingGoalForm } from '@/features/onboarding/onboarding-goal-form';
import {
  getCurrentGoal,
  getGoalLevels,
} from '@/features/onboarding/onboarding-service';
import type { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError } from '@/lib/api/api-error';

import OnboardingGoalPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/features/learner-landing/server-landing-theme', () => ({
  serverLandingTheme: () => Promise.resolve('dark'),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getCurrentGoal: vi.fn(),
  getGoalLevels: vi.fn(),
}));

const levels: LevelItem[] = [
  { id: 2, name: 'HSK 2', orderIndex: 2, code: 'HSK2', minBand: 2, maxBand: 2 },
];

const existingGoal: UserGoal = {
  id: 11,
  targetLevelId: 2,
  targetBand: 2,
  dailyMinutes: 15,
  learningPurpose: 'hsk_exam',
  reminderEnabled: false,
  reminderTime: null,
  startDate: '2026-10-01',
  isActive: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  targetLevel: { id: 2, code: 'HSK2', name: 'HSK 2', minBand: 2, maxBand: 2 },
};

async function renderPage(params: Record<string, string>) {
  const element = await OnboardingGoalPage({
    searchParams: Promise.resolve(params),
  });
  // Q548: the shell gets the theme of the cookie for the first paint.
  const { theme, children } = (
    element as ReactElement<Parameters<typeof OnboardingShell>[0]>
  ).props;
  expect(theme).toBe('dark');
  if (!isValidElement<Parameters<typeof OnboardingGoalForm>[0]>(children)) {
    throw new Error('page did not return an element');
  }
  expect(children.type).toBe(OnboardingGoalForm);
  return children.props;
}

describe('OnboardingGoalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getGoalLevels).mockResolvedValue(levels);
  });

  it('fetches the current goal even when the URL has purpose and band, and lets the URL win for prefill', async () => {
    vi.mocked(getCurrentGoal).mockResolvedValue(existingGoal);

    const props = await renderPage({ purpose: 'work', band: '7' });

    expect(getCurrentGoal).toHaveBeenCalledOnce();
    expect(getCurrentGoal).toHaveBeenCalledWith('learner-token');
    expect(getGoalLevels).toHaveBeenCalledOnce();
    expect(getGoalLevels).toHaveBeenCalledWith('learner-token');
    expect(props.initialPurpose).toBe('work');
    expect(props.initialBand).toBe(7);
    expect(props.levels).toEqual(levels);
  });

  it('uses the URL params when the learner has no current goal', async () => {
    vi.mocked(getCurrentGoal).mockResolvedValue(null);

    const props = await renderPage({ purpose: 'work', band: '7' });

    expect(getCurrentGoal).toHaveBeenCalledOnce();
    expect(props.initialPurpose).toBe('work');
    expect(props.initialBand).toBe(7);
  });

  it('prefills from the current goal when the URL has no purpose or band', async () => {
    vi.mocked(getCurrentGoal).mockResolvedValue(existingGoal);

    const props = await renderPage({});

    expect(props.initialPurpose).toBe('hsk_exam');
    expect(props.initialBand).toBe(2);
  });

  it('redirects to /sign-in when there is no learner session', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });

    await expect(renderPage({})).rejects.toThrow('NEXT_REDIRECT:/sign-in');

    expect(redirect).toHaveBeenCalledWith('/sign-in');
    expect(getGoalLevels).not.toHaveBeenCalled();
    expect(getCurrentGoal).not.toHaveBeenCalled();
  });

  it('redirects to /sign-in when the backend responds 401', async () => {
    vi.mocked(getCurrentGoal).mockRejectedValue(
      new BackendRequestError({
        status: 401,
        kind: 'session_expired',
        retryable: false,
        message: 'Session expired',
      }),
    );

    await expect(renderPage({})).rejects.toThrow('NEXT_REDIRECT:/sign-in');

    expect(redirect).toHaveBeenCalledWith('/sign-in');
  });
});
