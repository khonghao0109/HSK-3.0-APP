'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { AI_TEXT, type Page } from './ai-values';

type Phase = 'loading' | 'ready' | 'error' | 'gone';
export type AiPages<T> = {
  phase: Phase;
  items: T[];
  next: number | null;
  more: 'idle' | 'busy' | 'error';
};

/**
 * Cursor pages of a BFF list: one request at a time, ids deduped, shown items
 * kept when a later page fails. `older` pages come newest-first and go on top.
 */
export function useAiPages<T extends { id: number }>(
  url: string,
  read: (body: unknown) => Page<T> | null,
  older = false,
) {
  const router = useRouter();
  const [state, setState] = useState<AiPages<T>>({
    phase: 'loading',
    items: [],
    next: null,
    more: 'idle',
  });
  const busy = useRef(false);
  const started = useRef(false);

  const fetchPage = useCallback(
    async (cursor: number | null): Promise<Page<T> | Phase | null> => {
      let response: Response;
      try {
        response = await fetch(cursor ? `${url}&cursor=${cursor}` : url, {
          headers: { accept: 'application/json' },
          cache: 'no-store',
        });
      } catch {
        return 'error';
      }
      if (isConsentRequiredResponse(response)) {
        goToConsent();
        return null;
      }
      if (response.status === 401 || response.status === 403) {
        router.replace('/sign-in');
        return null;
      }
      if (response.status === 404) return 'gone';
      const body: unknown = response.ok
        ? await response.json().catch(() => null)
        : null;
      return read(body) ?? 'error';
    },
    [url, read, router],
  );

  const merge = useCallback(
    (items: T[], page: T[]) => {
      const fresh = page.filter((item) => !items.some((i) => i.id === item.id));
      return older ? [...fresh.reverse(), ...items] : [...items, ...fresh];
    },
    [older],
  );

  const load = useCallback(async () => {
    setState((s) => ({ ...s, phase: 'loading' }));
    const got = await fetchPage(null);
    if (got === null) return;
    setState(
      typeof got === 'string'
        ? { phase: got, items: [], next: null, more: 'idle' }
        : {
            phase: 'ready',
            items: merge([], got.items),
            next: got.nextCursor,
            more: 'idle',
          },
    );
  }, [fetchPage, merge]);

  /** Page 1 again on top of what is shown; rows read with `more` stay. */
  const top = useCallback(async () => {
    const got = await fetchPage(null);
    if (got === null || typeof got === 'string') return;
    setState((s) => ({ ...s, items: merge(got.items, s.items) }));
  }, [fetchPage, merge]);

  const more = useCallback(async () => {
    if (busy.current || state.next === null) return;
    busy.current = true;
    setState((s) => ({ ...s, more: 'busy' }));
    const got = await fetchPage(state.next);
    busy.current = false;
    if (got === null) return;
    setState((s) =>
      typeof got === 'string'
        ? { ...s, more: 'error' }
        : {
            ...s,
            items: merge(s.items, got.items),
            next: got.nextCursor,
            more: 'idle',
          },
    );
  }, [fetchPage, merge, state.next]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  return { state, load, more, top };
}

export function AiLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="ast-error" role="alert">
      <p>{AI_TEXT.loadError}</p>
      <button className="btn btn--primary" type="button" onClick={onRetry}>
        {AI_TEXT.retry}
      </button>
    </div>
  );
}
