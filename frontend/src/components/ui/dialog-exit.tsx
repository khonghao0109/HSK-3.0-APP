'use client';

import { memo, type ReactNode } from 'react';

/**
 * L-F2b1: a `dialog.mo-dialog` closes at once (`close()`: the page is usable
 * and the focus is back), then fades out in CSS (learner-motion.css). `done`
 * runs when it is gone; now when nothing moves (reduced motion, jsdom).
 */
export function afterExit(element: Element, done: () => void): void {
  const running = element.getAnimations?.() ?? [];
  if (running.length === 0) return done();
  void Promise.allSettled(running.map((item) => item.finished)).then(done);
}

/**
 * Keeps the last content of a dialog on screen while it fades out: the state
 * that fills it is often cleared by the same click that closes it.
 */
export const DialogContent = memo(
  function DialogContent({ children }: { live: boolean; children: ReactNode }) {
    return children;
  },
  (_previous, next) => !next.live,
);
