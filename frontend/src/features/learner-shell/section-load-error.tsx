'use client';

import { useRef, useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { ErrorState, loadErrorKind, LoadingState } from '@/components/ui/state';

/**
 * UI-UP 2b3 (Q436): one section of a server page could not be read. "Thử lại"
 * re-runs the server render. Put it in a `<section tabIndex={-1}>`: the button
 * goes while reading, the section stays and keeps the focus.
 */
export function SectionLoadError() {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [reading, startReading] = useTransition();
  const [tries, setTries] = useState(0);

  function retry() {
    box.current?.closest('section')?.focus({ preventScroll: true });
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
