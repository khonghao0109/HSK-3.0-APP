'use client';

import { useRouter } from 'next/navigation';
import {
  FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react';

import { ADMIN_ACTION } from '@/features/admin-shell/admin-labels';
import { SESSION_LOGIN_PATH } from '@/features/content/content-values';
import {
  DialogShell,
  useNativeDialog,
} from '@/features/tests/test-builder-dialogs';

import {
  canRollbackMeaningBatch,
  isUnreviewedMeaningBatch,
  MEANING_ROLLBACK_SOURCE,
  MEANINGS_TEXT,
  meaningBatchErrorMessage,
} from './meanings-values';

/**
 * Thao tác lô nghĩa (M1.2a, Q460): duyệt cả lô (bắt tick xác nhận, gửi hash
 * đang xem), từ chối kèm ghi chú, hoàn tác theo `dataSourceCode`. Client thuần,
 * không kéo Zod.
 */

type PostResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; message: string; status: number };

/** POST JSON tới BFF; 401 → về trang đăng nhập. */
export function useMeaningBatchPost() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  async function post(
    url: string,
    body: string,
    headers: Record<string, string> = {},
  ): Promise<PostResult> {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', ...headers },
        body,
      });
      const payload = (await response.json().catch(() => null)) as {
        data?: Record<string, unknown>;
        error?: { code?: unknown };
      } | null;
      if (response.ok) return { ok: true, data: payload?.data ?? {} };
      if (response.status === 401) router.replace(SESSION_LOGIN_PATH);
      const code = payload?.error?.code;
      return {
        ok: false,
        status: response.status,
        message: meaningBatchErrorMessage(
          response.status,
          typeof code === 'string' ? code : undefined,
        ),
      };
    } catch {
      return { ok: false, status: 0, message: MEANINGS_TEXT.serverError };
    } finally {
      setBusy(false);
    }
  }
  return {
    post,
    pending: busy || refreshing,
    refresh: () => startRefresh(() => router.refresh()),
  };
}

function validNote(value: string): string | null {
  const note = value.trim();
  return note.length >= 3 && note.length <= 500 ? note : null;
}

/** Dialog có ô ghi chú bắt buộc 3..500 (từ chối, hoàn tác). */
function NoteDialog({
  open,
  title,
  text,
  label,
  placeholder,
  submit,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  text: string;
  label: string;
  placeholder?: string;
  submit: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (note: string | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const fieldId = useId();
  // Trước effect của useNativeDialog: focus còn ở nút đã mở dialog.
  useEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);
  useNativeDialog(open, ref, fieldRef, openerRef);
  return (
    <DialogShell
      dialogRef={ref}
      labelId={titleId}
      className="adm-mb-dialog"
      busy={pending}
      onCancel={onClose}
    >
      {open ? (
        <form
          className="adm-mb-dialog__body"
          noValidate
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            onSubmit(validNote(fieldRef.current?.value ?? ''));
          }}
        >
          <h2 className="adm-mb-dialog__title" id={titleId}>
            {title}
          </h2>
          <p>{text}</p>
          <div className="adm-field">
            <label className="adm-field__label" htmlFor={fieldId}>
              {label}
            </label>
            <textarea
              ref={fieldRef}
              className="adm-input"
              id={fieldId}
              rows={3}
              maxLength={500}
              placeholder={placeholder}
              disabled={pending}
            />
          </div>
          {error ? (
            <p className="adm-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="adm-mb-dialog__actions">
            <button
              className="adm-btn adm-btn--outline"
              type="button"
              disabled={pending}
              onClick={onClose}
            >
              {ADMIN_ACTION.cancel}
            </button>
            <button
              className="adm-btn adm-btn--danger"
              type="submit"
              disabled={pending}
            >
              {submit}
            </button>
          </div>
        </form>
      ) : null}
    </DialogShell>
  );
}

/**
 * Nút + dialog hoàn tác. Luôn render (kể cả khi lô không hoàn tác được) để
 * câu báo thành công còn sau `router.refresh()` đổi trạng thái dòng.
 */
export function MeaningBatchRollback({
  batchId,
  dataSourceCode,
  status,
  showDisabled = false,
}: {
  batchId: string;
  dataSourceCode: string;
  status: string;
  /** Chi tiết lô: hiện nút aria-disabled kèm lý do như meaning-review.html. */
  showDisabled?: boolean;
}) {
  const { post, pending, refresh } = useMeaningBatchPost();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const hintId = useId();
  const rollbackable = MEANING_ROLLBACK_SOURCE.test(dataSourceCode);
  const enabled = rollbackable && canRollbackMeaningBatch(status);
  const hint = isUnreviewedMeaningBatch(status);

  async function submit(reason: string | null) {
    if (!reason) {
      setError(MEANINGS_TEXT.noteLength);
      return;
    }
    const result = await post(
      '/api/admin/meanings/rollback',
      JSON.stringify({ dataSourceCode, reason }),
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const counts = result.data.counts as
      { meanings?: number; examples?: number } | undefined;
    setOpen(false);
    setDone(
      MEANINGS_TEXT.rolledBack(
        batchId,
        counts?.meanings ?? 0,
        counts?.examples ?? 0,
      ),
    );
    refresh();
  }

  return (
    <>
      {enabled ? (
        <button
          className="adm-btn adm-btn--outline adm-btn--sm"
          type="button"
          aria-label={`${MEANINGS_TEXT.rollback} ${batchId}`}
          disabled={pending}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          {showDisabled ? MEANINGS_TEXT.rollback : MEANINGS_TEXT.rollbackShort}
        </button>
      ) : showDisabled && rollbackable ? (
        <>
          <button
            className="adm-btn adm-btn--outline adm-btn--sm"
            type="button"
            aria-disabled="true"
            aria-describedby={hint ? hintId : undefined}
            title={MEANINGS_TEXT.rollbackDisabled}
          >
            {MEANINGS_TEXT.rollback}
          </button>
          {hint ? (
            <p className="adm-mb-hint" id={hintId}>
              {MEANINGS_TEXT.rollbackDisabledHint}
            </p>
          ) : null}
        </>
      ) : null}
      {done ? (
        <p className="adm-mb-done" role="status">
          {done}
        </p>
      ) : null}
      <NoteDialog
        open={open}
        title={MEANINGS_TEXT.rollbackTitle(batchId)}
        text={MEANINGS_TEXT.rollbackText}
        label={MEANINGS_TEXT.rollbackReason}
        placeholder={MEANINGS_TEXT.rollbackPlaceholder}
        submit={pending ? MEANINGS_TEXT.rollingBack : MEANINGS_TEXT.rollback}
        pending={pending}
        error={error}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      />
    </>
  );
}

/** Thao tác ở chi tiết lô: Duyệt lô, Từ chối lô, Hoàn tác lô. */
export function MeaningBatchActions({
  batch,
  meaningsToShow,
  selfCreated,
}: {
  batch: {
    id: number | null;
    batchId: string;
    status: string;
    entries: number;
    dataSourceCode: string;
    contentSha256: string;
  };
  /** Số nghĩa sẽ hiện cho người học (`plan.meaningsToCreate`). */
  meaningsToShow: number;
  selfCreated: boolean;
}) {
  const { post, pending, refresh } = useMeaningBatchPost();
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const approveRef = useRef<HTMLDialogElement>(null);
  const checkRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const approveTitleId = useId();
  const approveTextId = useId();
  useNativeDialog(dialog === 'approve', approveRef, checkRef, openerRef);

  async function send(action: 'approve' | 'reject', body: unknown) {
    const result = await post(
      `/api/admin/meanings/${batch.id}/${action}`,
      JSON.stringify(body),
    );
    if (!result.ok) {
      if (result.status === 409) {
        // Lỗi nạp/trạng thái: dữ liệu trong dialog đã cũ → đóng, báo ở trang
        // và đọc lại chi tiết (`lastError`, trạng thái mới).
        setDialog(null);
        setPageError(result.message);
        refresh();
      } else {
        setError(result.message);
      }
      return;
    }
    setDialog(null);
    setDone(
      action === 'approve'
        ? MEANINGS_TEXT.approved(batch.batchId)
        : MEANINGS_TEXT.rejected(batch.batchId),
    );
    refresh();
  }

  function openDialog(kind: 'approve' | 'reject', opener: HTMLElement) {
    openerRef.current = opener;
    setError(null);
    setPageError(null);
    setConfirmed(false);
    setDialog(kind);
  }

  const canDecide = batch.id !== null;
  return (
    <div className="adm-mb-actions">
      <div className="adm-mb-actions__row">
        {canDecide && batch.status === 'ready' ? (
          <button
            className="adm-btn adm-btn--primary"
            type="button"
            disabled={pending}
            onClick={(event) => openDialog('approve', event.currentTarget)}
          >
            {MEANINGS_TEXT.approve}
          </button>
        ) : null}
        {canDecide &&
        (batch.status === 'ready' || batch.status === 'failed') ? (
          <button
            className="adm-btn adm-btn--outline"
            type="button"
            disabled={pending}
            onClick={(event) => openDialog('reject', event.currentTarget)}
          >
            {MEANINGS_TEXT.reject}
          </button>
        ) : null}
        <MeaningBatchRollback
          batchId={batch.batchId}
          dataSourceCode={batch.dataSourceCode}
          status={batch.status}
          showDisabled
        />
      </div>
      {done ? (
        <p className="adm-mb-done" role="status">
          {done}
        </p>
      ) : null}
      {pageError ? (
        <p className="adm-form-error" role="alert">
          {pageError}
        </p>
      ) : null}

      <DialogShell
        dialogRef={approveRef}
        labelId={approveTitleId}
        className="adm-mb-dialog"
        busy={pending}
        onCancel={() => setDialog(null)}
      >
        {dialog === 'approve' ? (
          <form
            className="adm-mb-dialog__body"
            aria-describedby={approveTextId}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (confirmed && !pending) {
                void send('approve', {
                  contentSha256: batch.contentSha256,
                  confirmed: true,
                });
              }
            }}
          >
            <h2 className="adm-mb-dialog__title" id={approveTitleId}>
              {MEANINGS_TEXT.approveTitle(batch.batchId)}
            </h2>
            <p id={approveTextId}>
              {MEANINGS_TEXT.approveText(meaningsToShow, batch.entries)}
            </p>
            {selfCreated ? (
              <p className="adm-review-form__self-warning" role="note">
                {MEANINGS_TEXT.selfApproveWarning}
              </p>
            ) : null}
            <label className="adm-mb-check">
              <input
                ref={checkRef}
                type="checkbox"
                checked={confirmed}
                disabled={pending}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {MEANINGS_TEXT.approveConfirm(batch.entries)}
            </label>
            {error ? (
              <p className="adm-form-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="adm-mb-dialog__actions">
              <button
                className="adm-btn adm-btn--outline"
                type="button"
                disabled={pending}
                onClick={() => setDialog(null)}
              >
                {ADMIN_ACTION.cancel}
              </button>
              <button
                className="adm-btn adm-btn--primary"
                type="submit"
                disabled={!confirmed || pending}
              >
                {pending ? MEANINGS_TEXT.approving : MEANINGS_TEXT.approve}
              </button>
            </div>
          </form>
        ) : null}
      </DialogShell>

      <NoteDialog
        open={dialog === 'reject'}
        title={MEANINGS_TEXT.rejectTitle(batch.batchId)}
        text={MEANINGS_TEXT.rejectText}
        label={MEANINGS_TEXT.rejectNote}
        submit={pending ? MEANINGS_TEXT.rejecting : MEANINGS_TEXT.reject}
        pending={pending}
        error={error}
        onClose={() => setDialog(null)}
        onSubmit={(note) => {
          if (!note) {
            setError(MEANINGS_TEXT.noteLength);
            return;
          }
          void send('reject', { note });
        }}
      />
    </div>
  );
}
