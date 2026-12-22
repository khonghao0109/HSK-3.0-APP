/** The search box of Tra từ: one request per pause in typing, a typed-over one given up (web dictionary-search.tsx). */
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { ApiError, NetworkError } from '../auth/session';
import { searchDictionary } from './dictionary-api';
import { normalizeSearchQuery, searchRow, type WordRow } from './dictionary-model';

export const SEARCH_DEBOUNCE_MS = 300;

/** `slow`: 429, said lightly; a list that answers what the box holds stays. */
export type SearchProblem = 'offline' | 'error' | 'slow';
type Answered = { query: string; rows: WordRow[] };

/** `initial`: what the box opens with, searched for at once. */
export function useSearch(initial = '') {
  const session = useSession();
  const [text, setText] = useState(initial);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [problem, setProblem] = useState<SearchProblem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inFlight = useRef<AbortController | null>(null);

  const stop = () => {
    clearTimeout(timer.current);
    inFlight.current?.abort();
  };

  const send = (query: string) => {
    stop();
    const controller = new AbortController();
    inFlight.current = controller;
    searchDictionary(session, query, controller.signal).then(
      (items) => {
        if (controller.signal.aborted) return;
        setAnswered({ query, rows: items.map(searchRow) });
        setProblem(null);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        askConsentIfRequired(error);
        if (error instanceof ApiError && error.status === 429) {
          // The rows of another string never stand under this one.
          setAnswered((last) => (last?.query === query ? last : null));
          return setProblem('slow');
        }
        setAnswered(null);
        setProblem(error instanceof NetworkError ? 'offline' : 'error');
      },
    );
  };

  const open = useEffectEvent(() => {
    const first = normalizeSearchQuery(initial);
    if (first !== null) send(first);
  });
  useEffect(() => {
    open();
    return stop;
  }, []);

  const query = normalizeSearchQuery(text);

  return {
    text,
    query,
    answered,
    problem,
    type(next: string) {
      setText(next);
      stop();
      const wanted = normalizeSearchQuery(next);
      if (wanted === null) {
        setAnswered(null);
        setProblem(null);
      } else timer.current = setTimeout(() => send(wanted), SEARCH_DEBOUNCE_MS);
    },
    /** "Thử lại": what the box holds, at once. */
    retry() {
      if (query === null) return;
      // The problem goes while the request is out: the same one again is then a new state, read out again (use-announce.ts).
      setProblem(null);
      send(query);
    },
    /** The row Return opens: only when the list answers `typed`, the field's own text. */
    firstFor(typed: string): WordRow | null {
      return answered && !problem && answered.query === normalizeSearchQuery(typed) ? (answered.rows[0] ?? null) : null;
    },
  };
}
