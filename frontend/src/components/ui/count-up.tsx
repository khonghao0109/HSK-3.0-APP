'use client';

import { useLayoutEffect, useState } from 'react';

const DURATION_MS = 600;

/**
 * Q554: a number that counts up from 0 once, in 600ms, eased out. The first
 * render (server, no script) and reduced motion show the value itself; it is
 * decoration, so its parent keeps the value for screen readers.
 */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);

  // Its first frame is drawn before the page paints after hydration.
  useLayoutEffect(() => {
    if (
      value <= 0 ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / DURATION_MS, 1);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}
