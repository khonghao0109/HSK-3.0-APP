import type { NextStep } from '../api/learning-contract';
import type { UserGoal } from '../api/onboarding-contract';

type GoalHint = Pick<UserGoal, 'learningPurpose' | 'targetBand'> | null;

/** Where `nextStep` sends the learner; null = onboarding done. Same rules as the web app. */
export function routeForOnboarding(nextStep: NextStep, goal: GoalHint): string | null {
  switch (nextStep) {
    case 'ready':
      return null;
    case 'set_goal':
      return '/onboarding/course';
    case 'content_unavailable':
      return '/onboarding/goal?notice=content_unavailable';
    case 'generate_plan':
      if (goal?.learningPurpose) return `/onboarding/plan?purpose=${goal.learningPurpose}&band=${goal.targetBand}`;
      if (goal) return `/onboarding/goal?band=${goal.targetBand}`;
      return '/onboarding/goal';
  }
}
