'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { Icon } from '@/components/ui/icon';

import {
  AI_TEXT,
  conversationGroups,
  KIND_LABELS,
  readConversationsPage,
} from './ai-values';
import { AiLoadError, useAiPages } from './use-ai-pages';

const LIST_URL = '/api/learner/ai/conversations?limit=20';
const NEW = '/learn/assistant/new';

/** M7.4d2: "Hội thoại của bạn" and the way into a new chat. */
export function AssistantList() {
  const pathname = usePathname();
  const { state, load, more } = useAiPages(LIST_URL, readConversationsPage);
  const groups = conversationGroups(state.items, new Date());

  // A chat created here gets its URL first: read the first page again, once per id.
  const open = /^\/learn\/assistant\/(\d+)$/u.exec(pathname)?.[1];
  const reread = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      state.phase !== 'ready' ||
      !open ||
      reread.current === open ||
      state.items.some((item) => String(item.id) === open)
    )
      return;
    reread.current = open;
    void load();
  }, [state.phase, state.items, open, load]);

  return (
    <aside
      className={`ast-list${pathname === '/learn/assistant' ? '' : ' is-secondary'}`}
      aria-labelledby="ast-list-title"
      aria-busy={state.phase === 'loading'}
    >
      <h2 id="ast-list-title" className="ast-h2">
        {AI_TEXT.list}
      </h2>
      <Link className="btn btn--primary btn--block" href={NEW}>
        <Icon name="plus" />
        {AI_TEXT.fresh}
      </Link>
      {state.phase === 'ready' && groups.length === 0 && (
        <div className="ast-empty">
          <p className="ast-empty__title">{AI_TEXT.emptyTitle}</p>
          <p>{AI_TEXT.emptyText}</p>
          <Link className="btn btn--primary" href={NEW}>
            {AI_TEXT.first}
          </Link>
        </div>
      )}
      {groups.map((group) => (
        <div key={group.label} className="ast-group">
          <p className="ast-group__label">{group.label}</p>
          <ul className="ast-convs">
            {group.rows.map((row) => {
              const href = `/learn/assistant/${row.id}`;
              const kind = KIND_LABELS[row.kind];
              return (
                <li key={row.id}>
                  <Link
                    className="ast-conv"
                    href={href}
                    aria-current={pathname === href ? 'true' : undefined}
                  >
                    <span className="ast-conv__top">
                      <span className="ast-conv__title">
                        {row.title ?? AI_TEXT.fresh}
                      </span>
                      {kind && <span className="ast-kind">{kind}</span>}
                      <span className="ast-conv__time">{row.when}</span>
                    </span>
                    {row.preview !== null && (
                      <span className="ast-conv__prev">{row.preview}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {(state.phase === 'error' || state.phase === 'gone') && (
        <AiLoadError onRetry={() => void load()} />
      )}
      {state.more === 'error' && <AiLoadError onRetry={() => void more()} />}
      {state.next !== null && state.more !== 'error' && (
        <button
          className="ast-more"
          type="button"
          disabled={state.more === 'busy'}
          onClick={() => void more()}
        >
          {AI_TEXT.more}
        </button>
      )}
    </aside>
  );
}
