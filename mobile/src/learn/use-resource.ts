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
  const dropRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let live = true;
    const cleanups: (() => void)[] = [];
    dropRef.current = () => {
      live = false;
    };
    loadRef
      .current(session)
      .then((value) => {
        if (!live) return;
        setData(value);
        setStatus('ready');
      })
      .catch((error: unknown) => {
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

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  /** Ignores the load still on its way: the caller is about to write something newer. */
  const discard = useCallback(() => dropRef.current(), []);
  return { data, status, retry, discard, setData };
}
