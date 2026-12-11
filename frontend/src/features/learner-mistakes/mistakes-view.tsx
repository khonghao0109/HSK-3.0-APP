'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state';
import { hasHan } from '@/features/learner-lesson/lesson-player-model';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import {
  filterChips,
  filterKey,
  formatMistakeDate,
  listQuery,
  mistakeHref,
  mistakeRowLabel,
  MISTAKES_TEXT as T,
  sessionHref,
  sourceLabel,
  canReview,
  summaryQuery,
  wrongBadgeTone,
  type MistakeFilter,
  type MistakeItem,
  type MistakeStatus,
  type MistakeSummary,
} from './mistakes-values';

type Page = { items: MistakeItem[]; page: number; totalPages: number };
/** `consent`: the learner is already on the way to /consent. */
type Failure = { status: number; consent?: true };
type Phase =
  | { kind: 'loading' }
  | { kind: 'error'; status: number }
  | {
      kind: 'ready';
      summary: MistakeSummary;
      /** Read with `source=lesson` for the open book only (G3). */
      lessonOnly: MistakeSummary | null;
      list: Page | null;
    };

/** Q436: the shared load-error sentence (state.tsx `load`). */
const LOAD_FAILED = 'Không tải được nội dung. Vui lòng thử lại.';

/** BFF read; `status` 0 is a network failure or an unreadable body. */
async function read(url: string): Promise<{ body: unknown } | Failure> {
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (isConsentRequiredResponse(response)) {
      goToConsent();
      return { status: 403, consent: true };
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { status: response.status };
    return body === null ? { status: 0 } : { body };
  } catch {
    return { status: 0 };
  }
}

function toPage(body: unknown): Page | null {
  const value = body as {
    data?: MistakeItem[];
    meta?: { page?: number; totalPages?: number };
  };
  if (!Array.isArray(value.data) || !value.meta) return null;
  return {
    items: value.data,
    page: value.meta.page ?? 1,
    totalPages: value.meta.totalPages ?? 1,
  };
}

/**
 * Sổ lỗi (M3.6 Pha 2a, mẫu mistakes.html web + mobile): counter, chips from
 * the summary, the "Đã sửa" toggle (Q454) and the list with "Xem thêm".
 */
export function MistakesView() {
  const router = useRouter();
  const [status, setStatus] = useState<MistakeStatus>('open');
  const [filter, setFilter] = useState<MistakeFilter>({ kind: 'all' });
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [more, setMore] = useState<'idle' | 'busy' | 'failed'>('idle');

  const fail = useCallback(
    (failure: Failure) => {
      if (failure.consent) return;
      // The BFF cleared the session cookies on both.
      if (failure.status === 401 || failure.status === 403) {
        return router.replace('/sign-in');
      }
      setPhase({ kind: 'error', status: failure.status });
    },
    [router],
  );

  // Only the latest read may update the screen: a slower answer for a filter
  // the learner already left must not replace the rows (review 11/12).
  const latest = useRef(0);

  const load = useCallback(
    async (nextStatus: MistakeStatus, nextFilter: MistakeFilter) => {
      const id = ++latest.current;
      const open = nextStatus === 'open';
      const [summary, list, lessons] = await Promise.all([
        read(`/api/learner/mistakes/summary?${summaryQuery(nextStatus)}`),
        read(`/api/learner/mistakes?${listQuery(nextFilter, nextStatus, 1)}`),
        open
          ? read(
              `/api/learner/mistakes/summary?${summaryQuery(nextStatus, 'lesson')}`,
            )
          : null,
      ]);
      if (id !== latest.current) return;
      if ('status' in summary) return fail(summary);
      if ('status' in list) return fail(list);
      if (lessons && 'status' in lessons) return fail(lessons);
      const data = (summary.body as { data?: MistakeSummary }).data;
      const lessonOnly = lessons
        ? (lessons.body as { data?: MistakeSummary }).data
        : null;
      const page = toPage(list.body);
      if (!data || !page || lessonOnly === undefined)
        return fail({ status: 0 });
      setMore('idle');
      setPhase({ kind: 'ready', summary: data, lessonOnly, list: page });
    },
    [fail],
  );

  // The first read, once; later reads follow a click.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load('open', { kind: 'all' });
  }, [load]);

  const choose = (nextStatus: MistakeStatus, nextFilter: MistakeFilter) => {
    setStatus(nextStatus);
    setFilter(nextFilter);
    setPhase((current) =>
      current.kind === 'ready' ? { ...current, list: null } : current,
    );
    void load(nextStatus, nextFilter);
  };

  const loadMore = async () => {
    if (phase.kind !== 'ready' || !phase.list || more === 'busy') return;
    setMore('busy');
    const id = latest.current;
    const next = await read(
      `/api/learner/mistakes?${listQuery(filter, status, phase.list.page + 1)}`,
    );
    if (id !== latest.current) return;
    const page = 'body' in next ? toPage(next.body) : null;
    if (!page) {
      if ('status' in next && (next.status === 401 || next.status === 403)) {
        return fail(next);
      }
      return setMore('failed');
    }
    setMore('idle');
    setPhase((current) =>
      current.kind === 'ready' && current.list
        ? {
            ...current,
            list: { ...page, items: [...current.list.items, ...page.items] },
          }
        : current,
    );
  };

  const summary = phase.kind === 'ready' ? phase.summary : null;
  const lessonOnly = phase.kind === 'ready' ? phase.lessonOnly : null;
  const canStart =
    status === 'open' && lessonOnly !== null && canReview(lessonOnly, filter);
  const total = summary?.total ?? 0;
  const countText = status === 'open' ? T.count(total) : T.fixedCount(total);
  const countUnit = status === 'open' ? T.countUnit : T.fixedUnit;
  const start = canStart && (
    <Link className="btn btn--primary mk-start" href={sessionHref(filter)}>
      <Icon name="rotate-cw" />
      {T.start}
    </Link>
  );

  return (
    <>
      <header className="appbar appbar--short m-only">
        <Link className="icon-btn" href="/learn/review" aria-label={T.back}>
          <Icon name="arrow-left" />
        </Link>
        <h1 className="appbar__title">{T.title}</h1>
        <span className="appbar__end" aria-hidden="true" />
      </header>

      <main className="mk">
        <div className="w-pagehead w-only">
          <div>
            <h1 className="w-h1">{T.title}</h1>
            <p className="w-lead">{T.lead}</p>
          </div>
          {summary && (
            <div className="mk-headactions">
              <p className="mk-headcount">
                <b>{total}</b> {countUnit}
              </p>
              {start}
            </div>
          )}
        </div>

        {phase.kind === 'loading' && <LoadingState label={T.loading} />}
        {phase.kind === 'error' && (
          <ErrorState
            kind={
              phase.status === 0
                ? 'offline'
                : phase.status >= 500
                  ? 'server'
                  : 'load'
            }
            code={phase.status >= 500 ? String(phase.status) : undefined}
            onRetry={() => {
              setPhase({ kind: 'loading' });
              void load(status, filter);
            }}
          />
        )}

        {phase.kind === 'ready' && (
          <section className="mk-card" aria-labelledby="mk-list-title">
            <div className="mk-mobile m-only">{start}</div>
            <h2 className="mk-mcount m-only">{countText}</h2>
            <h2 className="mk-title w-only" id="mk-list-title">
              {T.listTitle}
            </h2>
            <div className="mk-toolbar">
              <div className="mk-chips">
                <div
                  className="mk-chipgroup"
                  role="group"
                  aria-label={T.chipsLabel}
                >
                  {filterChips(phase.summary).map((chip) => (
                    <button
                      key={chip.key}
                      className="mk-chip"
                      type="button"
                      aria-pressed={chip.key === filterKey(filter)}
                      onClick={() => choose(status, chip.filter)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <div
                  className="mk-chipgroup"
                  role="group"
                  aria-label={T.statusLabel}
                >
                  <button
                    className="mk-chip"
                    type="button"
                    aria-pressed={status === 'fixed'}
                    onClick={() =>
                      choose(status === 'open' ? 'fixed' : 'open', {
                        kind: 'all',
                      })
                    }
                  >
                    <Icon name="check-circle" />
                    {T.fixed}
                  </button>
                </div>
              </div>
              <p className="mk-fine w-only">{T.sortNote}</p>
            </div>

            {phase.list === null ? (
              <LoadingState label={T.loading} />
            ) : phase.list.items.length === 0 ? (
              total === 0 && status === 'open' ? (
                <EmptyState
                  icon="check-circle"
                  title={T.emptyTitle}
                  text={T.emptyText}
                >
                  <Link className="btn btn--primary" href="/learn/review">
                    {T.emptyCta}
                  </Link>
                </EmptyState>
              ) : (
                <EmptyState icon="search" title={T.filteredEmpty}>
                  <button
                    className="btn btn--primary"
                    type="button"
                    onClick={() => choose('open', { kind: 'all' })}
                  >
                    {T.filteredCta}
                  </button>
                </EmptyState>
              )
            ) : (
              <>
                <ul className="mk-list">
                  {phase.list.items.map((item) => (
                    <MistakeRow key={`${item.source}:${item.id}`} item={item} />
                  ))}
                </ul>
                {more === 'failed' && (
                  <p className="mk-error" role="alert">
                    {LOAD_FAILED}
                  </p>
                )}
                {phase.list.page < phase.list.totalPages && (
                  <button
                    className="btn btn--outline mk-more"
                    type="button"
                    aria-busy={more === 'busy' || undefined}
                    onClick={() => void loadMore()}
                  >
                    {T.more}
                  </button>
                )}
              </>
            )}
          </section>
        )}

        <p className="mk-note">
          <Icon name="info" />
          {T.note}
        </p>
      </main>
    </>
  );
}

function MistakeRow({ item }: { item: MistakeItem }) {
  const date = formatMistakeDate(item.lastWrongAt);
  const href = mistakeHref(item);
  const body = (
    <>
      <span
        className="mk-row__q"
        lang={hasHan(item.preview) ? 'zh-Hans' : undefined}
        aria-hidden={href ? true : undefined}
      >
        {item.preview}
      </span>
      <span className="mk-row__meta" aria-hidden={href ? true : undefined}>
        <span>{sourceLabel(item)}</span>
        <span className="tabular">{date}</span>
      </span>
      <span className="mk-row__end" aria-hidden={href ? true : undefined}>
        <span
          className={`mk-badge mk-badge--${wrongBadgeTone(item.wrongCount)}`}
        >
          {T.wrongTimes(item.wrongCount)}
        </span>
        {item.fixed && (
          <span className="mk-badge mk-badge--neutral">{T.fixed}</span>
        )}
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <Link
          className="mk-row"
          href={href}
          aria-label={mistakeRowLabel(item, date)}
        >
          {body}
          <Icon name="chevron-right" className="mk-row__chev" />
        </Link>
      ) : (
        <div className="mk-row mk-row--static">{body}</div>
      )}
    </li>
  );
}
