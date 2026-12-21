'use client';

import { LOAD_ERRORS, loadErrorKind } from '@/components/ui/state';
import { PublicCursor } from '@/features/learner-shell/public-cursor';

/** Q436 sentences; retry() fetches the page again, reset() would not. */
export default function LearnerError({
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
    <main className="app auth">
      <h1 className="auth__title">Đã có lỗi xảy ra</h1>
      <div className="auth__subtitle" role="alert">
        <p>{text}</p>
        {server ? <p>Mã lỗi: {error.digest}</p> : null}
      </div>

      <button
        type="button"
        onClick={retry}
        className="btn btn--primary btn--block auth__submit"
      >
        Thử lại
      </button>
      <PublicCursor />
    </main>
  );
}
