'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { LEARNER_AUTH_ERROR_MESSAGES } from '@/features/learner-auth/learner-auth-messages';

import { useHashToken, useView } from './use-hash-token';

const PROFILE_REMINDER = '/learn/profile?anchor=nhac-hoc#nhac-hoc';

type View = 'done' | 'invalid';

/**
 * M5.8 (Q480): page of the one-click "Tắt nhắc nhở" email link. The token is
 * in the fragment (never sent to a server) and removed from the URL at once;
 * only the button posts it. Remounts for every email link read.
 */
export function ReminderOptOutFlow() {
  const link = useHashToken();
  if (!link) return null;
  return <ReminderOptOutView key={link.id} token={link.token} />;
}

function ReminderOptOutView({ token }: { token: string | null }) {
  const { view, go, heading } = useView<View>();
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const shown: View | 'confirm' = view ?? (token ? 'confirm' : 'invalid');

  async function optOut() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/reminders/opt-out', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
        // The page meta is no-referrer, which would send `Origin: null` and fail exactOrigin.
        referrerPolicy: 'same-origin',
      });
      if (response.status === 204) go('done');
      else if (response.status === 400) go('invalid');
      else if (response.status === 429)
        setError(LEARNER_AUTH_ERROR_MESSAGES.rateLimited);
      else setError(LEARNER_AUTH_ERROR_MESSAGES.generic);
    } catch {
      setError(LEARNER_AUTH_ERROR_MESSAGES.network);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  if (shown === 'confirm') {
    return (
      <section>
        <div className="auth-result__icon" aria-hidden="true">
          <Icon name="mail" />
        </div>
        <h1 className="auth__title" tabIndex={-1} ref={heading}>
          Tắt nhắc nhở học
        </h1>
        <p className="auth__subtitle">
          Bấm nút bên dưới để ngừng nhận nhắc nhở học. Nhắc nhở trên ứng dụng
          dùng chung cài đặt này nên cũng sẽ tắt khi bạn mở ứng dụng lần tới.
        </p>
        <div className="auth__actions">
          <div className="alert alert--error" role="alert" hidden={!error}>
            {error}
          </div>
          <button
            className="btn btn--primary btn--block lp2-btn"
            type="button"
            aria-busy={pending || undefined}
            onClick={optOut}
          >
            Tắt nhắc nhở
          </button>
        </div>
      </section>
    );
  }

  if (shown === 'done') {
    return (
      <section>
        <div className="auth-result__icon" aria-hidden="true">
          <Icon name="check" />
        </div>
        <h1 className="auth__title" tabIndex={-1} ref={heading}>
          Đã tắt nhắc nhở học
        </h1>
        <p className="auth__subtitle">
          Bạn sẽ không nhận email nhắc học nữa. Nhắc nhở trên ứng dụng dùng
          chung cài đặt này nên sẽ tắt khi bạn mở ứng dụng lần tới.
        </p>
        <div className="auth__actions">
          <Link
            className="btn btn--primary btn--block lp2-btn"
            href={PROFILE_REMINDER}
          >
            Mở Hồ sơ để bật lại
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div
        className="auth-result__icon auth-result__icon--warn"
        aria-hidden="true"
      >
        <svg className="icon">
          <use href="#i-alert-triangle" />
        </svg>
      </div>
      <h1 className="auth__title" tabIndex={-1} ref={heading}>
        Liên kết không còn hiệu lực
      </h1>
      <p className="auth__subtitle">
        Liên kết tắt nhắc nhở không hợp lệ hoặc đã hết hạn. Bạn vẫn có thể tắt
        nhắc nhở trong Hồ sơ.
      </p>
      <div className="auth__actions">
        <Link
          className="btn btn--primary btn--block lp2-btn"
          href={PROFILE_REMINDER}
        >
          Mở Hồ sơ
        </Link>
      </div>
    </section>
  );
}
