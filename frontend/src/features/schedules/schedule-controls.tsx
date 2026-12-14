'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type RefObject } from 'react';

import { adminDateTime } from '@/features/admin-shell/admin-labels';
import { SESSION_LOGIN_PATH } from '@/features/content/content-values';
import {
  DialogShell,
  useNativeDialog,
} from '@/features/tests/test-builder-dialogs';

import {
  publishAtRangeError,
  SCHEDULE_TEXT,
  scheduleActionError,
  scheduleFailureReason,
  scheduleSummary,
  utcIsoToVnLocal,
  vnLocalToUtcIso,
  type ScheduleEntityType,
  type ScheduleRow,
} from './schedule-values';

/**
 * M5.4 — hẹn giờ xuất bản trong khối "Quy trình xuất bản" và bảng
 * /admin/schedules. Không có mockup (Q461): dialog theo khuôn `.adm-level-dialog`.
 * Client thuần: không import module kéo Zod (client-bundle-guard).
 */

type Outcome = { ok: true } | { ok: false; status: number; code?: string };

async function send(
  path: string,
  method: 'POST' | 'PATCH',
  body?: unknown,
): Promise<Outcome> {
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
    if (response.ok) return { ok: true };
    const payload = (await response.json().catch(() => null)) as {
      error?: { code?: unknown };
    } | null;
    const code = payload?.error?.code;
    return {
      ok: false,
      status: response.status,
      ...(typeof code === 'string' ? { code } : {}),
    };
  } catch {
    return { ok: false, status: 503 };
  }
}

/** 401 → đăng nhập lại; còn lại trả câu lỗi tiếng Việt (null = thành công). */
function useScheduleAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(
    path: string,
    method: 'POST' | 'PATCH',
    body?: unknown,
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    const outcome = await send(path, method, body);
    setBusy(false);
    if (outcome.ok) {
      router.refresh();
      return true;
    }
    if (outcome.status === 401) {
      router.replace(SESSION_LOGIN_PATH);
      return false;
    }
    setError(scheduleActionError(outcome.status, outcome.code));
    return false;
  }
  return { busy, error, setError, run };
}

function ScheduleTimeDialog({
  open,
  title,
  initial,
  busy,
  error,
  openerRef,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  initial: string;
  busy: boolean;
  error: string | null;
  openerRef: RefObject<HTMLButtonElement | null>;
  onSubmit: (publishAt: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const inputId = useId();
  const [value, setValue] = useState(initial);
  const [fieldError, setFieldError] = useState<string | null>(null);
  useNativeDialog(open, dialogRef, inputRef, openerRef);

  function submit() {
    const iso = vnLocalToUtcIso(value);
    const message =
      iso === null
        ? SCHEDULE_TEXT.requiredTime
        : publishAtRangeError(iso, Date.now());
    setFieldError(message);
    if (iso !== null && message === null) onSubmit(iso);
    else inputRef.current?.focus();
  }

  const shown = fieldError ?? error;
  return (
    <DialogShell
      dialogRef={dialogRef}
      labelId={titleId}
      className="adm-level-dialog"
      busy={busy}
      onCancel={onClose}
    >
      <form
        className="adm-level-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 className="adm-level-dialog__title" id={titleId}>
          {title}
        </h2>
        <p className="adm-muted">{SCHEDULE_TEXT.dialogHelp}</p>
        <label className="adm-field" htmlFor={inputId}>
          <span className="adm-field__label">{SCHEDULE_TEXT.fieldLabel}</span>
          <input
            ref={inputRef}
            id={inputId}
            className="adm-input"
            type="datetime-local"
            value={value}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={shown ? `${inputId}-error` : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setFieldError(null);
            }}
          />
        </label>
        {shown ? (
          <p className="adm-form-error" id={`${inputId}-error`} role="alert">
            {shown}
          </p>
        ) : null}
        <div className="adm-level-dialog__actions">
          <button
            className="adm-btn adm-btn--ghost"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {SCHEDULE_TEXT.close}
          </button>
          <button
            className="adm-btn adm-btn--primary"
            type="submit"
            disabled={busy}
          >
            {busy ? SCHEDULE_TEXT.saving : SCHEDULE_TEXT.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

/** Nút huỷ lịch `pending` kèm dialog xác nhận (dùng ở trang nội dung và bảng). */
export function ScheduleCancelButton({
  scheduleId,
  label = SCHEDULE_TEXT.cancel,
  accessibleName,
}: {
  scheduleId: number;
  label?: string;
  accessibleName?: string;
}) {
  const openerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const action = useScheduleAction();
  useNativeDialog(open, dialogRef, keepRef, openerRef);

  return (
    <>
      <button
        ref={openerRef}
        className="adm-btn adm-btn--ghost"
        type="button"
        aria-label={accessibleName}
        onClick={() => {
          action.setError(null);
          setOpen(true);
        }}
      >
        {label}
      </button>
      <DialogShell
        dialogRef={dialogRef}
        labelId={titleId}
        className="adm-level-dialog"
        busy={action.busy}
        onCancel={() => setOpen(false)}
      >
        <div className="adm-level-dialog__body">
          <h2 className="adm-level-dialog__title" id={titleId}>
            {SCHEDULE_TEXT.cancelTitle}
          </h2>
          <p>{SCHEDULE_TEXT.cancelHelp}</p>
          {action.error ? (
            <p className="adm-form-error" role="alert">
              {action.error}
            </p>
          ) : null}
          <div className="adm-level-dialog__actions">
            <button
              ref={keepRef}
              className="adm-btn adm-btn--ghost"
              type="button"
              disabled={action.busy}
              onClick={() => setOpen(false)}
            >
              {SCHEDULE_TEXT.close}
            </button>
            <button
              className="adm-btn adm-btn--danger"
              type="button"
              disabled={action.busy}
              onClick={() =>
                void action
                  .run(`/api/admin/schedules/${scheduleId}/cancel`, 'POST')
                  .then((ok) => {
                    if (ok) setOpen(false);
                  })
              }
            >
              {action.busy
                ? SCHEDULE_TEXT.cancelling
                : SCHEDULE_TEXT.cancelConfirm}
            </button>
          </div>
        </div>
      </DialogShell>
    </>
  );
}

/**
 * Hẹn giờ trong khối quy trình: nút "Hẹn giờ xuất bản" chỉ khi bản sửa mới
 * nhất đã duyệt và chưa xuất bản (`canSchedule`), dòng lịch `pending` với
 * "Đổi giờ"/"Huỷ hẹn giờ", cảnh báo lịch `failed` gần nhất.
 */
export function ScheduleControls({
  entityType,
  entityId,
  revisionId,
  canSchedule,
  disabled,
  rows,
}: {
  entityType: ScheduleEntityType;
  entityId: number;
  revisionId: number | null;
  canSchedule: boolean;
  disabled: boolean;
  rows: ScheduleRow[];
}) {
  const { pending, failed } = scheduleSummary(rows);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Đổi key mỗi lần mở để dialog lấy lại giá trị ban đầu.
  const [openCount, setOpenCount] = useState(0);
  const action = useScheduleAction();

  function openDialog() {
    action.setError(null);
    setOpenCount((count) => count + 1);
    setOpen(true);
  }

  async function save(publishAt: string) {
    const ok = pending
      ? await action.run(`/api/admin/schedules/${pending.id}`, 'PATCH', {
          publishAt,
        })
      : await action.run('/api/admin/schedules', 'POST', {
          entityType,
          entityId,
          revisionId,
          publishAt,
        });
    if (ok) setOpen(false);
  }

  const showCreate = !pending && canSchedule && revisionId !== null;
  return (
    <div className="adm-content-workflow__schedule">
      {failed ? (
        <p className="adm-form-error">
          {SCHEDULE_TEXT.failedPrefix} {scheduleFailureReason(failed.lastError)}
        </p>
      ) : null}
      {pending ? (
        <>
          <p className="adm-muted">
            {SCHEDULE_TEXT.pendingAt} {adminDateTime(pending.publishAt)}
          </p>
          <button
            ref={openerRef}
            className="adm-btn adm-btn--outline"
            type="button"
            disabled={disabled}
            onClick={openDialog}
          >
            {SCHEDULE_TEXT.reschedule}
          </button>
          <ScheduleCancelButton scheduleId={pending.id} />
        </>
      ) : showCreate ? (
        <button
          ref={openerRef}
          className="adm-btn adm-btn--outline"
          type="button"
          disabled={disabled}
          onClick={openDialog}
        >
          {SCHEDULE_TEXT.schedule}
        </button>
      ) : null}
      {pending || showCreate ? (
        <ScheduleTimeDialog
          key={openCount}
          open={open}
          title={
            pending
              ? SCHEDULE_TEXT.dialogRescheduleTitle
              : SCHEDULE_TEXT.dialogCreateTitle
          }
          initial={pending ? utcIsoToVnLocal(pending.publishAt) : ''}
          busy={action.busy}
          error={action.error}
          openerRef={openerRef}
          onSubmit={(publishAt) => void save(publishAt)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
