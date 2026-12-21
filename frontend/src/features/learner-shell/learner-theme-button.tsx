'use client';

import { useEffect, useState } from 'react';

import { saveLandingTheme } from '@/features/learner-landing/landing-theme';

/** Dark now: the choice on the learner root, or else the system. */
function isDark(): boolean {
  const chosen = document
    .querySelector('.learner-app')
    ?.getAttribute('data-theme');
  if (chosen) return chosen === 'dark';
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

/**
 * L-Z: light or dark for the whole learner web, in the top bar of `/learn`.
 * The same cookie as the button of `/` (`hanlo_theme`).
 */
export function LearnerThemeButton() {
  const [dark, setDark] = useState(false);

  // The server cannot know the system theme: read it once mounted.
  useEffect(() => {
    const read = () => setDark(isDark());
    read();
    if (typeof window.matchMedia !== 'function') return;
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    system.addEventListener('change', read);
    return () => system.removeEventListener('change', read);
  }, []);

  return (
    <button
      type="button"
      className="icon-btn w-theme"
      aria-label="Chế độ tối"
      aria-pressed={dark}
      onClick={() => {
        const next = !dark;
        saveLandingTheme(next ? 'dark' : 'light');
        setDark(next);
      }}
    >
      <span className="lp2-theme" aria-hidden="true" />
    </button>
  );
}
