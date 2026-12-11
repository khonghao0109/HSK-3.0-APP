'use client';

import { usePathname, useSearchParams } from 'next/navigation';

import { ErrorState } from '@/components/ui/state';

import { LearnerWebTopbar } from './learner-web-topbar';

/** Next sets `digest` on errors forwarded from Server Components. */
function digestOf(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('digest' in error)) return undefined;
  return typeof error.digest === 'string' ? error.digest : undefined;
}

export type LearnErrorProps = { error: unknown; retry: () => void };

/**
 * Body of the /learn error boundaries (W-10, Q436). Offline wins; a server
 * error shows its digest as the code; anything else is a load error.
 * `focus`: a player screen (UI-UP 2a2) keeps the `.w-focus` frame, a root
 * `.ex` that hides the sidebar and the tab bar, so every error offers home.
 * Otherwise the top bar stays and home is offered for load errors only (not
 * on /learn itself, where it would only reload the failing page).
 */
export function LearnErrorPage({
  error,
  retry,
  focus,
}: LearnErrorProps & { focus: boolean }) {
  const pathname = usePathname();
  const digest = digestOf(error);
  // Node 24's server `navigator` has no onLine: only a browser that says
  // false is offline, so the server render never claims the network is down.
  const offline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const kind = offline ? 'offline' : digest ? 'server' : 'load';
  const home =
    focus || (kind === 'load' && pathname !== '/learn') ? '/learn' : undefined;
  const body = (
    <>
      {/* Same heading as the (learner) error page; the alert says why. */}
      <h1 className="sr-only">Đã có lỗi xảy ra</h1>
      <ErrorState
        kind={kind}
        onRetry={retry}
        code={kind === 'server' ? digest : undefined}
        homeHref={home}
      />
    </>
  );
  if (focus) return <main className="ex learn-state">{body}</main>;
  return (
    <>
      <LearnerWebTopbar />
      <main className="learn-state">{body}</main>
    </>
  );
}

/** Lesson unit pages: `?unit=` is a step flow (focus), else a topic list. */
export function LessonUnitError(props: LearnErrorProps) {
  const focus = useSearchParams().has('unit');
  return <LearnErrorPage {...props} focus={focus} />;
}
