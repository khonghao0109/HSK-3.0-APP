'use client';

import { useCallback, useState } from 'react';

/**
 * Polite live region for the chat: the log itself is aria-live="off" so older
 * messages prepended on top stay silent; only what is passed to announce()
 * (sent question, finished answer) is read. A new keyed child per call makes
 * a repeated text count as new content.
 */
export function useLiveAnnouncer() {
  const [said, setSaid] = useState({ text: '', n: 0 });
  const announce = useCallback(
    (text: string) => setSaid(({ n }) => ({ text, n: n + 1 })),
    [],
  );
  const region = (
    <p className="sr-only" role="status" aria-live="polite">
      <span key={said.n}>{said.text}</span>
    </p>
  );
  return { announce, region };
}
