'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

import { useMedia } from '@/features/motion/use-media';

import { cursorOnRoute } from './cursor-route';

/** Q545: the calls to action the ring gives way to. */
export const MERGE = '.btn--primary, .w-btn--primary, .lesson-cta';

/** A mouse, and motion allowed; else the cursor code is not even loaded. */
export const WANTED =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

/**
 * Root of the `.w-app` frame. It runs the custom cursor (Q543) outside the
 * focus screens. The frame is complete without it: the code loads after
 * hydration.
 */
export function LearnerFrame({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const on = useMedia(WANTED, false) && cursorOnRoute(pathname);

  useEffect(() => {
    const element = root.current;
    if (!element || !on) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import('@/features/motion/cursor')
      .then(({ startCursor }) => {
        if (!cancelled) stop = startCursor(element, MERGE);
      })
      // Chunk not loaded: the system cursor stays.
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [on]);

  return (
    <div className="w-app" ref={root}>
      {children}
    </div>
  );
}
