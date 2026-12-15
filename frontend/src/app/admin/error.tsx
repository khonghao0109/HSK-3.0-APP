'use client';

import { loadErrorKind, LOAD_ERRORS } from '@/components/ui/state';
import { AdminIcon } from '@/features/admin-shell/admin-icon';

/**
 * A-03: every admin section without its own boundary. It sits in the admin
 * layout, so the sidebar stays (mẫu admin/state-offline.html, Q436).
 */
export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const offline = loadErrorKind() === 'offline';
  const server = !offline && error.digest !== undefined;
  const { text } =
    LOAD_ERRORS[offline ? 'offline' : server ? 'server' : 'load'];
  return (
    <div className="adm-card adm-state-card" role="alert">
      <h1 className="sr-only">Đã có lỗi xảy ra</h1>
      <span
        className="adm-state-card__mark adm-state-card__mark--danger"
        aria-hidden="true"
      >
        <AdminIcon name="alert-triangle" />
      </span>
      <p>{text}</p>
      {server ? <p className="adm-mono">Mã lỗi: {error.digest}</p> : null}
      <div className="adm-state-card__actions">
        <button
          className="adm-btn adm-btn--primary"
          type="button"
          onClick={retry}
        >
          Thử lại
        </button>
      </div>
    </div>
  );
}
