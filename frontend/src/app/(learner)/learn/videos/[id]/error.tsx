'use client';

import { ErrorState, loadErrorKind } from '@/components/ui/state';

/** Q436: a failed render of the player page, with "Thử lại". */
export default function VideoError({ reset }: { reset: () => void }) {
  return (
    <ErrorState kind={loadErrorKind()} onRetry={reset} homeHref="/learn" />
  );
}
