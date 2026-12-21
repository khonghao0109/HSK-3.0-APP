'use client';

import { useEffect } from 'react';

import { useMedia } from '@/features/motion/use-media';

import { MERGE, WANTED } from './learner-frame';

/**
 * Q543, §1.6 of ui-sync-waves.md (L-F2c): the custom cursor on the learner
 * pages outside every frame (consent, privacy, terms, reminders, 404, error).
 * Renders nothing; it runs on the learner root. The page is complete without
 * it: the code loads after hydration, and only for a mouse with motion allowed.
 */
export function PublicCursor() {
  const on = useMedia(WANTED, false);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.learner-app');
    if (!root || !on) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import('@/features/motion/cursor')
      .then(({ startCursor }) => {
        if (!cancelled) stop = startCursor(root, MERGE);
      })
      // Chunk not loaded: the system cursor stays.
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [on]);

  return null;
}
