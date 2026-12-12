'use client';

import { useRouter } from 'next/navigation';

import { ErrorState, loadErrorKind } from '@/components/ui/state';

/** Q436 load error of the video pages: "Thử lại" re-runs the server read. */
export function VideoLoadError() {
  const router = useRouter();
  return (
    <ErrorState
      kind={loadErrorKind()}
      onRetry={() => router.refresh()}
      homeHref="/learn"
    />
  );
}
