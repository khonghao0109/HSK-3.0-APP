'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

/** Mobile ai-model.ts PROFILE_AI; switch errors = optional-consent-switches.tsx COPY. */
const COPY = {
  tutor: 'Giảng viên AI',
  tutorHint:
    'Cho phép trợ lý dùng số liệu học đã khử định danh của bạn để nhận xét tiến độ. Tắt bất cứ lúc nào.',
  failed: 'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
  limited: 'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.',
  network: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
  clearRow: 'Xoá lịch sử chat AI',
  clearHelper: 'Xoá vĩnh viễn mọi cuộc trò chuyện với trợ lý',
  clearTitle: 'Xoá lịch sử chat AI?',
  clearBody:
    'Mọi cuộc trò chuyện với trợ lý sẽ bị xoá vĩnh viễn. Không thể khôi phục.',
  cancel: 'Huỷ',
  clearConfirm: 'Xoá lịch sử',
  cleared: 'Đã xoá lịch sử chat AI.',
  clearFailed: 'Chưa xoá được lịch sử. Thử lại sau ít phút.',
} as const;

/** Mobile `ProfileAi`; no `tutorEnabled`: chat off with history, only the clear row (§1.2). */
export function ProfileAi({ tutorEnabled }: { tutorEnabled?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [on, setOn] = useState(tutorEnabled === true);
  const [cleared, setCleared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const saving = useRef(false);
  const clearing = useRef(false);

  /** Returns false once the page is left (session gone or consent needed). */
  function stays(response: Response): boolean {
    if (response.status === 401) router.replace('/sign-in');
    else if (isConsentRequiredResponse(response)) goToConsent();
    else return true;
    return false;
  }

  async function change(next: boolean) {
    if (saving.current) return;
    saving.current = true;
    setError(null);
    setOn(next);
    let failure: string | null = COPY.network;
    try {
      const response = await fetch('/api/learner/ai/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tutorEnabled: next }),
        cache: 'no-store',
      });
      if (!stays(response)) return;
      if (response.ok) {
        const body: { data?: { tutorEnabled?: unknown } } =
          await response.json();
        if (typeof body.data?.tutorEnabled === 'boolean')
          setOn(body.data.tutorEnabled);
        failure = null;
      } else {
        failure = response.status === 429 ? COPY.limited : COPY.failed;
        // The chat went away meanwhile: the server render hides this section.
        if (response.status === 404) router.refresh();
      }
    } catch {
      // network, or an unreadable answer
    } finally {
      saving.current = false;
    }
    if (failure) {
      setOn(!next);
      setError(failure);
    }
  }

  async function clear() {
    if (clearing.current) return;
    clearing.current = true;
    setAsking(false);
    try {
      const response = await fetch('/api/learner/ai/conversations', {
        method: 'DELETE',
        cache: 'no-store',
      });
      if (!stays(response)) return;
      setNotice(response.ok ? COPY.cleared : COPY.clearFailed);
      setCleared(response.ok);
    } catch {
      setNotice(COPY.clearFailed);
    } finally {
      clearing.current = false;
    }
  }

  return (
    <>
      {tutorEnabled !== undefined && (
        <ul className="privacy-switches">
          <li>
            <span className="grow">
              <b id={`${id}-name`}>{COPY.tutor}</b>
              <small id={`${id}-hint`}>{COPY.tutorHint}</small>
              {error && (
                <span className="field__error" id={`${id}-error`} role="alert">
                  {error}
                </span>
              )}
            </span>
            <label className="switch">
              <input
                type="checkbox"
                role="switch"
                checked={on}
                aria-checked={on}
                aria-labelledby={`${id}-name`}
                aria-describedby={
                  error ? `${id}-hint ${id}-error` : `${id}-hint`
                }
                onChange={(event) => void change(event.currentTarget.checked)}
              />
              <span></span>
            </label>
          </li>
        </ul>
      )}
      <div className="privacy-rights">
        {!(cleared && tutorEnabled === undefined) && (
          <button
            className="privacy-rights__link privacy-rights__link--danger"
            type="button"
            onClick={() => setAsking(true)}
          >
            <Icon name="trash" />
            <span className="grow">
              <b>{COPY.clearRow}</b>
              <small>{COPY.clearHelper}</small>
            </span>
            <svg className="icon privacy-rights__chev" aria-hidden="true">
              <use href="#i-chevron-right" />
            </svg>
          </button>
        )}
        <p className="consent__fine" role="status">
          {notice}
        </p>
      </div>
      <PrivacyDialog
        open={asking}
        onClose={() => setAsking(false)}
        labelledBy={`${id}-clear`}
        describedBy={`${id}-clear-desc`}
      >
        <div className="privacy-dialog__body">
          <h2 id={`${id}-clear`}>{COPY.clearTitle}</h2>
          <p className="muted" id={`${id}-clear-desc`}>
            {COPY.clearBody}
          </p>
          <div className="modal__actions">
            <button
              className="btn btn--outline"
              type="button"
              onClick={() => setAsking(false)}
            >
              {COPY.cancel}
            </button>
            <button
              className="btn btn--danger"
              type="button"
              onClick={() => void clear()}
            >
              {COPY.clearConfirm}
            </button>
          </div>
        </div>
      </PrivacyDialog>
    </>
  );
}
