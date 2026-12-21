'use client';

import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { useLearnerToast } from '@/features/learner-shell/learner-toast';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';

import {
  MY_REPORTS_COPY as COPY,
  type MyReport,
  type MyReportsPage,
  MY_REPORTS_LIMIT,
  REPORT_CATEGORY_LABEL,
  REPORT_COPY,
  REPORT_STATUS_LABEL,
  REPORT_TEXT_MAX,
  type ReportStatus,
  reportWhen,
} from './report-values';
import { type SendFailure, useReportSend } from './use-report-send';

import './content-report.css';

/**
 * Counted in pages, not in rows on screen: a report sent elsewhere moves the
 * rows, and a repeated row is dropped.
 */
const nextPage = (page: number, { items, total }: MyReportsPage) =>
  items.length > 0 && page * MY_REPORTS_LIMIT < total ? page + 1 : null;

/** "Yêu cầu hỗ trợ của bạn" (Q519; mobile/support.html .sp-req). */
export function MyReports({ initial }: { initial: MyReportsPage }) {
  const [items, setItems] = useState(initial.items);
  /** The next page to ask for; null when there is none. */
  const [next, setNext] = useState(nextPage(1, initial));
  const [loading, setLoading] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [appealing, setAppealing] = useState<MyReport | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusList = useRef(false);
  // After an appeal the button that opened the dialog is gone. The list takes
  // the focus once the dialog has closed: until then the page is inert.
  useEffect(() => {
    const sent = focusList.current;
    // Also on opening: an answer that came while the dialog was closing.
    focusList.current = false;
    if (appealing === null && sent) listRef.current?.focus();
  }, [appealing]);
  const id = useId();

  async function more() {
    if (loading || next === null) return;
    setLoading(true);
    setMoreFailed(false);
    try {
      const response = await fetch(
        `/api/learner/content-reports?page=${next}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { data } = (await response.json()) as { data: MyReportsPage };
      setItems((shown) => [
        ...shown,
        ...data.items.filter(
          (item) => !shown.some((row) => row.id === item.id),
        ),
      ]);
      setNext(nextPage(next, data));
    } catch {
      setMoreFailed(true);
    }
    setLoading(false);
  }

  return (
    <>
      {items.length === 0 ? (
        <p className="my-report__meta">{COPY.empty}</p>
      ) : (
        <ul className="my-reports__list" ref={listRef} tabIndex={-1}>
          {items.map((report) => (
            <li className="my-report" key={report.id}>
              <div className="my-report__head">
                <h3 className="my-report__title">
                  {REPORT_COPY.title} - {report.targetLabel}
                </h3>
                <Status status={report.appeal?.status ?? report.status} />
              </div>
              <p className="my-report__meta">
                #{report.id} · {REPORT_CATEGORY_LABEL[report.category]}
                <br />
                Cập nhật: {reportWhen(report.updatedAt)}
              </p>
              {report.description ? (
                <p className="my-report__text">
                  <b>{COPY.yourText}:</b> {report.description}
                </p>
              ) : null}
              {report.reply ? (
                <p className="my-report__text my-report__reply">
                  <b>{COPY.reply}:</b> {report.reply}
                </p>
              ) : null}
              {report.appeal ? (
                <>
                  {report.appeal.reason ? (
                    <p className="my-report__text">
                      <b>{COPY.reason}:</b> {report.appeal.reason}
                    </p>
                  ) : null}
                  {report.appeal.reply ? (
                    <p className="my-report__text my-report__reply">
                      <b>{COPY.appealReply}:</b> {report.appeal.reply}
                    </p>
                  ) : null}
                </>
              ) : report.canAppeal ? (
                <div className="my-report__appeal">
                  <span className="my-report__meta">{COPY.disagree}</span>
                  <button
                    className="btn btn--outline"
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${COPY.appeal} #${report.id}`}
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setAppealing(report);
                    }}
                  >
                    {COPY.appeal}
                  </button>
                </div>
              ) : report.closedAt ? (
                <p className="my-report__meta">{COPY.expired}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {moreFailed ? (
        <p className="field__error" role="alert">
          {COPY.moreFailed}
        </p>
      ) : null}
      {next !== null ? (
        <button
          className="btn btn--outline my-reports__more"
          type="button"
          aria-busy={loading || undefined}
          onClick={() => void more()}
        >
          {COPY.more}
        </button>
      ) : null}
      <PrivacyDialog
        open={appealing !== null}
        onClose={() => {
          setAppealing(null);
          opener.current?.focus();
        }}
        labelledBy={`${id}-title`}
        describedBy={`${id}-target`}
      >
        {appealing ? (
          <AppealForm
            id={id}
            report={appealing}
            onClose={() => {
              setAppealing(null);
              opener.current?.focus();
            }}
            onSent={(updated, stillOpen) => {
              setItems((shown) =>
                shown.map((row) => (row.id === updated.id ? updated : row)),
              );
              if (!stillOpen) return;
              focusList.current = true;
              setAppealing(null);
            }}
          />
        ) : null}
      </PrivacyDialog>
    </>
  );
}

function Status({ status }: { status: ReportStatus }) {
  return (
    <span className={`my-report__status my-report__status--${status}`}>
      <span className="sr-only">Trạng thái: </span>
      {REPORT_STATUS_LABEL[status]}
    </span>
  );
}

function failureText({ code }: SendFailure): string {
  if (code === 'CONTENT_REPORT_APPEAL_EXPIRED') return COPY.expired;
  if (code === 'CONTENT_REPORT_ALREADY_APPEALED') return COPY.alreadyAppealed;
  return REPORT_COPY.failed;
}

function AppealForm({
  id,
  report,
  onClose,
  onSent,
}: {
  id: string;
  report: MyReport;
  onClose: () => void;
  onSent: (updated: MyReport, stillOpen: boolean) => void;
}) {
  const showToast = useLearnerToast();
  const { busy, send, stillOpen } = useReportSend();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim() === '') {
      setMissing(true);
      textRef.current?.focus();
      return;
    }
    setError(null);
    const result = await send<MyReport>(
      `/api/learner/content-reports/${report.id}/appeal`,
      { reason: reason.trim() },
    );
    if (result === null) return;
    if ('failure' in result) {
      setError(failureText(result.failure));
      return;
    }
    onSent(result.data, stillOpen());
    showToast(COPY.appealSent);
  }

  return (
    <form
      className="privacy-dialog__body"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <h2 id={`${id}-title`}>{COPY.appeal}</h2>
      <p className="report-target" id={`${id}-target`}>
        <span className="field__label">{REPORT_COPY.target}</span>{' '}
        <span className="report-target__name">{report.targetLabel}</span>
      </p>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-reason`}>
          {COPY.reason}
        </label>
        <textarea
          className="input report-text"
          id={`${id}-reason`}
          ref={textRef}
          rows={3}
          maxLength={REPORT_TEXT_MAX}
          required
          aria-invalid={missing || undefined}
          aria-describedby={missing ? `${id}-missing` : undefined}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setMissing(false);
          }}
        />
        {missing ? (
          <p className="field__error" id={`${id}-missing`}>
            {COPY.reasonMissing}
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="modal__actions">
        <button className="btn btn--outline" type="button" onClick={onClose}>
          {REPORT_COPY.cancel}
        </button>
        <button
          className="btn btn--primary"
          type="submit"
          aria-busy={busy || undefined}
        >
          {COPY.appeal}
        </button>
      </div>
    </form>
  );
}
