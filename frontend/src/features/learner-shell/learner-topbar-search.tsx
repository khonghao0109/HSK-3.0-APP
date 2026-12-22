'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import type { DictionarySearchItem } from '@/features/learner-dictionary/dictionary-contract';
import {
  displayPinyin,
  firstVietnamese,
  NO_VIETNAMESE,
  normalizeSearchQuery,
  SEARCH_DEBOUNCE_MS,
  SEARCH_QUERY_MAX_LENGTH,
} from '@/features/learner-dictionary/dictionary-display';
import { Icon } from '@/components/ui/icon';

const MAX_SUGGESTIONS = 6;

type Suggest =
  | { kind: 'closed' }
  | { kind: 'loading' }
  /** `q`: the query these items answer. */
  | { kind: 'results'; q: string; items: DictionarySearchItem[] };

const wordPath = (id: number) => `/learn/dictionary/${id}`;
const searchPath = (q: string) =>
  `/learn/dictionary?q=${encodeURIComponent(q)}`;

/**
 * Tra từ box of the web top bar (Q85) with suggestions as the learner types
 * (Q563): an APG combobox over the BFF search of Tra từ. Enter with no
 * option chosen keeps the plain GET to `/learn/dictionary?q=`. Failures, a
 * 401 included, only close the list: the page itself handles the session.
 */
export function LearnerTopbarSearch() {
  const router = useRouter();
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState('');
  const [state, setState] = useState<Suggest>({ kind: 'closed' });
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    inFlight.current?.abort();
    inFlight.current = null;
  };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      inFlight.current?.abort();
    },
    [],
  );

  const search = async (q: string) => {
    const controller = new AbortController();
    inFlight.current = controller;
    let next: Suggest = { kind: 'closed' };
    try {
      const response = await fetch(
        `/api/learner/dictionary?q=${encodeURIComponent(q)}`,
        { signal: controller.signal, cache: 'no-store' },
      );
      if (response.ok) {
        const body = (await response.json()) as {
          data: DictionarySearchItem[];
        };
        next = {
          kind: 'results',
          q,
          items: body.data.slice(0, MAX_SUGGESTIONS),
        };
      }
    } catch {
      // Offline or aborted: the list closes (or a newer search owns it).
    }
    if (controller.signal.aborted) return;
    inFlight.current = null;
    setState(next);
  };

  const onChange = (value: string) => {
    setQuery(value);
    setActive(-1);
    cancel();
    const q = normalizeSearchQuery(value);
    if (q === null) {
      setState({ kind: 'closed' });
      return;
    }
    setState({ kind: 'loading' });
    timer.current = setTimeout(() => void search(q), SEARCH_DEBOUNCE_MS);
  };

  /** Also drops a pending search, so a late answer cannot reopen the list. */
  const close = () => {
    cancel();
    setState((current) =>
      current.kind === 'closed' ? current : { kind: 'closed' },
    );
    setActive(-1);
  };

  const items = state.kind === 'results' ? state.items : [];
  // The "see all" row is the last option, after the words.
  const optionCount = state.kind === 'results' ? items.length + 1 : 0;
  const open = state.kind !== 'closed';

  const choose = (index: number) => {
    if (state.kind !== 'results') return;
    const item = items[index];
    close();
    router.push(item ? wordPath(item.id) : searchPath(state.q));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (optionCount === 0) return;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((current) =>
          current < 0 && step < 0
            ? optionCount - 1
            : (current + step + optionCount) % optionCount,
        );
        return;
      }
      case 'Enter':
        if (open && active >= 0) {
          event.preventDefault();
          choose(active);
        }
        return;
      case 'Escape':
        // type="search" would also clear on the first Esc in some browsers.
        event.preventDefault();
        if (open) close();
        else onChange('');
        return;
      case 'Tab':
        close();
        return;
    }
  };

  const optionId = (index: number) => `${id}-opt-${index}`;
  const announce =
    state.kind === 'results' && items.length > 0
      ? `${items.length} gợi ý`
      : state.kind === 'results'
        ? 'Không tìm thấy từ phù hợp'
        : '';

  return (
    <form className="w-search" role="search" action="/learn/dictionary">
      <Icon name="search" />
      <input
        type="search"
        name="q"
        role="combobox"
        aria-label="Tra từ"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && active >= 0 ? optionId(active) : undefined
        }
        placeholder="Tra từ"
        autoComplete="off"
        maxLength={SEARCH_QUERY_MAX_LENGTH}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      <ul
        className="w-suggest"
        id={listId}
        role="listbox"
        aria-label="Gợi ý từ"
        hidden={!open}
      >
        {state.kind === 'loading' ? (
          <li
            className="w-suggest__note"
            role="option"
            aria-selected={false}
            aria-disabled
          >
            Đang tìm…
          </li>
        ) : state.kind === 'results' ? (
          <>
            {items.length === 0 && (
              <li
                className="w-suggest__note"
                role="option"
                aria-selected={false}
                aria-disabled
              >
                Không tìm thấy từ phù hợp
              </li>
            )}
            {items.map((item, index) => {
              const pinyin = displayPinyin(item);
              const vi = firstVietnamese(item.meanings) ?? NO_VIETNAMESE;
              return (
                <li
                  key={item.id}
                  id={optionId(index)}
                  className="w-suggest__word"
                  role="option"
                  aria-selected={index === active}
                  aria-label={`${item.hanzi} ${pinyin}: ${vi}`}
                  // Keep the focus in the box, so its blur does not close first.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(index)}
                >
                  <span className="w-suggest__hz" lang="zh-Hans">
                    {item.hanzi}
                  </span>
                  <span className="w-suggest__py">{pinyin}</span>
                  <span className="w-suggest__vi">{vi}</span>
                </li>
              );
            })}
            <li
              id={optionId(items.length)}
              className="w-suggest__all"
              role="option"
              aria-selected={active === items.length}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(items.length)}
            >
              Xem tất cả kết quả cho &quot;{state.q}&quot;
            </li>
          </>
        ) : null}
      </ul>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </form>
  );
}
