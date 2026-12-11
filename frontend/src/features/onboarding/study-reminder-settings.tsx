'use client';

import { useId, useState } from 'react';

import { useRouter } from 'next/navigation';

import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { TIME_OPTIONS } from './onboarding-values';

/**
 * GĐ5-CLOSE F3 (Q468): the "Nhắc học" row of web/notifications.html "Tuỳ chọn
 * thông báo" on Hồ sơ, where the reminder email's "Tắt nhắc nhở" link lands.
 * Only the reminder of the current goal changes; the plan stays. The other
 * notification rows belong to M5.x. Saved on change, like the consent switches.
 */

type Reminder = { reminderEnabled: boolean; reminderTime: string | null };

const DEFAULT_TIME = '19:00';

const COPY = {
  failed: 'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
  limited: 'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.',
  network: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
} as const;

export function StudyReminderSettings({ initial }: { initial: Reminder }) {
  const router = useRouter();
  const id = useId();
  const [saved, setSaved] = useState(initial);
  const [enabled, setEnabled] = useState(initial.reminderEnabled);
  const [time, setTime] = useState(initial.reminderTime ?? DEFAULT_TIME);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options: readonly string[] = TIME_OPTIONS.includes(
    time as (typeof TIME_OPTIONS)[number],
  )
    ? TIME_OPTIONS
    : [...TIME_OPTIONS, time].sort();

  async function save(next: Reminder) {
    if (saving) return;
    setSaving(true);
    setError(null);
    setEnabled(next.reminderEnabled);
    if (next.reminderTime) setTime(next.reminderTime);
    let failure: string | null = null;
    try {
      const response = await fetch('/api/learner/study-reminder', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          next.reminderEnabled
            ? { reminderEnabled: true, reminderTime: next.reminderTime }
            : { reminderEnabled: false },
        ),
      });
      if (response.status === 401) {
        // The BFF cleared the session.
        router.replace('/sign-in?next=/learn/profile&anchor=nhac-hoc');
        return;
      }
      if (isConsentRequiredResponse(response)) {
        // R8: the terms changed; /consent brings the learner back here.
        goToConsent();
        return;
      }
      if (response.ok) setSaved(next);
      else failure = response.status === 429 ? COPY.limited : COPY.failed;
    } catch {
      failure = COPY.network;
    }
    if (failure) {
      // Back to what the backend still has.
      setEnabled(saved.reminderEnabled);
      setTime(saved.reminderTime ?? time);
      setError(failure);
    }
    setSaving(false);
  }

  const nameId = `${id}-name`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <>
      <ul className="privacy-switches">
        <li>
          <span className="grow">
            <b id={nameId}>Nhắc học</b>
            <small id={hintId}>Nhắc bạn học đúng giờ đã chọn</small>
            {error && (
              <span className="field__error" id={errorId} role="alert">
                {error}
              </span>
            )}
          </span>
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={enabled}
              aria-checked={enabled}
              aria-labelledby={nameId}
              aria-describedby={hintId}
              aria-errormessage={error ? errorId : undefined}
              aria-invalid={error ? true : undefined}
              aria-busy={saving || undefined}
              onChange={(event) =>
                void save(
                  event.currentTarget.checked
                    ? { reminderEnabled: true, reminderTime: time }
                    : { reminderEnabled: false, reminderTime: null },
                )
              }
            />
            <span></span>
          </label>
        </li>
      </ul>
      <label className="time-select">
        <span className="sr-only">Giờ nhắc học</span>
        <svg className="icon" aria-hidden="true">
          <use href="#i-clock" />
        </svg>
        <select
          className="input"
          value={time}
          disabled={!enabled}
          aria-busy={saving || undefined}
          onChange={(event) =>
            void save({
              reminderEnabled: true,
              reminderTime: event.currentTarget.value,
            })
          }
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
