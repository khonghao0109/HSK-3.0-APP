import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { PlacementReviewList } from '@/features/learner-placement/placement-review-list';
import { getPlacementReview } from '@/features/learner-placement/placement-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import PlacementReviewPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('@/features/learner-landing/server-landing-theme', () => ({
  serverLandingTheme: () => Promise.resolve('dark'),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-placement/placement-service', () => ({
  getPlacementReview: vi.fn(),
}));

const open = (id: string) =>
  PlacementReviewPage({ params: Promise.resolve({ id }) });

const failure = (status: number, code?: string) =>
  new BackendRequestError({
    ...normalizeApiFailure({ status }),
    ...(code ? { code } : {}),
  });

describe('PlacementReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getPlacementReview).mockResolvedValue({ id: 7, items: [] });
  });

  it('renders the review of the attempt in the URL, in the theme of the cookie (Q548)', async () => {
    const shell = (await open('7')) as ReactElement<
      Parameters<typeof OnboardingShell>[0]
    >;
    expect(shell.type).toBe(OnboardingShell);
    expect(shell.props.theme).toBe('dark');
    const element = shell.props.children;
    if (!isValidElement<Parameters<typeof PlacementReviewList>[0]>(element)) {
      throw new Error('page did not return an element');
    }
    expect(element.type).toBe(PlacementReviewList);
    expect(getPlacementReview).toHaveBeenCalledWith('learner-token', 7);
  });

  it('is not found for a bad id, a foreign attempt or placement off', async () => {
    await expect(open('abc')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getPlacementReview).not.toHaveBeenCalled();
    vi.mocked(getPlacementReview).mockRejectedValue(failure(404));
    await expect(open('9')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('never renders an unfinished attempt', async () => {
    vi.mocked(getPlacementReview).mockRejectedValue(
      failure(409, 'PLACEMENT_NOT_COMPLETED'),
    );
    await expect(open('7')).rejects.toThrow('NEXT_REDIRECT:/learn');
  });

  it('sends a signed-out visitor to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(open('7')).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });
});
