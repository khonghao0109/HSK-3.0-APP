import 'server-only';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { levelLabel } from '@/features/learner-home/level-label';
import { getLearningHome } from '@/features/learner-home/learning-home-service';
import { getCurrentGoal } from '@/features/onboarding/onboarding-service';

export type ShellLearner = {
  /** Display name, else the part of the email before "@". */
  name: string;
  /** Target level of the current goal, e.g. "HSK 3". */
  target: string | null;
};

/** The whole page waits for the layout: a slow read gives up its detail. */
const soon = <T>(read: Promise<T>): Promise<T | null> =>
  Promise.race([
    read.catch(() => null),
    new Promise<null>((resolve) => setTimeout(resolve, 1000, null)),
  ]);

/** Q545: who the sidebar greets. Any failure only leaves that detail out. */
export async function readShellLearner(): Promise<ShellLearner | null> {
  try {
    const session = await getServerLearnerSession();
    if (session.state !== 'learner' || !session.token) return null;
    const [home, goal] = await Promise.all([
      // `/auth/me` has no name; the home read has.
      soon(getLearningHome(session.token)),
      soon(getCurrentGoal(session.token)),
    ]);
    const { email } = session.user;
    return {
      name: home?.greetingName?.trim() || email.slice(0, email.indexOf('@')),
      target: goal && levelLabel(goal.targetLevel.code),
    };
  } catch {
    return null;
  }
}
