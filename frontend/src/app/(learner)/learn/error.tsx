'use client';

import { usePathname } from 'next/navigation';

import { ErrorState } from '@/components/ui/state';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

/** Next sets `digest` on errors forwarded from Server Components. */
function digestOf(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('digest' in error)) return undefined;
  return typeof error.digest === 'string' ? error.digest : undefined;
}

/**
 * W-10: a /learn/* page that fails keeps the sidebar (learn/layout.tsx) and
 * the top bar; Q436 sentences. Offline wins; a server error shows its digest
 * as the code; anything else is a load error with a way home (none on
 * /learn itself, where it would only reload the failing page).
 */
export default function LearnError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const pathname = usePathname();
  const digest = digestOf(error);
  // Node 24's server `navigator` has no onLine: only a browser that says
  // false is offline, so the server render never claims the network is down.
  const offline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const state = offline ? (
    <ErrorState kind="offline" onRetry={retry} />
  ) : digest ? (
    <ErrorState kind="server" onRetry={retry} code={digest} />
  ) : (
    <ErrorState
      kind="load"
      onRetry={retry}
      homeHref={pathname === '/learn' ? undefined : '/learn'}
    />
  );
  return (
    <>
      <LearnerWebTopbar />
      <main className="learn-state">
        {/* Same heading as the (learner) error page; the alert says why. */}
        <h1 className="sr-only">Đã có lỗi xảy ra</h1>
        {state}
      </main>
    </>
  );
}
