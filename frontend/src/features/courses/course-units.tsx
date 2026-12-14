'use client';

import Link from 'next/link';
import { FormEvent, useId, useRef, useState } from 'react';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  ADMIN_ACTION,
  contentConflictMessage,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';
import {
  DialogShell,
  useNativeDialog,
} from '@/features/tests/test-builder-dialogs';

import { useCourseMutation } from './course-form';
import {
  COURSE_VOLUMES,
  INT4_MAX,
  isArchivedRow,
  sendCourseRequest,
  unitShapeError,
  volumeLabel,
  type AdminCourse,
  type AdminCourseUnit,
} from './course-values';

/**
 * Khu "Đơn vị" của trang khoá (M5.4, ADR-009 §2; Q461 không mockup): bảng
 * đơn vị, thêm/sửa (PATCH kèm `expectedUpdatedAt`), xuất bản/lưu trữ, tạo
 * bài trong đơn vị rồi mở trang bài. Luật hình dạng đơn vị kiểm trước ở
 * client (`unitShapeError`), lỗi 400/409 backend vẫn hiện câu tiếng Việt.
 */

type Dialog =
  | { kind: 'unit'; unit: AdminCourseUnit | null }
  | { kind: 'lesson'; unit: AdminCourseUnit }
  | { kind: 'archive' | 'publish'; unit: AdminCourseUnit };

const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

function intOrNull(value: FormDataEntryValue | null): number | null {
  return value === null || value === '' ? null : Number(value);
}

function orderError(value: number, max: number): string | null {
  return Number.isInteger(value) && value >= 1 && value <= max
    ? null
    : 'Thứ tự phải là số nguyên dương.';
}

export function CourseUnits({
  course,
  units,
  levels,
}: {
  course: AdminCourse;
  units: AdminCourseUnit[];
  levels: { id: number; code: string }[];
}) {
  // ADR-009 C4: only units of the topic course carry a Level.
  const topic = course.kind === 'topic';
  const { router, pending, run } = useCourseMutation();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useNativeDialog(dialog !== null, dialogRef, firstRef, openerRef);
  const editable = !isArchivedRow(course);
  const levelCode = new Map(levels.map((level) => [level.id, level.code]));

  function open(opener: HTMLElement, next: Dialog) {
    openerRef.current = opener;
    setDialogError(null);
    setPageError(null);
    setDialog(next);
  }

  async function saveUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.kind !== 'unit' || pending) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const orderIndex = Number(form.get('orderIndex'));
    const volume = String(form.get('volume') ?? '');
    const shape = {
      gradeNumber: intOrNull(form.get('gradeNumber')),
      volume: volume === '' ? null : volume,
      levelId: intOrNull(form.get('levelId')),
    };
    const invalid =
      (title === '' || title.length > 200
        ? 'Tên đơn vị gồm 1–200 ký tự.'
        : null) ??
      orderError(orderIndex, INT4_MAX) ??
      unitShapeError(course.kind, shape);
    if (invalid) return setDialogError(invalid);
    setDialogError(null);
    const { unit } = dialog;
    const ok = await run(
      () =>
        unit
          ? sendCourseRequest(`/api/admin/course-units/${unit.id}`, 'PATCH', {
              expectedUpdatedAt: unit.updatedAt,
              orderIndex,
              title,
              ...shape,
            })
          : sendCourseRequest('/api/admin/course-units', 'POST', {
              courseId: course.id,
              orderIndex,
              title,
              ...shape,
            }),
      setDialogError,
    );
    if (ok) setDialog(null);
  }

  async function createLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.kind !== 'lesson' || pending) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const orderIndex = Number(form.get('orderIndex'));
    const slug = String(form.get('slug') ?? '').trim();
    const invalid =
      (title === '' || title.length > 200
        ? 'Tiêu đề gồm 1–200 ký tự.'
        : null) ??
      orderError(orderIndex, 1_000_000) ??
      (SLUG_PATTERN.test(slug) && slug.length <= 160
        ? null
        : 'Slug chỉ gồm chữ thường, số và dấu gạch ngang.');
    if (invalid) return setDialogError(invalid);
    setDialogError(null);
    await run(
      () =>
        sendCourseRequest(
          `/api/admin/course-units/${dialog.unit.id}/lessons`,
          'POST',
          { title, orderIndex, slug },
        ),
      (message, code) =>
        // Trùng slug/thứ tự của bài: câu CMS bài học thay câu của khoá.
        setDialogError(
          code === 'CONTENT_UNIQUE_CONFLICT'
            ? contentConflictMessage(code)
            : message,
        ),
      (data) => {
        const id = (data as { lesson?: { id?: unknown } } | undefined)?.lesson
          ?.id;
        if (typeof id === 'number') router.push(`/admin/content/lessons/${id}`);
      },
    );
  }

  async function action(unit: AdminCourseUnit, kind: 'publish' | 'archive') {
    setPageError(null);
    setDialog(null);
    await run(
      () =>
        sendCourseRequest(`/api/admin/course-units/${unit.id}/${kind}`, 'POST'),
      setPageError,
    );
  }

  const firstField = (element: HTMLElement | null) => {
    firstRef.current = element;
  };
  const errorBox = dialogError ? (
    <p className="adm-form-error" role="alert">
      {dialogError}
    </p>
  ) : null;
  const actions = (submit: string) => (
    <div className="adm-level-dialog__actions">
      <button
        className="adm-btn adm-btn--ghost"
        type="button"
        disabled={pending}
        onClick={() => setDialog(null)}
      >
        {ADMIN_ACTION.cancel}
      </button>
      <button
        className="adm-btn adm-btn--primary"
        type="submit"
        disabled={pending}
      >
        {submit}
      </button>
    </div>
  );

  return (
    <section
      className="adm-card adm-panel"
      aria-labelledby="course-units-title"
    >
      <div className="adm-panel__head">
        <h2 className="adm-panel__title" id="course-units-title">
          Đơn vị
        </h2>
        {editable ? (
          <button
            className="adm-btn adm-btn--outline adm-btn--sm"
            type="button"
            disabled={pending}
            onClick={(event) =>
              open(event.currentTarget, { kind: 'unit', unit: null })
            }
          >
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Thêm đơn vị
          </button>
        ) : null}
      </div>
      {pageError ? (
        <p className="adm-form-error" role="alert">
          {pageError}
        </p>
      ) : null}
      {units.length === 0 ? (
        <div className="adm-empty" role="status">
          <p>Khoá chưa có đơn vị nào.</p>
        </div>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table adm-course-units">
            <caption className="sr-only">Đơn vị của khoá {course.code}</caption>
            <thead>
              <tr>
                <th scope="col">Thứ tự</th>
                <th scope="col">Tên</th>
                <th scope="col">Lớp</th>
                <th scope="col">Tập</th>
                {topic ? <th scope="col">Cấp HSK</th> : null}
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => {
                const code =
                  unit.levelId === null
                    ? undefined
                    : levelCode.get(unit.levelId);
                const live = editable && !isArchivedRow(unit);
                return (
                  <tr key={unit.id}>
                    <td>{unit.orderIndex}</td>
                    <td>
                      <span className="adm-table__strong">{unit.title}</span>
                    </td>
                    <td>{unit.gradeNumber ?? '—'}</td>
                    <td>{volumeLabel(unit.volume)}</td>
                    {topic ? <td>{code ? levelLabel(code) : '—'}</td> : null}
                    <td>
                      <AdminBadge
                        status={unit.status}
                        label={contentStatusLabel(unit.status)}
                      />
                    </td>
                    <td>
                      <div className="adm-level-actions">
                        <Link
                          className="adm-icon-btn"
                          href={`/admin/content?courseUnitId=${unit.id}`}
                          aria-label={`Xem bài của đơn vị ${unit.title}`}
                        >
                          <AdminIcon name="file-stack" />
                        </Link>
                        {live ? (
                          <>
                            <button
                              className="adm-icon-btn"
                              type="button"
                              aria-label={`Sửa đơn vị ${unit.title}`}
                              disabled={pending}
                              onClick={(event) =>
                                open(event.currentTarget, {
                                  kind: 'unit',
                                  unit,
                                })
                              }
                            >
                              <AdminIcon name="pencil" />
                            </button>
                            <button
                              className="adm-icon-btn"
                              type="button"
                              aria-label={`Tạo bài trong đơn vị ${unit.title}`}
                              disabled={pending}
                              onClick={(event) =>
                                open(event.currentTarget, {
                                  kind: 'lesson',
                                  unit,
                                })
                              }
                            >
                              <AdminIcon name="plus" />
                            </button>
                            {unit.status === 'draft' ? (
                              <button
                                className="adm-btn adm-btn--outline adm-btn--sm"
                                type="button"
                                aria-label={`Xuất bản đơn vị ${unit.title}`}
                                disabled={pending}
                                onClick={(event) =>
                                  open(event.currentTarget, {
                                    kind: 'publish',
                                    unit,
                                  })
                                }
                              >
                                Xuất bản
                              </button>
                            ) : null}
                            <button
                              className="adm-icon-btn"
                              type="button"
                              aria-label={`Lưu trữ đơn vị ${unit.title}`}
                              disabled={pending}
                              onClick={(event) =>
                                open(event.currentTarget, {
                                  kind: 'archive',
                                  unit,
                                })
                              }
                            >
                              <AdminIcon name="archive" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <DialogShell
        dialogRef={dialogRef}
        labelId={titleId}
        className="adm-level-dialog"
        busy={pending}
        onCancel={() => setDialog(null)}
      >
        {dialog?.kind === 'unit' ? (
          <form
            className="adm-level-dialog__body"
            onSubmit={saveUnit}
            noValidate
          >
            <h2 className="adm-level-dialog__title" id={titleId}>
              {dialog.unit ? 'Sửa đơn vị' : 'Thêm đơn vị'}
            </h2>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-title">
                Tên đơn vị *
              </label>
              <input
                ref={firstField}
                className="adm-input"
                id="unit-title"
                name="title"
                maxLength={200}
                defaultValue={dialog.unit?.title ?? ''}
                disabled={pending}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-order">
                Thứ tự *
              </label>
              <input
                className="adm-input"
                id="unit-order"
                name="orderIndex"
                type="number"
                min={1}
                step={1}
                defaultValue={dialog.unit?.orderIndex ?? ''}
                disabled={pending}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-grade">
                Lớp
              </label>
              <select
                className="adm-input"
                id="unit-grade"
                name="gradeNumber"
                defaultValue={dialog.unit?.gradeNumber ?? ''}
                disabled={pending}
              >
                <option value="">Không có</option>
                {GRADES.map((grade) => (
                  <option key={grade} value={grade}>
                    Lớp {grade}
                  </option>
                ))}
              </select>
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-volume">
                Tập
              </label>
              <select
                className="adm-input"
                id="unit-volume"
                name="volume"
                defaultValue={dialog.unit?.volume ?? ''}
                disabled={pending}
              >
                <option value="">Không có</option>
                {COURSE_VOLUMES.map((volume) => (
                  <option key={volume} value={volume}>
                    {volumeLabel(volume)}
                  </option>
                ))}
              </select>
            </div>
            {topic ? (
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="unit-level">
                  Cấp HSK
                </label>
                <select
                  className="adm-input"
                  id="unit-level"
                  name="levelId"
                  defaultValue={dialog.unit?.levelId ?? ''}
                  disabled={pending}
                >
                  <option value="">Không gắn cấp</option>
                  {levels.map((level) => (
                    <option key={level.id} value={level.id}>
                      {levelLabel(level.code)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {errorBox}
            {actions(pending ? 'Đang lưu…' : 'Lưu')}
          </form>
        ) : null}
        {dialog?.kind === 'lesson' ? (
          <form
            className="adm-level-dialog__body"
            onSubmit={createLesson}
            noValidate
          >
            <h2 className="adm-level-dialog__title" id={titleId}>
              Tạo bài trong đơn vị {dialog.unit.title}
            </h2>
            <p>Bài mới ở trạng thái bản nháp, cấp độ theo đơn vị.</p>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-lesson-title">
                Tiêu đề *
              </label>
              <input
                ref={firstField}
                className="adm-input"
                id="unit-lesson-title"
                name="title"
                maxLength={200}
                disabled={pending}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-lesson-order">
                Thứ tự *
              </label>
              <input
                className="adm-input"
                id="unit-lesson-order"
                name="orderIndex"
                type="number"
                min={1}
                max={1000000}
                step={1}
                disabled={pending}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="unit-lesson-slug">
                Slug *
              </label>
              <input
                className="adm-input"
                id="unit-lesson-slug"
                name="slug"
                maxLength={160}
                autoComplete="off"
                disabled={pending}
              />
            </div>
            {errorBox}
            {actions(pending ? 'Đang tạo…' : 'Tạo bài học')}
          </form>
        ) : null}
        {dialog?.kind === 'archive' || dialog?.kind === 'publish' ? (
          <div className="adm-level-dialog__body">
            <h2 className="adm-level-dialog__title" id={titleId}>
              {dialog.kind === 'archive'
                ? 'Lưu trữ đơn vị?'
                : 'Xuất bản đơn vị?'}
            </h2>
            <p>
              {dialog.kind === 'archive'
                ? `Đơn vị “${dialog.unit.title}” sẽ không sửa được nữa và không thêm được bài mới. Dữ liệu không bị xoá.`
                : `Khi khoá đã xuất bản, người học sẽ thấy đơn vị “${dialog.unit.title}” cùng các bài đã xuất bản trong đơn vị. Thay đổi được ghi vào nhật ký quản trị.`}
            </p>
            <div className="adm-level-dialog__actions">
              <button
                ref={firstField}
                className="adm-btn adm-btn--ghost"
                type="button"
                disabled={pending}
                onClick={() => setDialog(null)}
              >
                {ADMIN_ACTION.cancel}
              </button>
              <button
                className={`adm-btn ${dialog.kind === 'archive' ? 'adm-btn--danger' : 'adm-btn--primary'}`}
                type="button"
                disabled={pending}
                onClick={() => action(dialog.unit, dialog.kind)}
              >
                {dialog.kind === 'archive' ? ADMIN_ACTION.archive : 'Xuất bản'}
              </button>
            </div>
          </div>
        ) : null}
      </DialogShell>
    </section>
  );
}
