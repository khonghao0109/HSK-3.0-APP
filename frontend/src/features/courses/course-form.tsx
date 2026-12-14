'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useId, useRef, useState, useTransition } from 'react';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import {
  ADMIN_ACTION,
  contentStatusLabel,
} from '@/features/admin-shell/admin-labels';
import { SESSION_LOGIN_PATH } from '@/features/content/content-values';
import {
  DialogShell,
  useNativeDialog,
} from '@/features/tests/test-builder-dialogs';

import {
  COURSE_CODE_PATTERN,
  COURSE_KINDS,
  CURRICULUM_VERSIONS,
  INT4_MAX,
  courseFailureMessage,
  courseKindLabel,
  curriculumLabel,
  isArchivedRow,
  sendCourseRequest,
  type AdminCourse,
  type CourseResult,
} from './course-values';

/**
 * Form khoá học (M5.4, Q461 không mockup: theo khuôn form bài học/Level).
 * - create: POST /api/admin/courses rồi mở trang khoá vừa tạo.
 * - edit: PATCH kèm `expectedUpdatedAt`; mã/loại/chương trình chỉ đọc (DTO
 *   PATCH không nhận). Client thuần, không kéo Zod.
 */

type Props = { mode: 'create' } | { mode: 'edit'; course: AdminCourse };

function readFields(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const description = text('description');
  return {
    title: text('title'),
    description: description === '' ? null : description,
    orderIndex: Number(text('orderIndex')),
  };
}

function fieldsError(fields: ReturnType<typeof readFields>): string | null {
  if (fields.title === '' || fields.title.length > 200)
    return 'Tên khoá gồm 1–200 ký tự.';
  if (
    !Number.isInteger(fields.orderIndex) ||
    fields.orderIndex < 1 ||
    fields.orderIndex > INT4_MAX
  )
    return 'Thứ tự phải là số nguyên dương.';
  return null;
}

/** Xử lý chung kết quả BFF: 401 về đăng nhập, lỗi khác thành câu tiếng Việt. */
export function useCourseMutation() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  async function run(
    request: () => Promise<CourseResult>,
    onError: (message: string, code?: string) => void,
    onOk: (data: unknown) => void = () => startRefresh(() => router.refresh()),
  ): Promise<boolean> {
    setBusy(true);
    const result = await request();
    setBusy(false);
    if (result.ok) {
      onOk(result.data);
      return true;
    }
    if (result.status === 401) router.replace(SESSION_LOGIN_PATH);
    else onError(courseFailureMessage(result.status, result.code), result.code);
    return false;
  }
  return { router, pending: busy || refreshing, run };
}

export function CourseForm(props: Props) {
  const { router, pending, run } = useCourseMutation();
  const [error, setError] = useState<string | null>(null);
  const course = props.mode === 'edit' ? props.course : null;
  const locked = course !== null && isArchivedRow(course);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const fields = readFields(form);
    if (!course) {
      const code = String(form.get('code') ?? '').trim();
      if (!COURSE_CODE_PATTERN.test(code)) {
        setError('Mã gồm 3–40 ký tự: chữ in hoa, số hoặc dấu gạch dưới.');
        return;
      }
      const invalid = fieldsError(fields);
      if (invalid) return setError(invalid);
      setError(null);
      const curriculum = String(form.get('curriculumVersion') ?? '');
      await run(
        () =>
          sendCourseRequest('/api/admin/courses', 'POST', {
            code,
            kind: String(form.get('kind')),
            curriculumVersion: curriculum === '' ? null : curriculum,
            ...fields,
            keyTextVisible: form.get('keyTextVisible') === 'on',
          }),
        setError,
        (data) => {
          const id = (data as { id?: unknown } | undefined)?.id;
          if (typeof id === 'number') router.push(`/admin/courses/${id}`);
        },
      );
      return;
    }
    const invalid = fieldsError(fields);
    if (invalid) return setError(invalid);
    setError(null);
    await run(
      () =>
        sendCourseRequest(`/api/admin/courses/${course.id}`, 'PATCH', {
          expectedUpdatedAt: course.updatedAt,
          ...fields,
        }),
      setError,
    );
  }

  const disabled = pending || locked;
  return (
    <form className="adm-lesson-form" onSubmit={submit} noValidate>
      {course ? (
        <dl className="adm-facts adm-facts--two-col">
          <div>
            <dt>Mã</dt>
            <dd className="adm-mono">{course.code}</dd>
          </div>
          <div>
            <dt>Loại khoá</dt>
            <dd>{courseKindLabel(course.kind)}</dd>
          </div>
          <div>
            <dt>Chương trình</dt>
            <dd>{curriculumLabel(course.curriculumVersion)}</dd>
          </div>
        </dl>
      ) : (
        <div className="adm-lesson-form__row adm-lesson-form__row--even">
          <div className="adm-field">
            <label className="adm-field__label" htmlFor="course-code">
              Mã *
            </label>
            <input
              className="adm-input adm-mono"
              id="course-code"
              name="code"
              maxLength={40}
              autoComplete="off"
              aria-describedby="course-code-hint"
              disabled={disabled}
            />
            <p className="adm-course-hint" id="course-code-hint">
              Chữ in hoa, số hoặc dấu gạch dưới; không đổi được sau khi tạo.
            </p>
          </div>
          <div className="adm-field">
            <label className="adm-field__label" htmlFor="course-kind-input">
              Loại khoá *
            </label>
            <select
              className="adm-input"
              id="course-kind-input"
              name="kind"
              defaultValue="topic"
              disabled={disabled}
            >
              {COURSE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {courseKindLabel(kind)}
                </option>
              ))}
            </select>
          </div>
          <div className="adm-field">
            <label
              className="adm-field__label"
              htmlFor="course-curriculum-input"
            >
              Chương trình
            </label>
            <select
              className="adm-input"
              id="course-curriculum-input"
              name="curriculumVersion"
              defaultValue=""
              disabled={disabled}
            >
              <option value="">Không gắn chương trình</option>
              {CURRICULUM_VERSIONS.map((version) => (
                <option key={version} value={version}>
                  {curriculumLabel(version)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="adm-field">
        <label className="adm-field__label" htmlFor="course-title">
          Tên khoá *
        </label>
        <input
          className="adm-input"
          id="course-title"
          name="title"
          maxLength={200}
          defaultValue={course?.title ?? ''}
          disabled={disabled}
        />
      </div>
      <div className="adm-field">
        <label className="adm-field__label" htmlFor="course-description">
          Mô tả
        </label>
        <textarea
          className="adm-input"
          id="course-description"
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={course?.description ?? ''}
          disabled={disabled}
        />
      </div>
      <div className="adm-lesson-form__row adm-lesson-form__row--even">
        <div className="adm-field">
          <label className="adm-field__label" htmlFor="course-order">
            Thứ tự *
          </label>
          <input
            className="adm-input"
            id="course-order"
            name="orderIndex"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            defaultValue={course?.orderIndex ?? ''}
            disabled={disabled}
          />
        </div>
        {course ? null : (
          <label className="adm-course-check">
            <input
              type="checkbox"
              name="keyTextVisible"
              defaultChecked
              disabled={disabled}
            />
            Hiện bài khoá cho người học
          </label>
        )}
      </div>
      {error ? (
        <p className="adm-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {locked ? null : (
        <div className="adm-lesson-form__actions">
          <button
            className="adm-btn adm-btn--primary"
            type="submit"
            disabled={disabled}
          >
            {pending
              ? course
                ? 'Đang lưu…'
                : 'Đang tạo…'
              : course
                ? 'Lưu'
                : 'Tạo khoá học'}
          </button>
        </div>
      )}
    </form>
  );
}

type Confirm = {
  title: string;
  text: string;
  label: string;
  danger: boolean;
  request: () => Promise<CourseResult>;
};

/**
 * Trạng thái + công tắc bài khoá (Q363, ADR-009 §5): đổi `keyTextVisible`
 * luôn qua dialog xác nhận; công tắc giữ giá trị server cho tới khi PATCH
 * thành công (lỗi → giữ nguyên giá trị cũ). Xuất bản/lưu trữ khoá cũng
 * qua dialog xác nhận (brief M5.4, lệch khuôn Level vốn xuất bản ngay).
 */
export function CourseControls({ course }: { course: AdminCourse }) {
  const { pending, run } = useCourseMutation();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useNativeDialog(confirm !== null, dialogRef, cancelRef, openerRef);
  const archived = isArchivedRow(course);
  const base = `/api/admin/courses/${course.id}`;

  function ask(opener: HTMLElement, next: Confirm) {
    openerRef.current = opener;
    setError(null);
    setConfirm(next);
  }

  async function proceed() {
    if (!confirm) return;
    const { request } = confirm;
    setConfirm(null);
    await run(request, setError);
  }

  const hide = course.keyTextVisible;
  return (
    <>
      <div className="adm-level-actions">
        <AdminBadge
          status={course.status}
          label={contentStatusLabel(course.status)}
        />
        {course.status === 'draft' ? (
          <button
            className="adm-btn adm-btn--outline adm-btn--sm"
            type="button"
            aria-label="Xuất bản khoá học"
            disabled={pending}
            onClick={(event) =>
              ask(event.currentTarget, {
                title: 'Xuất bản khoá học?',
                text: 'Người học sẽ thấy khoá này cùng các đơn vị và bài đã xuất bản trong khoá. Thay đổi được ghi vào nhật ký quản trị.',
                label: 'Xuất bản',
                danger: false,
                request: () => sendCourseRequest(`${base}/publish`, 'POST'),
              })
            }
          >
            Xuất bản
          </button>
        ) : null}
        {archived ? null : (
          <button
            className="adm-btn adm-btn--ghost adm-btn--sm"
            type="button"
            aria-label="Lưu trữ khoá học"
            disabled={pending}
            onClick={(event) =>
              ask(event.currentTarget, {
                title: 'Lưu trữ khoá học?',
                text: 'Khoá đã lưu trữ không sửa được nữa và không thêm được đơn vị hay bài mới. Dữ liệu không bị xoá.',
                label: ADMIN_ACTION.archive,
                danger: true,
                request: () => sendCourseRequest(`${base}/archive`, 'POST'),
              })
            }
          >
            {ADMIN_ACTION.archive}
          </button>
        )}
      </div>
      <div className="aio-switchrow">
        <div>
          <h3 id="course-key-text-label">Hiện bài khoá cho người học</h3>
          <p id="course-key-text-desc">
            Khi tắt, người học không thấy bài khoá và bài tập gắn với bài khoá ở
            mọi bài của khoá này. Dữ liệu được giữ nguyên.
          </p>
        </div>
        <span className="aio-switch">
          <input
            type="checkbox"
            role="switch"
            checked={course.keyTextVisible}
            aria-labelledby="course-key-text-label"
            aria-describedby="course-key-text-desc"
            disabled={pending || archived}
            onChange={(event) =>
              ask(event.currentTarget, {
                title: hide
                  ? 'Ẩn bài khoá của khoá này?'
                  : 'Hiện lại bài khoá của khoá này?',
                text: hide
                  ? 'Người học sẽ không thấy bài khoá ở mọi bài của khoá này, cùng bài tập gắn với bài khoá, kể cả audio bài khoá. Bài chỉ có bài khoá sẽ rời lộ trình; tiến độ chỉ tính phần đang hiện. Dữ liệu không bị xoá, bật lại là hiện lại. Thay đổi được ghi vào nhật ký quản trị.'
                  : 'Người học sẽ thấy lại bài khoá ở mọi bài của khoá này. Thay đổi được ghi vào nhật ký quản trị.',
                label: hide ? 'Ẩn bài khoá' : 'Hiện bài khoá',
                danger: hide,
                request: () =>
                  sendCourseRequest(base, 'PATCH', {
                    expectedUpdatedAt: course.updatedAt,
                    keyTextVisible: !hide,
                  }),
              })
            }
          />
          <span aria-hidden="true" />
        </span>
      </div>
      {error ? (
        <p className="adm-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <DialogShell
        dialogRef={dialogRef}
        labelId={titleId}
        className="adm-level-dialog"
        busy={pending}
        onCancel={() => setConfirm(null)}
      >
        {confirm ? (
          <div className="adm-level-dialog__body">
            <h2 className="adm-level-dialog__title" id={titleId}>
              {confirm.title}
            </h2>
            <p>{confirm.text}</p>
            <div className="adm-level-dialog__actions">
              <button
                ref={cancelRef}
                className="adm-btn adm-btn--ghost"
                type="button"
                disabled={pending}
                onClick={() => setConfirm(null)}
              >
                {ADMIN_ACTION.cancel}
              </button>
              <button
                className={`adm-btn ${confirm.danger ? 'adm-btn--danger' : 'adm-btn--primary'}`}
                type="button"
                disabled={pending}
                onClick={proceed}
              >
                {confirm.label}
              </button>
            </div>
          </div>
        ) : null}
      </DialogShell>
    </>
  );
}
