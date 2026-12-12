'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  loadErrorKind,
} from '@/components/ui/state';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';

import {
  AI_CREATED,
  AI_LIST_DELETE,
  AI_TEXT,
  conversationGroups,
  KIND_LABELS,
  readConversationsPage,
} from './ai-values';
import { useAiPages } from './use-ai-pages';

const LIST_URL = '/api/learner/ai/conversations?limit=20';
const NEW = '/learn/assistant/new';

/** M7.4d2: "Hội thoại của bạn" and the way into a new chat. */
export function AssistantList() {
  const pathname = usePathname();
  const { state, load, more, top } = useAiPages(
    LIST_URL,
    readConversationsPage,
  );
  const router = useRouter();
  const ids = useId();
  // Mobile: deleted rows leave locally; the pages are not read again.
  const [removed, setRemoved] = useState<number[]>([]);
  const [asking, setAsking] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const removing = useRef(false);
  const groups = conversationGroups(
    state.items.filter((row) => !removed.includes(row.id)),
    new Date(),
  );

  const remove = async () => {
    const id = asking;
    setAsking(null);
    if (id === null || removing.current) return;
    removing.current = true;
    setFailed(false);
    try {
      const response = await fetch(`/api/learner/ai/conversations/${id}`, {
        method: 'DELETE',
        cache: 'no-store',
      });
      if (response.status === 401) router.replace('/sign-in');
      else if (!response.ok) setFailed(true);
      else {
        setRemoved((now) => [...now, id]);
        if (pathname === `/learn/assistant/${id}`)
          router.replace('/learn/assistant');
      }
    } catch {
      setFailed(true);
    } finally {
      removing.current = false;
    }
  };

  // Only a chat created here is missing from the list: put it on top.
  useEffect(() => {
    const created = () => void top();
    window.addEventListener(AI_CREATED, created);
    return () => window.removeEventListener(AI_CREATED, created);
  }, [top]);

  return (
    <aside
      className={`ast-list${pathname === '/learn/assistant' ? '' : ' is-secondary'}`}
      aria-labelledby="ast-list-title"
    >
      <h2 id="ast-list-title" className="ast-h2">
        {AI_TEXT.list}
      </h2>
      <Link className="btn btn--primary btn--block" href={NEW}>
        <Icon name="plus" />
        {AI_TEXT.fresh}
      </Link>
      {state.phase === 'loading' && state.items.length === 0 && (
        <LoadingState label={AI_TEXT.loadingList} />
      )}
      {state.phase === 'ready' && groups.length === 0 && (
        <EmptyState
          icon="message-circle"
          title={AI_TEXT.emptyTitle}
          text={AI_TEXT.emptyText}
        >
          <Link className="btn btn--primary" href={NEW}>
            {AI_TEXT.first}
          </Link>
        </EmptyState>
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
                      <span id={`${ids}-${row.id}`} className="ast-conv__title">
                        {row.title ?? AI_TEXT.fresh}
                      </span>
                      {kind && <span className="ast-kind">{kind}</span>}
                      <span className="ast-conv__time">{row.when}</span>
                    </span>
                    {row.preview !== null && (
                      <span className="ast-conv__prev">{row.preview}</span>
                    )}
                  </Link>
                  <button
                    className="icon-btn ast-conv__del"
                    type="button"
                    aria-label={AI_LIST_DELETE.remove}
                    aria-describedby={`${ids}-${row.id}`}
                    onClick={() => setAsking(row.id)}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {failed && (
        <p className="ast-error" role="alert">
          {AI_LIST_DELETE.failed}
        </p>
      )}
      {(state.phase === 'error' || state.phase === 'gone') && (
        <ErrorState kind={loadErrorKind()} onRetry={() => void load()} />
      )}
      {state.more === 'error' && (
        <ErrorState kind={loadErrorKind()} onRetry={() => void more()} />
      )}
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
      <PrivacyDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        labelledBy={`${ids}-del`}
        describedBy={`${ids}-del-body`}
      >
        <div className="privacy-dialog__body">
          <h2 id={`${ids}-del`}>{AI_LIST_DELETE.title}</h2>
          <p className="muted" id={`${ids}-del-body`}>
            {AI_LIST_DELETE.body}
          </p>
          <div className="modal__actions">
            <button
              className="btn btn--outline"
              type="button"
              onClick={() => setAsking(null)}
            >
              {AI_LIST_DELETE.cancel}
            </button>
            <button
              className="btn btn--danger"
              type="button"
              onClick={() => void remove()}
            >
              {AI_LIST_DELETE.confirm}
            </button>
          </div>
        </div>
      </PrivacyDialog>
    </aside>
  );
}
