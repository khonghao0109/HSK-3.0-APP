'use client';

import { useRef, useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { ErrorState, loadErrorKind, LoadingState } from '@/components/ui/state';

/**
 * UI-UP 2b3 (Q436): one section of a server page could not be read. "Thử lại"
 * re-runs the server render. The button goes while reading, so the enclosing
 * `<section>` keeps the focus.
 */
export function SectionLoadError() {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [reading, startReading] = useTransition();
  const [tries, setTries] = useState(0);

  function retry() {
    const section = box.current?.closest('section');
    if (section) {
      // Focusable only while parked: a click must not focus it (forced colors
      // would draw its ring).
      section.tabIndex = -1;
      const unpark = () => {
        // The window lost focus, not the section.
        if (document.activeElement === section) return;
        section.removeAttribute('tabindex');
        section.removeEventListener('blur', unpark);
      };
      section.addEventListener('blur', unpark);
      section.focus({ preventScroll: true });
    }
    setTries((count) => count + 1);
    // Offline, refresh() falls back to a full navigation and loses the page.
    if (loadErrorKind() === 'offline') return;
    startReading(() => router.refresh());
  }

  return (
    <div ref={box}>
      {reading ? (
        <LoadingState />
      ) : (
        // A new alert per try, so a repeated failure is read again.
        <ErrorState key={tries} kind={loadErrorKind()} onRetry={retry} />
      )}
    </div>
  );
}
