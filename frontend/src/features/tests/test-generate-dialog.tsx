'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';

import { AdminIcon } from '@/features/admin-shell/admin-icon';

import { DialogShell, useNativeDialog } from './test-builder-dialogs';
import { generateTest, type BuilderFailure } from './test-builder-request';

// shortcut: danh sách blueprint cố định, thay bằng API liệt kê khi có thêm blueprint
const BLUEPRINTS = [
  { code: 'hsk1-standard', label: 'Đề thi thử HSK1' },
  { code: 'hsk1-reading', label: 'Đề thi thử HSK1 – Đọc' },
] as const;

function failureMessage(failure: BuilderFailure): string {
  const details = failure.details ?? {};
  if (failure.code === 'BLUEPRINT_POOL_INSUFFICIENT') {
    const { part, needed, available } = details;
    if (
      typeof part !== 'string' ||
      typeof needed !== 'number' ||
      typeof available !== 'number'
    ) {
      return 'Ngân hàng chưa đủ câu để sinh đề này.';
    }
    return `Ngân hàng chưa đủ câu cho phần ${part}: cần ${needed}, hiện có ${available}.`;
  }
  if (failure.code === 'BLUEPRINT_NOT_FOUND')
    return 'Không tìm thấy cấu trúc đề này.';
  if (failure.code === 'BLUEPRINT_ARCHIVED')
    return 'Cấu trúc đề đã lưu trữ, không sinh đề được.';
  if (failure.status >= 500)
    return 'Máy chủ tạm thời không phản hồi. Hãy thử lại.';
  return 'Không sinh được đề. Hãy thử lại.';
}

/** Q357: nút "Sinh đề" ở /admin/tests — sinh đề nháp từ blueprint rồi mở đề. */
export function TestGenerateButton() {
  const router = useRouter();
  const openerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blueprintCode, setBlueprintCode] = useState<string>(
    BLUEPRINTS[0].code,
  );
  const [includeDraft, setIncludeDraft] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  useNativeDialog(open, dialogRef, selectRef, openerRef);

  async function submit(): Promise<void> {
    setBusy(true);
    setError(null);
    const trimmed = title.trim();
    const result = await generateTest({
      blueprintCode,
      includeDraft,
      ...(trimmed ? { title: trimmed } : {}),
    });
    setBusy(false);
    if (result.ok) {
      router.push(`/admin/tests/${String(result.data.id)}`);
      return;
    }
    if (result.failure.status === 401) {
      router.replace('/login?reason=session');
      return;
    }
    if (result.failure.status === 403) {
      router.replace('/forbidden');
      return;
    }
    setError(failureMessage(result.failure));
  }

  return (
    <>
      <button
        ref={openerRef}
        className="adm-btn adm-btn--outline"
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Sinh đề
      </button>
      <DialogShell
        dialogRef={dialogRef}
        labelId={titleId}
        className="adm-dialog adm-dialog--wide"
        busy={busy}
        onCancel={() => setOpen(false)}
      >
        <div className="adm-dialog__body">
          <h2 className="adm-dialog__title" id={titleId}>
            Sinh đề từ cấu trúc chuẩn
          </h2>
          <p>
            Chọn câu đã xuất bản trong ngân hàng theo cấu trúc đề. Đề sinh ra là
            bản nháp, cần duyệt trước khi xuất bản.
          </p>
          {error ? (
            <p className="adm-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <label className="tst-field">
            <span>Cấu trúc đề</span>
            <select
              ref={selectRef}
              className="adm-input"
              value={blueprintCode}
              onChange={(event) => setBlueprintCode(event.target.value)}
            >
              {BLUEPRINTS.map((blueprint) => (
                <option key={blueprint.code} value={blueprint.code}>
                  {blueprint.label}
                </option>
              ))}
            </select>
          </label>
          <label className="tst-field">
            <span>Tên đề (không bắt buộc)</span>
            <input
              className="adm-input"
              value={title}
              maxLength={200}
              placeholder="Bỏ trống để dùng tên cấu trúc kèm mã sinh"
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="tst-gen-check">
            <input
              type="checkbox"
              checked={includeDraft}
              onChange={(event) => setIncludeDraft(event.target.checked)}
            />
            <span>Dùng cả câu nháp (chỉ để xem trước)</span>
          </label>
          <div className="adm-dialog__actions">
            <button
              className="adm-btn adm-btn--ghost"
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Hủy
            </button>
            <button
              className="adm-btn adm-btn--primary"
              type="button"
              disabled={busy}
              onClick={() => void submit()}
            >
              <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
              {busy ? 'Đang sinh đề…' : 'Sinh đề nháp'}
            </button>
          </div>
        </div>
      </DialogShell>
    </>
  );
}
