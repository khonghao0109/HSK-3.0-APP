'use client';

import { useLinkStatus } from 'next/link';

/**
 * W-09 (TL 11/12/2026): inside a sidebar or tab-bar <Link>, a thin bar while
 * that link's page loads. Not a learn/loading.tsx: a route-level fallback
 * starts streaming, so every /learn/* page would answer 200 and its
 * redirect() / notFound() would only run on the client (Next 16 loading.md,
 * "Status codes"). Decoration only; Next announces the new page itself.
 */
export function NavPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      className={pending ? 'nav-pending is-pending' : 'nav-pending'}
      aria-hidden="true"
    />
  );
}
