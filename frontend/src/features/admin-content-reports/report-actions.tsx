'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useRef, useState } from 'react';

import { ADMIN_ACTION } from '@/features/admin-shell/admin-labels';
import {
  failureCode,
  REPORT_TEXT_MAX,
  type ReportStatus,
} from '@/features/content-report/report-values';

import {
  ADMIN_REPORTS_COPY as COPY,
  OUTCOME_LABEL,
  OUTCOMES_OF,
  type ReportOutcome,
  type ReportTransition,
} from './admin-reports-values';

type Closing = 'resolved' | 'rejected';

const mainContent = () => document.getElementById('admin-content');

/**
 * Claim, resolve, reject: of the whole queue row (every open report up to
 * `reportId`) or of one appeal. The page is read again after a change.
 */
export function ReportActions({
  reportId,
  kind,
  canClaim,
}: {
  reportId: number;
  kind: 'report' | 'appeal';
  /** Something here is still `new`. */
  canClaim: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const [closing, setClosing] = useState<Closing>('resolved');
  const [outcome, setOutcome] = useState<ReportOutcome>('fixed');
  const [reply, setReply] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ReportStatus | null>(null);

  async function send(body: ReportTransition): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const response = await fetch(
        `/api/admin/content-reports/${reportId}/${kind === 'appeal' ? 'appeal/' : ''}status`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      if (response.ok) {
        setDone(body.status);
        // The button pressed goes away with the refreshed page.
        openerRef.current = null;
        if (body.status === 'in_progress') mainContent()?.focus();
        router.refresh();
        return true;
      }
      if (response.status === 401) router.push('/login');
      setError(
        (await failureCode(response)) === 'CONTENT_REPORT_STATE_CONFLICT'
          ? COPY.conflict
          : COPY.failed,
      );
    } catch {
      setError(COPY.failed);
    } finally {
      setBusy(false);
    }
    return false;
  }

  function openDialog(which: Closing, button: HTMLButtonElement) {
    openerRef.current = button;
    setClosing(which);
    setOutcome(OUTCOMES_OF[which][0]);
    setReply('');
    setMissing(false);
    setError(null);
    dialogRef.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reply.trim();
    if (closing === 'rejected' && text === '') {
      setMissing(true);
      replyRef.current?.focus();
      return;
    }
    const sent = await send({
      status: closing,
      outcome,
      ...(text === '' ? {} : { reply: text }),
    });
    if (sent) dialogRef.current?.close();
  }

  const rejecting = closing === 'rejected';
  return (
    <div className="crp-actions">
      <div className="crp-actions__row">
        {canClaim ? (
          <button
            className="adm-btn adm-btn--primary"
            type="button"
            disabled={busy}
            onClick={() => void send({ status: 'in_progress' })}
          >
            {COPY.claim}
          </button>
        ) : null}
        <button
          className="adm-btn adm-btn--outline"
          type="button"
          disabled={busy}
          onClick={(event) => openDialog('resolved', event.currentTarget)}
        >
          {COPY.resolve}
        </button>
        <button
          className="adm-btn adm-btn--outline"
          type="button"
          disabled={busy}
          onClick={(event) => openDialog('rejected', event.currentTarget)}
        >
          {COPY.reject}
        </button>
      </div>
      <p className="adm-muted" role="status">
        {done === 'in_progress' ? 'Đã nhận xử lý.' : null}
      </p>
      {error ? (
        <p className="adm-dialog__error" role="alert">
          {error}
        </p>
      ) : null}
      <dialog
        className="adm-dialog"
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        onClose={() => (openerRef.current ?? mainContent())?.focus()}
      >
        <form
          className="adm-dialog__body"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <h2 className="adm-dialog__title" id={`${id}-title`}>
            {rejecting ? COPY.reject : COPY.resolve}
            {kind === 'appeal' ? ' khiếu nại' : ' báo lỗi'}
          </h2>
          <div className="uo-field">
            <label className="uo-label" htmlFor={`${id}-outcome`}>
              {COPY.outcome}
            </label>
            <select
              className="adm-input"
              id={`${id}-outcome`}
              value={outcome}
              onChange={(event) =>
                setOutcome(event.target.value as ReportOutcome)
              }
            >
              {OUTCOMES_OF[closing].map((value) => (
                <option key={value} value={value}>
                  {OUTCOME_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="uo-field">
            <label className="uo-label" htmlFor={`${id}-reply`}>
              {COPY.reply}
              {rejecting ? null : ' (không bắt buộc)'}
            </label>
            <textarea
              className="adm-input uo-textarea"
              id={`${id}-reply`}
              ref={replyRef}
              rows={4}
              maxLength={REPORT_TEXT_MAX}
              required={rejecting}
              aria-invalid={missing || undefined}
              aria-describedby={rejecting ? `${id}-hint` : undefined}
              value={reply}
              onChange={(event) => {
                setReply(event.target.value);
                setMissing(false);
              }}
            />
            {rejecting ? (
              <p
                className={missing ? 'adm-dialog__error' : 'adm-dialog__text'}
                id={`${id}-hint`}
              >
                {missing ? COPY.replyMissing : COPY.rejectHint}
              </p>
            ) : null}
          </div>
          {error ? (
            <p className="adm-dialog__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="adm-dialog__actions">
            <button
              className="adm-btn adm-btn--outline"
              type="button"
              onClick={() => dialogRef.current?.close()}
            >
              {ADMIN_ACTION.cancel}
            </button>
            <button
              className="adm-btn adm-btn--primary"
              type="submit"
              disabled={busy}
            >
              {rejecting ? COPY.reject : COPY.resolve}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
