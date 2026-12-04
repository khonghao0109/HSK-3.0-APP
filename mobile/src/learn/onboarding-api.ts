import { requestJson } from '../api/client';
import type { NextStep } from '../api/learning-contract';
import { parseCurrentGoal, parseOnboardingStatus } from '../api/onboarding-contract';
import type { AuthSession } from '../auth/session';
import { routeForOnboarding } from './onboarding-routing';

type Requester = Pick<AuthSession, 'request'>;

/** Onboarding route for `nextStep`; reads the saved goal only when the plan step needs it. */
export async function onboardingRoute(session: Requester, nextStep: NextStep): Promise<string | null> {
  const goal =
    nextStep === 'generate_plan' ? await requestJson(session, '/onboarding/goals/current', parseCurrentGoal) : null;
  return routeForOnboarding(nextStep, goal);
}

/**
 * After the plan is saved: the optional placement step when the backend offers it, else home
 * (Q8). The step never blocks: a status that cannot be read goes home.
 */
export async function routeAfterPlan(session: Requester): Promise<'/onboarding/placement' | '/home'> {
  try {
    const status = await requestJson(session, '/onboarding/status', parseOnboardingStatus);
    return status.placementAvailable ? '/onboarding/placement' : '/home';
  } catch {
    return '/home';
  }
}

/** After sign-in/start-up: GET /onboarding/status, then onboarding or home. */
export async function routeAfterSignIn(session: Requester): Promise<string> {
  const status = await requestJson(session, '/onboarding/status', parseOnboardingStatus);
  return (await onboardingRoute(session, status.nextStep)) ?? '/home';
}

/** Navigate after a successful sign-in; if the status check fails, home shows its own state. */
export async function goAfterSignIn(session: Requester, replace: (path: string) => void): Promise<void> {
  try {
    replace(await routeAfterSignIn(session));
  } catch {
    replace('/home');
  }
}
