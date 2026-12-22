import { useCallback, useEffect, useRef, useState } from 'react';

import { isConsentRequired } from '../api/client';
import { getConsentGate } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { NetworkError, type AuthSession } from '../auth/session';

export type ResourceStatus = 'loading' | 'ready' | 'offline' | 'error';

/**
 * Loads one screen's data. Failures keep the last good data on screen (offline banner + "Thử lại");
 * there is no offline storage. 403 CONSENT_REQUIRED goes through the app consent gate.
 */
export function useResource<T>(
  load: (session: AuthSession) => Promise<T>,
  { consentGate = true }: { consentGate?: boolean } = {},
) {
  const session = useSession();
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<ResourceStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  const dropRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let live = true;
    let pending = true;
    const cleanups: (() => void)[] = [];
    dropRef.current = () => {
      const dropped = live && pending;
      live = false;
      return dropped;
    };
    loadRef
      .current(session)
      .then((value) => {
        pending = false;
        if (!live) return;
        setData(value);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        pending = false;
        if (!live) return;
        if (error instanceof NetworkError) setStatus('offline');
        else if (consentGate && isConsentRequired(error) && getConsentGate().onConsentRequired() === 'redirected') {
          // Reload once the consent screen closes; a second 403 then shows the error state.
          const unsubscribe = getConsentGate().subscribe(() => {
            unsubscribe();
            if (live) setAttempt((value) => value + 1);
          });
          cleanups.push(unsubscribe);
        } else setStatus('error');
      });
    return () => {
      live = false;
      cleanups.forEach((fn) => fn());
    };
  }, [session, attempt, consentGate]);

  const retry = useCallback(() => {
    // A failure goes back to 'loading': the same failure again is then a new state, read out again (use-announce.ts).
    setStatus((now) => (now === 'ready' ? now : 'loading'));
    setAttempt((value) => value + 1);
  }, []);
  /** Ignores the load still on its way: the caller is about to write something newer. True when one was on its way. */
  const discard = useCallback(() => dropRef.current(), []);
  return { data, status, retry, discard, setData };
}
