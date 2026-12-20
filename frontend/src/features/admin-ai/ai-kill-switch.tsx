'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  ADMIN_ACTION,
  adminDateTime,
} from '@/features/admin-shell/admin-labels';
import { adminUserErrorMessage } from '@/features/admin-users/admin-users-values';

import {
  AI_REASON_MAX_LENGTH,
  aiPausedUntil,
  bffData,
  type AiRuntime,
} from './admin-ai-values';

const RUNTIME_URL = '/api/admin/ai/runtime';

type CallResult =
  { ok: true; runtime: AiRuntime } | { ok: false; status: number };

/** GET without a body, PUT with one; status 0 is a network or shape failure. */
async function call(body?: {
  enabled: boolean;
  reason?: string;
}): Promise<CallResult> {
  try {
    const response = await fetch(RUNTIME_URL, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(body === undefined
        ? {}
        : {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const runtime = bffData<AiRuntime>(await response.json());
    return runtime && typeof runtime.enabled === 'boolean'
      ? { ok: true, runtime }
      : { ok: false, status: 0 };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Kill switch of the AI assistant (M7.4d1, mockup ai-ops.html "Kill switch").
 * The switch is always drawn from the last state the server returned: it never
 * moves before the server answers, and a failed change re-reads the state.
 * `initial` null = the read failed: no switch is drawn in a guessed state.
 */
export function AiKillSwitch({ initial }: { initial: AiRuntime | null }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const switchRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [runtime, setRuntime] = useState(initial);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  function closeDialog(): void {
    if (dialogRef.current?.open) dialogRef.current.close();
  }

  async function change(enabled: boolean): Promise<void> {
    const trimmed = reason.trim();
    if (pending || (!enabled && !trimmed)) return;
    setPending(true);
    setNotice(null);
    const result = await call({
      enabled,
      ...(enabled ? {} : { reason: trimmed }),
    });
    closeDialog();
    if (result.ok) {
      setRuntime(result.runtime);
      setReason('');
      setNotice({
        tone: 'ok',
        text: enabled ? 'Đã bật trợ lý AI.' : 'Đã tắt trợ lý AI.',
      });
    } else if (result.status === 401) {
      router.push('/login');
    } else {
      // The shared 404 / 409 messages are about a user: default text instead.
      setNotice({
        tone: 'error',
        text: adminUserErrorMessage(
          [400, 403].includes(result.status) ? result.status : 0,
        ),
      });
      // The change may or may not have reached the server: show what it says.
      const reread = await call();
      setRuntime(reread.ok ? reread.runtime : null);
    }
    setPending(false);
  }

  async function retry(): Promise<void> {
    setPending(true);
    setNotice(null);
    const result = await call();
    if (!result.ok && result.status === 401) router.push('/login');
    setRuntime(result.ok ? result.runtime : null);
    setPending(false);
  }

  const pausedUntil = runtime ? aiPausedUntil(runtime) : null;

  return (
    <section className="adm-card aio-card" aria-labelledby="aio-kill-title">
      <div className="aio-head">
        <div>
          <h2 id="aio-kill-title">Kill switch</h2>
          <p>Tắt khẩn cấp trợ lý AI cho toàn bộ người học.</p>
        </div>
        {runtime ? (
          <AdminBadge
            tone={runtime.enabled ? 'ok' : 'danger'}
            label={runtime.enabled ? 'Đang bật' : 'Đang tắt'}
          />
        ) : null}
      </div>

      <p
        className={`uo-live aio-live${notice ? ` uo-live--${notice.tone}` : ''}`}
        role="status"
        aria-live="polite"
      >
        {notice ? notice.text : null}
      </p>

      {runtime ? (
        <>
          {pausedUntil ? (
            <p className="aio-warn">
              <AdminIcon
                name="alert-triangle"
                className="adm-icon adm-icon--sm"
              />
              {`Trợ lý AI đang tạm nghỉ vì hết hạn mức của nhà cung cấp tới ${adminDateTime(pausedUntil)}. Bật lại không kết thúc được việc tạm nghỉ này.`}
            </p>
          ) : null}
          <div className="aio-switchrow">
            <div>
              <h3 id="aio-toggle-label">Bật trợ lý AI</h3>
              <p id="aio-toggle-desc">
                Khi tắt, người học không còn thấy Trợ lý AI; không mất dữ liệu
                hội thoại cũ.
              </p>
            </div>
            <span className="aio-switch">
              <input
                type="checkbox"
                role="switch"
                ref={switchRef}
                checked={runtime.enabled}
                aria-labelledby="aio-toggle-label"
                aria-describedby="aio-toggle-desc"
                onChange={() => {
                  if (!runtime.enabled) void change(true);
                  else if (!pending) {
                    dialogRef.current?.showModal();
                    reasonRef.current?.focus();
                  }
                }}
              />
              <span aria-hidden="true" />
            </span>
          </div>
          {!runtime.enabled && runtime.reason ? (
            <p className="aio-fact adm-break-anywhere">{`Lý do: ${runtime.reason}`}</p>
          ) : null}
          {runtime.updatedAt ? (
            <p className="aio-fact">{`Cập nhật lúc ${adminDateTime(runtime.updatedAt)}`}</p>
          ) : null}
          <p className="aio-hint">
            Tắt là thao tác nhạy cảm: cần xác nhận và ghi audit log (người thực
            hiện, thời gian, lý do).
          </p>

          <dialog
            className="adm-dialog"
            ref={dialogRef}
            aria-labelledby="aio-dialog-title"
            onCancel={(event) => {
              // Esc closes; focus goes back to the switch in the close event.
              event.preventDefault();
              closeDialog();
            }}
            onClose={() => switchRef.current?.focus()}
          >
            <div className="adm-dialog__body">
              <h2 className="adm-dialog__title" id="aio-dialog-title">
                Tắt trợ lý AI?
              </h2>
              <p className="adm-dialog__text">
                Toàn bộ người học sẽ không còn thấy Trợ lý AI và không gửi được
                câu hỏi mới. Lịch sử hội thoại cũ vẫn được giữ.
              </p>
              <p className="aio-warn">
                <AdminIcon
                  name="alert-triangle"
                  className="adm-icon adm-icon--sm"
                />
                Thao tác này ảnh hưởng mọi người dùng đang hoạt động và được ghi
                audit log. Chỉ dùng khi pipeline hoặc chi phí có sự cố.
              </p>
              <div className="uo-field">
                <label className="uo-label" htmlFor="aio-reason">
                  Lý do tắt <span aria-hidden="true">*</span>
                </label>
                <textarea
                  className="adm-input uo-textarea"
                  id="aio-reason"
                  ref={reasonRef}
                  rows={3}
                  maxLength={AI_REASON_MAX_LENGTH}
                  value={reason}
                  aria-describedby="aio-reason-hint"
                  onChange={(event) => setReason(event.target.value)}
                />
                <p className="aio-reason-meta">
                  <span id="aio-reason-hint">
                    Ghi rõ lý do để audit log đủ ngữ cảnh.
                  </span>
                  <span aria-live="polite">
                    {reason.length}/{AI_REASON_MAX_LENGTH}
                  </span>
                </p>
              </div>
              <div className="adm-dialog__actions">
                <button
                  className="adm-btn adm-btn--outline"
                  type="button"
                  onClick={closeDialog}
                  disabled={pending}
                >
                  {ADMIN_ACTION.cancel}
                </button>
                <button
                  className="adm-btn adm-btn--danger"
                  type="button"
                  disabled={pending || !reason.trim()}
                  onClick={() => void change(false)}
                >
                  {pending ? 'Đang xử lý…' : 'Tắt trợ lý AI'}
                </button>
              </div>
            </div>
          </dialog>
        </>
      ) : (
        <div className="adm-empty">
          <p>Không tải được trạng thái trợ lý AI. Thử lại sau.</p>
          <button
            className="adm-btn adm-btn--outline"
            type="button"
            disabled={pending}
            onClick={() => void retry()}
          >
            {ADMIN_ACTION.retry}
          </button>
        </div>
      )}
    </section>
  );
}
