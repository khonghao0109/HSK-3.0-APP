'use client';

import {
  LearnErrorPage,
  type LearnErrorProps,
} from '@/features/learner-shell/learn-error';

/** UI-UP 2a2: a failing player screen keeps the `.w-focus` frame (no sidebar). */
export default function PlayerError(props: LearnErrorProps) {
  return <LearnErrorPage {...props} focus />;
}
