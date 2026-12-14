'use client';

import Link from 'next/link';
import { FormEvent, useId, useRef, useState } from 'react';

import { useMeaningBatchPost } from './meaning-batch-actions';
import {
  MEANINGS_TEXT,
  prepareMeaningBatchUpload,
  type MeaningBatchIssue,
} from './meanings-values';

type Outcome =
  | { kind: 'error'; message: string }
  | { kind: 'ready'; id: number; batchId: string }
  | {
      kind: 'failed';
      id: number;
      batchId: string;
      issues: MeaningBatchIssue[];
    };

/**
 * Khu tải lô nghĩa lên (M1.2a, Q460 thay "Tạo lô mới" của mẫu): một tệp JSON
 * định dạng CLI, mỗi lần gửi một Idempotency-Key mới (`crypto.randomUUID()`).
 */
export function MeaningBatchUpload() {
  const { post, pending, refresh } = useMeaningBatchPost();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();
  const helpId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setOutcome({ kind: 'error', message: MEANINGS_TEXT.chooseFile });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setOutcome({ kind: 'error', message: MEANINGS_TEXT.fileReadError });
      return;
    }
    const prepared = prepareMeaningBatchUpload(file.name, text);
    if (!prepared.ok) {
      setOutcome({ kind: 'error', message: prepared.message });
      return;
    }
    const result = await post('/api/admin/meanings', prepared.body, {
      'idempotency-key': crypto.randomUUID(),
    });
    if (!result.ok) {
      setOutcome({ kind: 'error', message: result.message });
      return;
    }
    const data = result.data as {
      id: number;
      batchId: string;
      status: string;
      issues: MeaningBatchIssue[];
    };
    setOutcome(
      data.status === 'failed'
        ? {
            kind: 'failed',
            id: data.id,
            batchId: data.batchId,
            issues: data.issues,
          }
        : { kind: 'ready', id: data.id, batchId: data.batchId },
    );
    refresh();
  }

  return (
    <section className="adm-card adm-panel" aria-labelledby="mb-upload-title">
      <div className="adm-panel__head">
        <h2 className="adm-panel__title" id="mb-upload-title">
          {MEANINGS_TEXT.uploadTitle}
        </h2>
      </div>
      <form className="adm-mb-upload" onSubmit={submit} noValidate>
        <p className="adm-mb-hint" id={helpId}>
          {MEANINGS_TEXT.uploadHelp}
        </p>
        <div className="adm-field">
          <label className="adm-field__label" htmlFor={fileId}>
            {MEANINGS_TEXT.fileLabel}
          </label>
          <input
            ref={fileRef}
            className="adm-input"
            id={fileId}
            type="file"
            accept=".json,application/json"
            aria-describedby={helpId}
            disabled={pending}
            onChange={() => setOutcome(null)}
          />
        </div>
        <div>
          <button
            className="adm-btn adm-btn--primary"
            type="submit"
            disabled={pending}
          >
            {pending ? MEANINGS_TEXT.uploading : MEANINGS_TEXT.upload}
          </button>
        </div>
        {outcome?.kind === 'error' ? (
          <p className="adm-form-error" role="alert">
            {outcome.message}
          </p>
        ) : null}
        {outcome?.kind === 'ready' ? (
          <p className="adm-mb-done" role="status">
            {MEANINGS_TEXT.uploaded(outcome.batchId)}{' '}
            <Link className="adm-link" href={`/admin/meanings/${outcome.id}`}>
              {MEANINGS_TEXT.viewDetail}
            </Link>
          </p>
        ) : null}
        {outcome?.kind === 'failed' ? (
          <>
            <p className="adm-form-error" role="alert">
              {MEANINGS_TEXT.uploadedWithIssues(
                outcome.batchId,
                outcome.issues.length,
              )}{' '}
              <Link className="adm-link" href={`/admin/meanings/${outcome.id}`}>
                {MEANINGS_TEXT.viewDetail}
              </Link>
            </p>
            <MeaningBatchIssues issues={outcome.issues} />
          </>
        ) : null}
      </form>
    </section>
  );
}

export function MeaningBatchIssues({
  issues,
}: {
  issues: MeaningBatchIssue[];
}) {
  return (
    // Focusable for keyboard scrolling; `group`, as the parent is already a region of this name.
    <div
      className="adm-table-wrap"
      tabIndex={0}
      role="group"
      aria-label={MEANINGS_TEXT.issuesCaption}
    >
      <table className="adm-table">
        <caption className="adm-mb-caption">
          {MEANINGS_TEXT.issuesCaption}
        </caption>
        <thead>
          <tr>
            <th scope="col">{MEANINGS_TEXT.issueColumnPath}</th>
            <th scope="col">{MEANINGS_TEXT.issueColumnCode}</th>
            <th scope="col">{MEANINGS_TEXT.issueColumnMessage}</th>
          </tr>
        </thead>
        <tbody>
          {issues.map((issue, index) => (
            <tr key={`${issue.path}-${issue.code}-${index}`}>
              <td className="adm-mono">{issue.path}</td>
              <td className="adm-mono">{issue.code}</td>
              <td>{issue.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
