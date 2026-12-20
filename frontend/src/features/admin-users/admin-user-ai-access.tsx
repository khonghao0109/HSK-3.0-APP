'use client';

import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';

import {
  ADMIN_ACTION,
  adminDateTime,
} from '@/features/admin-shell/admin-labels';

import type { MutationResult } from './admin-users-table';
import {
  AI_ACCESS_KIND_LABEL,
  aiAccessErrorMessage,
  type AdminAiAccess,
  type AdminUserRow,
  type AiAccessKind,
} from './admin-users-values';

const CONFIRM_LABEL =
  'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.';

function isKind(value: unknown): value is AiAccessKind {
  return (
    typeof value === 'string' && Object.hasOwn(AI_ACCESS_KIND_LABEL, value)
  );
}

/** Đọc `data` của BFF (đã qua Zod ở server); shape lạ trả null để fail-closed. */
function readAccess(body: unknown): AdminAiAccess | null {
  if (typeof body !== 'object' || body === null) return null;
  const data = (body as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null) return null;
  const { granted, kind, grantedAt, revokedAt } = data as Record<
    string,
    unknown
  >;
  if (typeof granted !== 'boolean') return null;
  return {
    granted,
    kind: isKind(kind) ? kind : null,
    grantedAt: typeof grantedAt === 'string' ? grantedAt : null,
    revokedAt: typeof revokedAt === 'string' ? revokedAt : null,
  };
}

function accessText(access: AdminAiAccess): string {
  if (access.granted) {
    const kind = access.kind ? AI_ACCESS_KIND_LABEL[access.kind] : '—';
    return `Đang có quyền: ${kind} · cấp lúc ${adminDateTime(access.grantedAt)}`;
  }
  return access.revokedAt
    ? `Đã thu hồi lúc ${adminDateTime(access.revokedAt)}.`
    : 'Chưa được cấp quyền.';
}

/**
 * M7.4d1: thân hộp "Quyền trợ lý AI" (chat-spec §1.1). Mỗi lần chỉ một tài
 * khoản; cấp quyền bắt buộc tích ô xác nhận, thu hồi có bước xác nhận.
 */
export function AdminUserAiAccess({
  user,
  request,
  busyRef,
  onClose,
  onDone,
  onError,
}: {
  user: AdminUserRow;
  request: (
    path: string,
    method: 'GET' | 'PUT',
    body?: unknown,
  ) => Promise<MutationResult>;
  /** true khi đang gửi PUT: bảng dùng để bỏ qua Esc. */
  busyRef: RefObject<boolean>;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const kindRef = useRef<HTMLSelectElement>(null);
  const revokeRef = useRef<HTMLButtonElement>(null);
  const focusedRef = useRef(false);
  const [reads, setReads] = useState(0);
  const [access, setAccess] = useState<AdminAiAccess | 'loading' | 'error'>(
    'loading',
  );
  const [kind, setKind] = useState<AiAccessKind>('internal_test');
  const [confirmed, setConfirmed] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/admin/users/${user.id}/ai-access`;
  const name = user.name ?? user.email;

  useEffect(() => {
    let active = true;
    void request(path, 'GET').then((result) => {
      if (!active) return;
      if (!result.ok && result.status === 401) router.push('/login');
      const next = result.ok ? readAccess(result.body) : null;
      // Trạng thái mới từ server: bước xác nhận thu hồi cũ không còn đúng nữa.
      if (next) setRevoking(false);
      // Đọc lại thất bại thì giữ trạng thái đang hiện.
      setAccess(
        (shown) => next ?? (typeof shown === 'object' ? shown : 'error'),
      );
    });
    return () => {
      active = false;
    };
  }, [path, request, router, reads]);

  // Tải xong lần đầu: focus điều khiển đầu tiên của nội dung (TL-72), trừ khi
  // admin đã tự chuyển focus sang chỗ khác trong hộp. Đọc lại thì không kéo focus,
  // trừ khi nút đang giữ focus vừa biến mất (focus rơi khỏi hộp).
  useEffect(() => {
    if (typeof access !== 'object') return;
    const cancel = cancelRef.current;
    const focused = document.activeElement;
    const inDialog = cancel?.closest('dialog')?.contains(focused);
    const reread = focusedRef.current;
    focusedRef.current = true;
    if (reread ? inDialog : focused !== cancel && inDialog) return;
    (access.granted ? revokeRef : kindRef).current?.focus();
  }, [access]);

  async function save(body: unknown, doneText: string): Promise<void> {
    if (pending) return;
    setPending(true);
    busyRef.current = true;
    setError(null);
    const result = await request(path, 'PUT', body);
    busyRef.current = false;
    if (result.ok) {
      onDone(doneText);
      return;
    }
    setPending(false);
    if (result.status === 401) {
      router.push('/login');
      return;
    }
    const text = aiAccessErrorMessage(result.status, result.code);
    setError(text);
    onError(text);
    // Có thể server đã ghi mà câu trả lời bị mất: đọc lại trạng thái thật.
    if (result.status === 0 || result.status >= 500) setReads((n) => n + 1);
  }

  function grant(event: FormEvent): void {
    event.preventDefault();
    // Chưa tích ô xác nhận thì không gửi gì, kể cả khi form bị submit bằng Enter.
    if (!confirmed) return;
    void save(
      { granted: true, kind, confirmAdultTestAccount: true },
      `Đã cấp quyền trợ lý AI cho ${name} (${AI_ACCESS_KIND_LABEL[kind]}).`,
    );
  }

  const ready = typeof access === 'object';
  const cancel = (
    <button
      className="adm-btn adm-btn--outline"
      type="button"
      ref={cancelRef}
      disabled={pending}
      onClick={revoking ? () => setRevoking(false) : onClose}
    >
      {ADMIN_ACTION.cancel}
    </button>
  );

  return (
    <form className="uo-field" onSubmit={grant}>
      {access === 'error' ? (
        <p className="adm-dialog__error" role="alert">
          Không tải được quyền trợ lý AI. Thử lại sau.
        </p>
      ) : (
        <p className="adm-dialog__text" aria-live="polite">
          {ready ? accessText(access) : 'Đang tải quyền trợ lý AI…'}
        </p>
      )}

      {ready && !access.granted ? (
        <>
          <label className="uo-label" htmlFor="uo-ai-kind">
            Loại tài khoản
          </label>
          <select
            className="adm-input"
            id="uo-ai-kind"
            ref={kindRef}
            value={kind}
            onChange={(event) => {
              if (isKind(event.target.value)) setKind(event.target.value);
            }}
          >
            {Object.entries(AI_ACCESS_KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className="uo-check" htmlFor="uo-ai-confirm">
            <input
              className="uo-checkbox"
              id="uo-ai-confirm"
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>{CONFIRM_LABEL}</span>
          </label>
        </>
      ) : null}

      {revoking ? (
        <>
          <p className="uo-label">Thu hồi quyền trợ lý AI?</p>
          <p className="adm-dialog__text">
            Người dùng sẽ không dùng được trợ lý AI ngay sau khi thu hồi. Lịch
            sử hội thoại vẫn được giữ.
          </p>
        </>
      ) : null}

      {error ? (
        <p className="adm-dialog__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="adm-dialog__actions">
        {cancel}
        {ready && !access.granted ? (
          <button
            className="adm-btn adm-btn--primary"
            type="submit"
            disabled={pending || !confirmed}
          >
            {pending ? 'Đang xử lý…' : 'Cấp quyền'}
          </button>
        ) : null}
        {ready && access.granted && !revoking ? (
          <button
            className="adm-btn adm-btn--danger-outline"
            type="button"
            ref={revokeRef}
            onClick={() => {
              setRevoking(true);
              // Nút vừa bấm biến mất: đưa focus về "Huỷ" để không rơi khỏi hộp.
              cancelRef.current?.focus();
            }}
          >
            Thu hồi quyền
          </button>
        ) : null}
        {revoking ? (
          <button
            className="adm-btn adm-btn--danger"
            type="button"
            disabled={pending}
            onClick={() =>
              void save(
                { granted: false },
                `Đã thu hồi quyền trợ lý AI của ${name}.`,
              )
            }
          >
            {pending ? 'Đang xử lý…' : 'Xác nhận thu hồi'}
          </button>
        ) : null}
      </div>
    </form>
  );
}
