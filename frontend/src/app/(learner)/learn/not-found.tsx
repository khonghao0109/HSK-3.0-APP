import { LearnerNotFound } from '@/features/learner-shell/learner-not-found';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

/** notFound() under /learn without a closer not-found: inside the learner shell. */
export default function LearnNotFound() {
  return (
    <>
      <LearnerWebTopbar />
      <LearnerNotFound />
    </>
  );
}
