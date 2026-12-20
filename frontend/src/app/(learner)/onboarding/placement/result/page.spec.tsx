import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { CourseSummary } from '@/features/learner-course/course-model';
import { getCourses } from '@/features/learner-course/course-service';
import type { PlacementResult } from '@/features/learner-placement/placement-result-model';
import { PlacementResultScreen } from '@/features/learner-placement/placement-result-screen';
import { getLatestPlacementResult } from '@/features/learner-placement/placement-service';
import { OnboardingShell } from '@/features/onboarding/onboarding-shell';
import { getPublicLevels } from '@/features/onboarding/onboarding-service';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import PlacementResultPage from './page';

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
vi.mock('@/features/learner-course/course-service', () => ({
  getCourses: vi.fn(),
}));
vi.mock('@/features/learner-placement/placement-service', () => ({
  getLatestPlacementResult: vi.fn(),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getPublicLevels: vi.fn(),
}));

const result: PlacementResult = {
  id: 7,
  status: 'completed',
  completedAt: '2026-12-02T18:30:00.000Z',
  durationSeconds: 760,
  recommendedLevel: { id: 2, code: 'HSK2', name: 'HSK 2' },
  recommendedBand: null,
  atLeast: false,
  confidence: 'provisional',
  confidenceReasons: ['not_converged'],
  finishReason: 'max_questions',
  answeredCount: 20,
  correctCount: 9,
  skills: [{ skill: 'reading', answered: 20, correct: 9 }],
  applied: { appliedAt: null, learningPlanId: null },
  currentGoal: { id: 12, targetLevelId: 3, targetBand: 3 },
};

function course(
  kind: CourseSummary['kind'],
  isCurrent: boolean,
): CourseSummary {
  return {
    code: kind,
    kind,
    isCurrent,
    curriculumVersion: null,
    title: kind,
    description: null,
    enrolled: isCurrent,
    progress: { completedLessons: 0, totalLessons: 1 },
  };
}

const failure = (status: number) =>
  new BackendRequestError(normalizeApiFailure({ status }));

async function props() {
  const shell = (await PlacementResultPage()) as ReactElement<
    Parameters<typeof OnboardingShell>[0]
  >;
  // Q548: in the theme of the cookie, with the effects of the steps before.
  expect(shell.type).toBe(OnboardingShell);
  expect(shell.props.theme).toBe('dark');
  expect(shell.props.calm).toBeUndefined();
  const element = shell.props.children;
  if (!isValidElement<Parameters<typeof PlacementResultScreen>[0]>(element)) {
    throw new Error('page did not return an element');
  }
  expect(element.type).toBe(PlacementResultScreen);
  return element.props;
}

describe('PlacementResultPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getLatestPlacementResult).mockResolvedValue(result);
    vi.mocked(getCourses).mockResolvedValue([
      course('topic', true),
      course('textbook', false),
    ]);
  });

  it('shows the latest result with the goal rung; a topic learner may apply', async () => {
    await expect(props()).resolves.toMatchObject({
      initialResult: result,
      initialGoalRung: 3,
      textbook: false,
    });
    expect(getPublicLevels).not.toHaveBeenCalled();
  });

  it('marks a textbook learner as reference only (Q374)', async () => {
    vi.mocked(getCourses).mockResolvedValue([course('textbook', true)]);
    await expect(props()).resolves.toMatchObject({ textbook: true });
  });

  it('resolves a goal without band from its level', async () => {
    vi.mocked(getLatestPlacementResult).mockResolvedValue({
      ...result,
      currentGoal: { id: 12, targetLevelId: 5, targetBand: null },
    });
    vi.mocked(getPublicLevels).mockResolvedValue([
      {
        id: 5,
        name: 'HSK 5',
        orderIndex: 5,
        code: 'HSK5',
        minBand: 5,
        maxBand: 5,
      },
    ]);
    await expect(props()).resolves.toMatchObject({ initialGoalRung: 5 });
  });

  it('goes to /learn without a completed attempt or with placement off', async () => {
    vi.mocked(getLatestPlacementResult).mockResolvedValue(null);
    await expect(PlacementResultPage()).rejects.toThrow('NEXT_REDIRECT:/learn');
    vi.mocked(getLatestPlacementResult).mockRejectedValue(failure(404));
    await expect(PlacementResultPage()).rejects.toThrow('NEXT_REDIRECT:/learn');
  });

  it('sends a rejected token to sign-in and lets other failures surface', async () => {
    vi.mocked(getLatestPlacementResult).mockRejectedValue(failure(401));
    await expect(PlacementResultPage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
    vi.mocked(getLatestPlacementResult).mockRejectedValue(failure(503));
    await expect(PlacementResultPage()).rejects.toThrow(
      'temporarily unavailable',
    );
  });
});
