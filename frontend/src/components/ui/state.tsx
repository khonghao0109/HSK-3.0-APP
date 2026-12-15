'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from './icon';

/**
 * UI-UP Pha 1: shared empty / error / loading states of the learner web,
 * after docs/ui_reference/web/state-{empty,offline,loading}.html. Styles in
 * app/(learner)/learner-states.css. Pages adopt them in UI-UP pha 2–3.
 */

export function EmptyState({
  icon,
  title,
  text,
  heading,
  children,
}: {
  icon: string;
  title: string;
  text?: string;
  /** A page whose state replaces its content keeps the title a heading. */
  heading?: 'h2';
  children?: ReactNode;
}) {
  const Title = heading ?? 'p';
  return (
    <div className="state">
      <span className="state__icon">
        <Icon name={icon} size={32} />
      </span>
      <Title className="state__title">{title}</Title>
      {text ? <p className="state__text">{text}</p> : null}
      {children ? <div className="state__actions">{children}</div> : null}
    </div>
  );
}

/** Q436: one set of load-error sentences for web and mobile. */
export const LOAD_ERRORS = {
  offline: {
    icon: 'wifi-off',
    tone: 'danger',
    text: 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
  },
  load: {
    icon: 'alert-triangle',
    tone: 'warn',
    text: 'Không tải được nội dung. Vui lòng thử lại.',
  },
  server: {
    icon: 'alert-triangle',
    tone: 'danger',
    text: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
  },
} as const;

/** A failed client fetch: offline when the browser says so, else a load error. */
export function loadErrorKind(): 'offline' | 'load' {
  return typeof navigator !== 'undefined' && navigator.onLine === false
    ? 'offline'
    : 'load';
}

export function ErrorState({
  kind,
  code,
  homeHref,
  ...retry
}: {
  kind: keyof typeof LOAD_ERRORS;
  /** Shown as "Mã lỗi: …" (server errors). */
  code?: string;
  /** Adds "Về trang chủ" next to Thử lại. */
  homeHref?: string;
} & (
  | { onRetry: () => void }
  /** A server page re-reads on navigation: Thử lại is a link (UI-UP 2b2). */
  | { retryHref: string }
)) {
  const error = LOAD_ERRORS[kind];
  return (
    <div className="state" role="alert">
      <span className={`state__icon state__icon--${error.tone}`}>
        <Icon name={error.icon} size={32} />
      </span>
      <p className="state__text">{error.text}</p>
      {code ? <p className="state__code">Mã lỗi: {code}</p> : null}
      <div className="state__actions">
        {'retryHref' in retry ? (
          <Link className="btn btn--primary" href={retry.retryHref}>
            <Icon name="refresh" />
            Thử lại
          </Link>
        ) : (
          <button
            className="btn btn--primary"
            type="button"
            onClick={retry.onRetry}
          >
            <Icon name="refresh" />
            Thử lại
          </button>
        )}
        {homeHref ? (
          <Link className="btn btn--outline" href={homeHref}>
            Về trang chủ
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A status region whose label is real text (sr-only), so it is in the
 * accessibility tree and read when reached; the skeleton lines are decoration
 * only. No aria-busy: the region is unmounted when the content arrives, so it
 * would never turn false and would keep the region silent.
 */
export function LoadingState({
  label = 'Đang tải nội dung',
  children,
}: {
  label?: string;
  children?: ReactNode;
}) {
  return (
    <div className="state-loading" role="status">
      <span className="sr-only">{label}</span>
      {children ?? (
        <>
          <span className="skeleton skeleton--title" aria-hidden="true" />
          <span className="skeleton" aria-hidden="true" />
          <span className="skeleton skeleton--short" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
