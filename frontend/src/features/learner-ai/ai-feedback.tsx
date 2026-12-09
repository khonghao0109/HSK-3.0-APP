'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { useLearnerToast } from '@/features/learner-shell/learner-toast';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { AI_FEEDBACK, type Rating } from './ai-values';

const BUTTONS = [
  ['helpful', 'thumbs-up'],
  ['unclear', 'thumbs-down'],
  ['report', 'flag'],
] as const;
type Feedback = { rating: Rating; reason?: string; note?: string };

/** Mobile `AnswerExtras` rating card (Q392, Q406): under the newest finished answer only. */
export function AiFeedback({
  messageId,
  saved,
}: {
  messageId: number;
  saved: Rating | null;
}) {
  const router = useRouter();
  const toast = useLearnerToast();
  const id = useId();
  const [rating, setRating] = useState(saved);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<string>(AI_FEEDBACK.reasons[0]);
  const [note, setNote] = useState('');
  // One write per answer at a time (mobile `rate`).
  const writing = useRef<Rating | null>(null);

  const send = async (body: Feedback) => {
    if (writing.current) {
      // Another rating than the one on its way was not taken; the same one is a double tap.
      if (writing.current !== body.rating) toast(AI_FEEDBACK.failed, 'alert');
      return false;
    }
    writing.current = body.rating;
    const before = rating;
    setRating(body.rating);
    let ok = false;
    // On its way to sign-in or consent: no failure toast (as profile-ai).
    let leaving = false;
    try {
      const response = await fetch(
        `/api/learner/ai/messages/${messageId}/feedback`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          cache: 'no-store',
        },
      );
      leaving = true;
      if (isConsentRequiredResponse(response)) goToConsent();
      else if (response.status === 401) router.replace('/sign-in');
      else leaving = false;
      ok = response.ok;
    } catch {
      ok = false;
    }
    writing.current = null;
    setRating(ok ? body.rating : before);
    if (leaving) return false;
    if (!ok) toast(AI_FEEDBACK.failed, 'alert');
    else
      toast(
        body.rating === 'report' ? AI_FEEDBACK.reported : AI_FEEDBACK.thanks,
      );
    return ok;
  };

  const report = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    setReporting(false);
    const text = note.trim();
    // The note is kept until the report is in: a failed one is sent again as typed.
    void send({
      rating: 'report',
      reason,
      ...(text ? { note: text } : {}),
    }).then((ok) => ok && setNote(''));
  };

  return (
    <>
      <div className="ast-rate" role="group" aria-label={AI_FEEDBACK.group}>
        {BUTTONS.map(([value, icon]) => (
          <button
            key={value}
            className="ast-rate__btn"
            type="button"
            aria-pressed={rating === value}
            onClick={() =>
              value === 'report'
                ? setReporting(true)
                : void send({ rating: value })
            }
          >
            <Icon name={icon} size={16} />
            {AI_FEEDBACK.ratings[value]}
          </button>
        ))}
      </div>
      <PrivacyDialog
        open={reporting}
        onClose={() => setReporting(false)}
        labelledBy={`${id}-title`}
        describedBy={`${id}-reason`}
      >
        <form className="privacy-dialog__body" onSubmit={report}>
          <h2 id={`${id}-title`}>{AI_FEEDBACK.reportTitle}</h2>
          <fieldset className="ast-reasons">
            <legend id={`${id}-reason`} className="field__label">
              {AI_FEEDBACK.reason}
            </legend>
            {AI_FEEDBACK.reasons.map((text) => (
              <label key={text} className="ast-reasons__item">
                <input
                  type="radio"
                  name={`${id}-reason`}
                  checked={reason === text}
                  onChange={() => setReason(text)}
                />
                {text}
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label className="field__label" htmlFor={`${id}-note`}>
              {AI_FEEDBACK.note}
            </label>
            <textarea
              id={`${id}-note`}
              className="input"
              rows={3}
              maxLength={500}
              placeholder={AI_FEEDBACK.noteExample}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="modal__actions">
            <button
              className="btn btn--outline"
              type="button"
              onClick={() => setReporting(false)}
            >
              {AI_FEEDBACK.cancel}
            </button>
            <button className="btn btn--primary" type="submit">
              {AI_FEEDBACK.send}
            </button>
          </div>
        </form>
      </PrivacyDialog>
    </>
  );
}
