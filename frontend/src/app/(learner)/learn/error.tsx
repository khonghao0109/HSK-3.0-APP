'use client';

import {
  LearnErrorPage,
  type LearnErrorProps,
} from '@/features/learner-shell/learn-error';

/** W-10: a failing /learn/* page keeps the sidebar (learn/layout.tsx) and the top bar. */
export default function LearnError(props: LearnErrorProps) {
  return <LearnErrorPage {...props} focus={false} />;
}
