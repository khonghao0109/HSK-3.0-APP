'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useId, useRef, useState, useTransition } from 'react';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  ADMIN_ACTION,
  contentConflictMessage,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';
import {
  FORBIDDEN_MESSAGE,
  SESSION_LOGIN_PATH,
} from '@/features/content/content-values';
import {
  DialogShell,
  useNativeDialog,
} from '@/features/tests/test-builder-dialogs';

import {
  LEVEL_CONFLICT_MESSAGE,
  levelHasChildrenMessage,
  levelStatusText,
  type AdminLevelRow,
} from './level-values';

/**
 * Màn Cấp độ (M5.4) theo levels.html, chỉ phần API có: không "Thêm cấp"
 * (Level cố định HSK1…HSK7_9), mã/band chỉ đọc; sửa tên/thứ tự (PATCH kèm
 * `expectedUpdatedAt`), xuất bản cấp nháp, lưu trữ (xoá mềm) có xác nhận.
 * Client thuần, không kéo Zod.
 */

const GENERIC_ERROR = 'Thao tác tạm thời không khả dụng. Hãy thử lại.';
const NUMBER = new Intl.NumberFormat('vi-VN');

type Failure = {
  status: number;
  code?: string;
  children?: Record<string, number>;
};

async function readFailure(response: Response): Promise<Failure> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: unknown; details?: { children?: unknown } };
  } | null;
  const code = payload?.error?.code;
  const children = payload?.error?.details?.children;
  return {
    status: response.status,
    ...(typeof code === 'string' ? { code } : {}),
    ...(typeof children === 'object' && children !== null
      ? { children: children as Record<string, number> }
      : {}),
  };
}

function failureMessage(failure: Failure): string {
  if (failure.status === 409) {
    if (failure.code === 'LEVEL_HAS_PUBLISHED_CHILDREN') {
      return levelHasChildrenMessage(failure.children);
    }
    return (
      (failure.code && LEVEL_CONFLICT_MESSAGE[failure.code]) ||
      contentConflictMessage(failure.code)
    );
  }
  if (failure.status === 403) return FORBIDDEN_MESSAGE;
  if (failure.status === 404)
    return 'Cấp không còn tồn tại. Tải lại trang rồi thử lại.';
  if (failure.status === 400)
    return 'Dữ liệu chưa hợp lệ. Kiểm tra lại các trường.';
  return GENERIC_ERROR;
}

function bandText(level: AdminLevelRow): string | null {
  if (level.maxBand <= level.minBand) return null;
  const bands = Array.from(
    { length: level.maxBand - level.minBand + 1 },
    (_, index) => level.minBand + index,
  );
  return `(band ${bands.join(', ')})`;
}

function sum(levels: AdminLevelRow[], key: keyof AdminLevelRow['counts']) {
  return levels.reduce((total, level) => total + level.counts[key], 0);
}

export function LevelsScreen({ levels }: { levels: AdminLevelRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminLevelRow | null>(null);
  const [archiving, setArchiving] = useState<AdminLevelRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [pageError, setPageError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const editRef = useRef<HTMLDialogElement>(null);
  const archiveRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const cancelArchiveRef = useRef<HTMLButtonElement>(null);
  const editTitleId = useId();
  const archiveTitleId = useId();
  const pending = busy || refreshing;
  useNativeDialog(editing !== null, editRef, nameRef, openerRef);
  useNativeDialog(archiving !== null, archiveRef, cancelArchiveRef, openerRef);

  /** Gửi một mutation; true khi thành công (đã refresh). */
  async function send(
    url: string,
    init: RequestInit,
    onError: (message: string) => void,
  ): Promise<boolean> {
    setBusy(true);
    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        ...init,
      });
      if (response.ok) {
        startRefresh(() => router.refresh());
        return true;
      }
      if (response.status === 401) {
        router.replace(SESSION_LOGIN_PATH);
        return false;
      }
      onError(failureMessage(await readFailure(response)));
    } catch {
      onError(GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
    return false;
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || pending) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const orderIndex = Number(String(form.get('orderIndex') ?? ''));
    if (name === '' || name.length > 100) {
      setDialogError('Tên cấp gồm 1–100 ký tự.');
      return;
    }
    if (
      !Number.isInteger(orderIndex) ||
      orderIndex < 1 ||
      orderIndex > 2_147_483_647
    ) {
      setDialogError('Thứ tự phải là số nguyên dương.');
      return;
    }
    setDialogError(null);
    const ok = await send(
      `/api/admin/levels/${editing.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedUpdatedAt: editing.updatedAt,
          name,
          orderIndex,
        }),
      },
      setDialogError,
    );
    if (ok) setEditing(null);
  }

  async function action(level: AdminLevelRow, kind: 'publish' | 'archive') {
    setPageError(null);
    await send(
      `/api/admin/levels/${level.id}/${kind}`,
      { method: 'POST' },
      setPageError,
    );
    if (kind === 'archive') setArchiving(null);
  }

  const total = sum(levels, 'words');
  return (
    <>
      <dl className="adm-level-stats" aria-label="Tổng quan cấp độ">
        <div>
          <dt>Tổng số cấp</dt>
          <dd>{levels.length}</dd>
        </div>
        <div>
          <dt>Đã xuất bản</dt>
          <dd>{levels.filter((l) => l.status === 'published').length}</dd>
        </div>
        <div>
          <dt>Chưa mở</dt>
          <dd>{levels.filter((l) => l.status === 'draft').length}</dd>
        </div>
        <div>
          <dt>Tổng từ vựng</dt>
          <dd>{NUMBER.format(total)}</dd>
        </div>
      </dl>

      {pageError ? (
        <p className="adm-form-error" role="alert">
          {pageError}
        </p>
      ) : null}

      <section className="adm-card adm-panel" aria-labelledby="levels-title">
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="levels-title">
            Danh sách cấp độ
          </h2>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table adm-level-table">
            <caption className="sr-only">Danh sách cấp độ HSK</caption>
            <thead>
              <tr>
                <th scope="col">Mã</th>
                <th scope="col">Tên</th>
                <th scope="col" className="adm-level-num">
                  Số từ
                </th>
                <th scope="col" className="adm-level-num">
                  Số bài học
                </th>
                <th scope="col" className="adm-level-num">
                  Số đề
                </th>
                <th scope="col">Trạng thái</th>
                <th scope="col" className="adm-level-num">
                  Thứ tự
                </th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {levels.map((level) => {
                const label = levelLabel(level.code);
                const band = bandText(level);
                return (
                  <tr key={level.id}>
                    <td className="adm-mono">{level.code}</td>
                    <td>
                      <span className="adm-table__strong">{level.name}</span>
                      {band ? (
                        <span className="adm-table__sub">{band}</span>
                      ) : null}
                    </td>
                    <td className="adm-level-num">
                      {NUMBER.format(level.counts.words)}
                    </td>
                    <td className="adm-level-num">{level.counts.lessons}</td>
                    <td className="adm-level-num">{level.counts.tests}</td>
                    <td>
                      <AdminBadge
                        status={level.status}
                        label={levelStatusText(
                          level.status,
                          contentStatusLabel,
                        )}
                      />
                    </td>
                    <td className="adm-level-num">{level.orderIndex}</td>
                    <td>
                      <div className="adm-level-actions">
                        <button
                          className="adm-icon-btn"
                          type="button"
                          aria-label={`Sửa cấp ${label}`}
                          disabled={pending}
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            setDialogError(null);
                            setEditing(level);
                          }}
                        >
                          <AdminIcon name="pencil" />
                        </button>
                        <Link
                          className="adm-icon-btn"
                          href={`/admin/content?levelId=${level.id}`}
                          aria-label={`Xem nội dung cấp ${label}`}
                        >
                          <AdminIcon name="file-stack" />
                        </Link>
                        {level.status === 'draft' ? (
                          <button
                            className="adm-btn adm-btn--outline adm-btn--sm"
                            type="button"
                            aria-label={`Xuất bản cấp ${label}`}
                            disabled={pending}
                            onClick={() => action(level, 'publish')}
                          >
                            Xuất bản
                          </button>
                        ) : null}
                        <button
                          className="adm-icon-btn"
                          type="button"
                          aria-label={`Lưu trữ cấp ${label}`}
                          disabled={pending}
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            setPageError(null);
                            setArchiving(level);
                          }}
                        >
                          <AdminIcon name="archive" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <dl className="adm-level-stats" aria-label="Thống kê nội dung theo cấp">
        <div>
          <dt>Bài học đã xuất bản</dt>
          <dd>{NUMBER.format(sum(levels, 'publishedLessons'))}</dd>
        </div>
        <div>
          <dt>Đề thi đã xuất bản</dt>
          <dd>{NUMBER.format(sum(levels, 'publishedTests'))}</dd>
        </div>
        <div>
          <dt>Truyện đã xuất bản</dt>
          <dd>{NUMBER.format(sum(levels, 'publishedStories'))}</dd>
        </div>
        <div>
          <dt>Từ có audio</dt>
          <dd>
            {NUMBER.format(sum(levels, 'wordsWithAudio'))}{' '}
            <small>/ {NUMBER.format(total)}</small>
          </dd>
        </div>
      </dl>

      <DialogShell
        dialogRef={editRef}
        labelId={editTitleId}
        className="adm-level-dialog"
        busy={pending}
        onCancel={() => setEditing(null)}
      >
        {editing ? (
          <form
            className="adm-level-dialog__body"
            onSubmit={saveEdit}
            noValidate
          >
            <h2 className="adm-level-dialog__title" id={editTitleId}>
              Sửa cấp {levelLabel(editing.code)}
            </h2>
            <dl className="adm-facts adm-facts--two-col">
              <div>
                <dt>Mã</dt>
                <dd className="adm-mono">{editing.code}</dd>
              </div>
              <div>
                <dt>Band</dt>
                <dd>
                  {editing.minBand}–{editing.maxBand}
                </dd>
              </div>
            </dl>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="level-name">
                Tên *
              </label>
              <input
                ref={nameRef}
                className="adm-input"
                id="level-name"
                name="name"
                maxLength={100}
                defaultValue={editing.name}
                disabled={pending}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="level-order">
                Thứ tự *
              </label>
              <input
                className="adm-input"
                id="level-order"
                name="orderIndex"
                type="number"
                min={1}
                step={1}
                defaultValue={editing.orderIndex}
                disabled={pending}
              />
            </div>
            {dialogError ? (
              <p className="adm-form-error" role="alert">
                {dialogError}
              </p>
            ) : null}
            <div className="adm-level-dialog__actions">
              <button
                className="adm-btn adm-btn--ghost"
                type="button"
                disabled={pending}
                onClick={() => setEditing(null)}
              >
                {ADMIN_ACTION.cancel}
              </button>
              <button
                className="adm-btn adm-btn--primary"
                type="submit"
                disabled={pending}
              >
                {pending ? 'Đang lưu…' : 'Lưu'}
              </button>
            </div>
          </form>
        ) : null}
      </DialogShell>

      <DialogShell
        dialogRef={archiveRef}
        labelId={archiveTitleId}
        className="adm-level-dialog"
        busy={pending}
        onCancel={() => setArchiving(null)}
      >
        {archiving ? (
          <div className="adm-level-dialog__body">
            <h2 className="adm-level-dialog__title" id={archiveTitleId}>
              Lưu trữ cấp {levelLabel(archiving.code)}?
            </h2>
            <p>
              Cấp đã lưu trữ sẽ ẩn khỏi danh sách này và khỏi người học. Chỉ lưu
              trữ được khi cấp không còn nội dung đã xuất bản.
            </p>
            <div className="adm-level-dialog__actions">
              <button
                ref={cancelArchiveRef}
                className="adm-btn adm-btn--ghost"
                type="button"
                disabled={pending}
                onClick={() => setArchiving(null)}
              >
                {ADMIN_ACTION.cancel}
              </button>
              <button
                className="adm-btn adm-btn--danger"
                type="button"
                disabled={pending}
                onClick={() => action(archiving, 'archive')}
              >
                {ADMIN_ACTION.archive}
              </button>
            </div>
          </div>
        ) : null}
      </DialogShell>
    </>
  );
}
