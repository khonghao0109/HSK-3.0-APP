'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ADMIN_ACTION,
  adminDateTime,
} from '@/features/admin-shell/admin-labels';

import {
  AI_FEEDBACK_FILTERS,
  AI_FEEDBACK_LABEL,
  bffData,
  type AiFeedbackFilter,
  type AiFeedbackItem,
  type AiFeedbackPage,
} from './admin-ai-values';

const COLLAPSED_LENGTH = 160;
const TEXT_FIELDS = [
  ['note', 'Ghi chú'],
  ['questionText', 'Câu hỏi'],
  ['answerText', 'Câu trả lời'],
] as const;

async function fetchPage(
  filter: AiFeedbackFilter,
  cursor: number | null,
): Promise<{ page: AiFeedbackPage } | { status: number }> {
  const query = new URLSearchParams();
  if (filter !== 'all') query.set('rating', filter);
  if (cursor !== null) query.set('cursor', String(cursor));
  const search = query.toString();
  try {
    const response = await fetch(
      `/api/admin/ai/feedback${search ? `?${search}` : ''}`,
      { credentials: 'same-origin', cache: 'no-store' },
    );
    if (!response.ok) return { status: response.status };
    const page = bffData<AiFeedbackPage>(await response.json());
    return page && Array.isArray(page.items) ? { page } : { status: 0 };
  } catch {
    return { status: 0 };
  }
}

/**
 * AI feedback list (M7.4d1, Q392: no learner identity). Everything is read
 * through the GET BFF route. Each request takes a sequence number and an
 * answer that is no longer the latest is dropped, so a filter change during a
 * load can neither mix nor repeat rows. Learner and model text is rendered as
 * text nodes only.
 */
export function AiFeedbackList() {
  const router = useRouter();
  const sequence = useRef(0);
  const [filter, setFilter] = useState<AiFeedbackFilter>('report');
  const [items, setItems] = useState<AiFeedbackItem[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'idle' | 'error'>('loading');
  const [added, setAdded] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  /** `shown` = rows on screen when the request starts ([] for a first page). */
  const load = useCallback(
    (
      rating: AiFeedbackFilter,
      cursor: number | null,
      shown: AiFeedbackItem[],
    ): void => {
      const mine = ++sequence.current;
      void fetchPage(rating, cursor).then((result) => {
        if (mine !== sequence.current) return;
        if ('status' in result) {
          if (result.status === 401) router.push('/login');
          setStatus('error');
          return;
        }
        const fresh = result.page.items.filter(
          (item) => !shown.some((row) => row.id === item.id),
        );
        setItems([...shown, ...fresh]);
        setNextCursor(result.page.nextCursor);
        setAdded(cursor === null ? null : fresh.length);
        setStatus('idle');
      });
    },
    [router],
  );

  useEffect(() => {
    load('report', null, []);
  }, [load]);

  function start(rating: AiFeedbackFilter, more: boolean): void {
    setStatus('loading');
    setAdded(null);
    if (!more) {
      setFilter(rating);
      setItems([]);
      setNextCursor(null);
    }
    load(rating, more ? nextCursor : null, more ? items : []);
  }

  function longText(key: string, text: string | null) {
    if (text === null) return '—';
    // Code points, not UTF-16 units: never cut inside a surrogate pair.
    const chars = Array.from(text);
    if (chars.length <= COLLAPSED_LENGTH) return text;
    const open = expanded.has(key);
    return (
      <>
        {open ? text : `${chars.slice(0, COLLAPSED_LENGTH).join('')}…`}{' '}
        <button
          className="aif-more"
          type="button"
          aria-expanded={open}
          onClick={() =>
            setExpanded((current) => {
              const next = new Set(current);
              if (!next.delete(key)) next.add(key);
              return next;
            })
          }
        >
          {open ? 'Thu gọn' : 'Xem thêm'}
        </button>
      </>
    );
  }

  return (
    <>
      <div
        className="aif-filter"
        role="group"
        aria-label="Lọc theo loại phản hồi"
      >
        {AI_FEEDBACK_FILTERS.map((option) => (
          <button
            className="aif-filter__btn"
            type="button"
            key={option}
            aria-pressed={filter === option}
            onClick={() => start(option, false)}
          >
            {AI_FEEDBACK_LABEL[option]}
          </button>
        ))}
      </div>

      <section
        className="adm-card adm-card--clip"
        aria-labelledby="aif-list-title"
      >
        <h2 className="sr-only" id="aif-list-title">
          Danh sách phản hồi AI
        </h2>
        {items.length > 0 ? (
          <>
            <div className="adm-table-wrap adm-table-wrap--swap">
              <table className="adm-table aif-table">
                <caption className="sr-only">Danh sách phản hồi AI</caption>
                <thead>
                  <tr>
                    <th scope="col">Loại</th>
                    <th scope="col">Lý do</th>
                    {TEXT_FIELDS.map(([field, label]) => (
                      <th scope="col" key={field}>
                        {label}
                      </th>
                    ))}
                    <th scope="col">Thời gian</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>{AI_FEEDBACK_LABEL[item.rating]}</td>
                      <td className="adm-break-anywhere">
                        {item.reason ?? '—'}
                      </td>
                      {TEXT_FIELDS.map(([field]) => (
                        <td className="aif-text adm-break-anywhere" key={field}>
                          {longText(`${item.id}:${field}`, item[field])}
                        </td>
                      ))}
                      <td className="aif-nowrap">
                        {adminDateTime(item.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ol className="adm-record-list adm-record-list--swap">
              {items.map((item) => (
                <li key={item.id}>
                  <div className="adm-record-list__head">
                    <strong>{AI_FEEDBACK_LABEL[item.rating]}</strong>
                    <span className="adm-muted">
                      {adminDateTime(item.createdAt)}
                    </span>
                  </div>
                  <dl className="adm-record-list__facts aif-facts">
                    <div>
                      <dt>Lý do</dt>
                      <dd className="adm-break-anywhere">
                        {item.reason ?? '—'}
                      </dd>
                    </div>
                    {TEXT_FIELDS.map(([field, label]) => (
                      <div key={field}>
                        <dt>{label}</dt>
                        <dd className="aif-text adm-break-anywhere">
                          {longText(`${item.id}:${field}`, item[field])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ol>
          </>
        ) : status === 'error' ? null : status === 'loading' ? (
          <div className="adm-panel" role="status">
            <span className="sr-only">Đang tải nội dung</span>
            {Array.from({ length: 4 }, (_, index) => (
              <div className="adm-skeleton adm-skeleton--row" key={index} />
            ))}
          </div>
        ) : (
          <p className="adm-empty">
            {filter === 'all'
              ? 'Chưa có phản hồi nào.'
              : 'Không có phản hồi nào khớp bộ lọc.'}
          </p>
        )}

        <p className="aif-live" role="status" aria-live="polite">
          {added === null ? null : `Đã tải thêm ${added} phản hồi.`}
        </p>

        {status === 'error' ? (
          <div className="adm-empty" role="alert">
            <p>Không tải được phản hồi. Thử lại sau.</p>
            <button
              className="adm-btn adm-btn--outline"
              type="button"
              onClick={() => start(filter, items.length > 0)}
            >
              {ADMIN_ACTION.retry}
            </button>
          </div>
        ) : nextCursor !== null ? (
          <div className="aif-more-row">
            <button
              className="adm-btn adm-btn--outline"
              type="button"
              disabled={status === 'loading'}
              onClick={() => start(filter, true)}
            >
              {status === 'loading' ? 'Đang tải…' : 'Tải thêm'}
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
