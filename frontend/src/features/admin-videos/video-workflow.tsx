'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

import { reviewDecisionLabel } from '@/features/admin-shell/admin-labels';
import { SESSION_LOGIN_PATH } from '@/features/content/content-values';

import { callVideoApi, videoErrorMessage } from './video-editor-values';

export type WorkflowRevision = {
  id: number;
  revision: number;
  authorId: number | null;
  createdAt: string;
  reviews: Array<{ decision: string; createdAt: string }>;
};

const DECISIONS = [
  { value: 'approved', label: 'Duyệt' },
  { value: 'changes_requested', label: 'Yêu cầu sửa' },
  { value: 'rejected', label: 'Từ chối' },
] as const;

/**
 * "Quy trình xuất bản" of a video (A.8d): review the latest revision, publish
 * it once approved, archive with an inline confirmation. Same copy as the
 * CMS content workflow.
 */
export function VideoWorkflow({
  videoId,
  status,
  publishedAt,
  latestRevision,
  sessionAdminId,
}: {
  videoId: number;
  status: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  latestRevision: WorkflowRevision | null;
  sessionAdminId: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<
    'review' | 'publish' | 'archive' | null
  >(null);
  const [refreshing, startRefresh] = useTransition();
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = pending !== null || refreshing;
  const firstDecisionRef = useRef<HTMLInputElement>(null);
  const archiveTriggerRef = useRef<HTMLButtonElement>(null);
  const archiveCancelRef = useRef<HTMLButtonElement>(null);
  const confirmOpened = useRef(false);

  // Focus follows the inline archive confirmation, as in the CMS workflow.
  useEffect(() => {
    if (confirmArchive) {
      confirmOpened.current = true;
      archiveCancelRef.current?.focus();
    } else if (confirmOpened.current) {
      confirmOpened.current = false;
      archiveTriggerRef.current?.focus();
    }
  }, [confirmArchive]);

  if (status === 'archived')
    return <p className="adm-muted">Đã lưu trữ — không thể thay đổi.</p>;

  const latestReview = latestRevision?.reviews[0] ?? null;
  // The approved revision is live once a publish happened after its review.
  const alreadyPublished =
    status === 'published' &&
    latestReview?.decision === 'approved' &&
    publishedAt !== null &&
    publishedAt >= latestReview.createdAt;
  const blockReason = alreadyPublished
    ? 'Bản sửa mới nhất đã được xuất bản.'
    : !latestRevision
      ? 'Chưa có bản sửa nào để xuất bản.'
      : !latestReview
        ? 'Bản sửa mới nhất đang chờ duyệt.'
        : latestReview.decision !== 'approved'
          ? `Đánh giá mới nhất: ${reviewDecisionLabel(latestReview.decision)} — cần bản sửa được duyệt.`
          : null;

  async function run(
    operation: 'review' | 'publish' | 'archive',
    path: string,
    body?: unknown,
  ) {
    setPending(operation);
    setError(null);
    const result = await callVideoApi(
      `/api/admin/videos/${videoId}/${path}`,
      'POST',
      body,
    );
    if (!result.ok) {
      setPending(null);
      if (result.status === 401) router.replace(SESSION_LOGIN_PATH);
      else setError(videoErrorMessage(result.status, result.code));
      return;
    }
    startRefresh(() => {
      router.refresh();
      setPending(null);
      setDecision('');
      setNote('');
      setConfirmArchive(false);
    });
  }

  return (
    <div className="adm-content-workflow">
      {latestRevision ? (
        <fieldset className="adm-review-form" disabled={busy}>
          <legend>Đánh giá bản sửa {latestRevision.revision}</legend>
          <div className="adm-review-form__options" role="presentation">
            {DECISIONS.map((option) => (
              <label key={option.value} className="adm-review-form__option">
                <input
                  ref={
                    option.value === 'approved' ? firstDecisionRef : undefined
                  }
                  type="radio"
                  name="video-review-decision"
                  aria-describedby={error ? 'video-workflow-error' : undefined}
                  value={option.value}
                  checked={decision === option.value}
                  onChange={() => setDecision(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
          <label className="adm-field">
            <span className="adm-field__label">Ghi chú đánh giá</span>
            <textarea
              className="adm-input"
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {latestRevision.authorId === sessionAdminId ? (
            <p className="adm-review-form__self-warning" role="note">
              Bạn là người viết bản sửa này. Tự duyệt được phép và sẽ được ghi
              lại.
            </p>
          ) : null}
          <button
            className="adm-btn adm-btn--primary"
            type="button"
            onClick={() => {
              if (!decision) {
                setError('Vui lòng chọn quyết định đánh giá.');
                firstDecisionRef.current?.focus();
                return;
              }
              void run(
                'review',
                `revisions/${latestRevision.id}/reviews`,
                note.trim() ? { decision, note: note.trim() } : { decision },
              );
            }}
          >
            {pending === 'review' ? 'Đang gửi đánh giá…' : 'Gửi đánh giá'}
          </button>
        </fieldset>
      ) : null}
      <div className="adm-content-workflow__publish">
        <button
          className="adm-btn adm-btn--ghost adm-video-block"
          type="button"
          disabled={busy || blockReason !== null}
          onClick={() =>
            void run('publish', `revisions/${latestRevision?.id ?? 0}/publish`)
          }
        >
          {pending === 'publish' ? 'Đang xuất bản…' : 'Xuất bản'}
        </button>
        {blockReason ? <p className="adm-muted">{blockReason}</p> : null}
      </div>
      <div className="adm-content-workflow__archive">
        {confirmArchive ? (
          <div role="group" aria-label="Xác nhận lưu trữ video">
            <p className="adm-muted">
              Lưu trữ không hoàn tác được; video ẩn khỏi học viên nhưng giữ lại
              lịch sử.
            </p>
            <div className="adm-video-actions">
              <button
                className="adm-btn adm-btn--danger"
                type="button"
                disabled={busy}
                onClick={() => void run('archive', 'archive')}
              >
                {pending === 'archive' ? 'Đang lưu trữ…' : 'Xác nhận lưu trữ'}
              </button>
              <button
                className="adm-btn adm-btn--ghost"
                ref={archiveCancelRef}
                type="button"
                disabled={busy}
                onClick={() => setConfirmArchive(false)}
              >
                Huỷ
              </button>
            </div>
          </div>
        ) : (
          <button
            className="adm-btn adm-btn--ghost"
            ref={archiveTriggerRef}
            type="button"
            disabled={busy}
            onClick={() => setConfirmArchive(true)}
          >
            Lưu trữ
          </button>
        )}
      </div>
      <p className="adm-form-error" id="video-workflow-error" role="alert">
        {error ?? ''}
      </p>
    </div>
  );
}
