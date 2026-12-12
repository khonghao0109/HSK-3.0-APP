import { LearnerNotFound } from '@/features/learner-shell/learner-not-found';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

/** A missing or hidden video (one 404 shape, A.8e): inside the learner shell. */
export default function VideoNotFound() {
  return (
    <>
      <LearnerWebTopbar />
      <LearnerNotFound />
    </>
  );
}
