import { LearnerNotFound } from '@/features/learner-shell/learner-not-found';
import { PublicCursor } from '@/features/learner-shell/public-cursor';

/** notFound() in (learner) outside /learn: renders inside the learner root layout only. */
export default function LearnerGroupNotFound() {
  return (
    <>
      <LearnerNotFound />
      <PublicCursor />
    </>
  );
}
