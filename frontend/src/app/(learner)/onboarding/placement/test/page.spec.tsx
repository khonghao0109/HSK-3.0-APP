import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { PlacementTest } from '@/features/learner-placement/placement-test';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';

import OnboardingPlacementTestPage from './page';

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

describe('OnboardingPlacementTestPage', () => {
  beforeEach(() => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
  });

  it('is the calm shell in the theme of the cookie (Q548)', async () => {
    const shell = (await OnboardingPlacementTestPage()) as ReactElement<
      Parameters<typeof OnboardingShell>[0]
    >;
    expect(shell.type).toBe(OnboardingShell);
    expect(shell.props).toMatchObject({ theme: 'dark', calm: true });
    expect(isValidElement(shell.props.children)).toBe(true);
    expect((shell.props.children as ReactElement).type).toBe(PlacementTest);
  });

  it('sends a signed-out visitor to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(OnboardingPlacementTestPage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
  });
});
