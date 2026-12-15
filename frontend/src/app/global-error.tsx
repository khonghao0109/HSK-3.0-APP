'use client';

import { LOAD_ERRORS, loadErrorKind } from '@/components/ui/state';

// It replaces the root layout, so it loads its own styles.
import './styles.css';

/** Q436, Q438: the last boundary. Readable as plain HTML if the CSS fails too. */
export default function GlobalError({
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
    <html lang="vi">
      <body>
        <title>Đã có lỗi xảy ra · Hán Lộ</title>
        <main className="state-page">
          <div className="state-card">
            <p className="state-card__brand">Hán Lộ</p>
            <h1>Đã có lỗi xảy ra</h1>
            <div role="alert">
              <p>{text}</p>
              {server ? <p>Mã lỗi: {error.digest}</p> : null}
            </div>
            <button className="state-card__cta" type="button" onClick={retry}>
              Thử lại
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
