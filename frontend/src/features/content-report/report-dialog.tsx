'use client';

import { type FormEvent, useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { useLearnerToast } from '@/features/learner-shell/learner-toast';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';

import {
  CATEGORIES_BY_TARGET,
  REPORT_CATEGORY_LABEL,
  REPORT_COPY,
  REPORT_TEXT_MAX,
  type ReportCategory,
  type ReportTarget,
} from './report-values';
import { type SendFailure, useReportSend } from './use-report-send';

import './content-report.css';

function failureText({ status, code }: SendFailure): string {
  if (code === 'CONTENT_REPORT_DAILY_LIMIT') return REPORT_COPY.limit;
  if (status === 404) return REPORT_COPY.gone;
  return REPORT_COPY.failed;
}

/**
 * "Báo lỗi nội dung" (Q519; mobile/support.html #bug). The reported content is
 * the page it opens from, so it is shown and not chosen. A failed send keeps
 * the dialog and the text; closing it forgets them.
 */
export function ReportDialog({
  open,
  onClose,
  target,
  label,
}: {
  open: boolean;
  onClose: () => void;
  target: ReportTarget;
  /** Name of the content, as the learner sees it on the page. */
  label: string;
}) {
  const id = useId();
  return (
    <PrivacyDialog
      open={open}
      onClose={onClose}
      labelledBy={`${id}-title`}
      describedBy={`${id}-target`}
    >
      <ReportForm id={id} onClose={onClose} target={target} label={label} />
    </PrivacyDialog>
  );
}

function ReportForm({
  id,
  onClose,
  target,
  label,
}: {
  id: string;
  onClose: () => void;
  target: ReportTarget;
  label: string;
}) {
  const showToast = useLearnerToast();
  const { busy, send, stillOpen } = useReportSend();
  const categories = CATEGORIES_BY_TARGET[target.targetType];
  const [category, setCategory] = useState<ReportCategory>(
    categories[0] ?? 'other',
  );
  const [description, setDescription] = useState('');
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const required = category === 'other';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = description.trim();
    if (required && text === '') {
      setMissing(true);
      textRef.current?.focus();
      return;
    }
    setFailure(null);
    const result = await send<{ alreadyReported: boolean }>(
      '/api/learner/content-reports',
      { ...target, category, ...(text === '' ? {} : { description: text }) },
    );
    if (result === null) return;
    if ('failure' in result) {
      setFailure(failureText(result.failure));
      return;
    }
    if (stillOpen()) onClose();
    showToast(
      result.data.alreadyReported ? REPORT_COPY.already : REPORT_COPY.sent,
    );
  }

  return (
    <form
      className="privacy-dialog__body"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <h2 id={`${id}-title`}>{REPORT_COPY.title}</h2>
      <p className="report-target" id={`${id}-target`}>
        <span className="field__label">{REPORT_COPY.target}</span>{' '}
        <span className="report-target__name">{label}</span>
      </p>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-category`}>
          {REPORT_COPY.category}
        </label>
        <select
          className="input"
          id={`${id}-category`}
          value={category}
          onChange={(event) => {
            setCategory(event.target.value as ReportCategory);
            setMissing(false);
          }}
        >
          {categories.map((value) => (
            <option key={value} value={value}>
              {REPORT_CATEGORY_LABEL[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-text`}>
          {required ? REPORT_COPY.descriptionRequired : REPORT_COPY.description}
        </label>
        <textarea
          className="input report-text"
          id={`${id}-text`}
          ref={textRef}
          rows={3}
          maxLength={REPORT_TEXT_MAX}
          required={required}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? `${id}-missing` : undefined}
          placeholder={REPORT_COPY.placeholder}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            setMissing(false);
          }}
        />
        {missing ? (
          <p className="field__error" id={`${id}-missing`}>
            {REPORT_COPY.descriptionMissing}
          </p>
        ) : null}
      </div>
      {failure ? (
        <p className="field__error" role="alert">
          {failure}
        </p>
      ) : null}
      <div className="modal__actions">
        <button className="btn btn--outline" type="button" onClick={onClose}>
          {REPORT_COPY.cancel}
        </button>
        <button
          className="btn btn--primary"
          type="submit"
          aria-busy={busy || undefined}
        >
          {REPORT_COPY.submit}
        </button>
      </div>
    </form>
  );
}

/** The button with its dialog, for pages without a menu to put it in. */
export function ReportContentButton({
  target,
  label,
  ariaLabel,
}: {
  target: ReportTarget;
  label: string;
  /** Tells the buttons of one page apart (exam review). */
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        className="report-btn"
        type="button"
        ref={buttonRef}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="flag" size={16} />
        {REPORT_COPY.button}
      </button>
      <ReportDialog
        open={open}
        onClose={() => {
          setOpen(false);
          buttonRef.current?.focus();
        }}
        target={target}
        label={label}
      />
    </>
  );
}
