'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState, useTransition } from 'react';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  contentConflictMessage,
  levelLabel,
} from '@/features/admin-shell/admin-labels';

import { FORBIDDEN_MESSAGE, SESSION_LOGIN_PATH } from './content-values';
import {
  STORY_FIELD_MAX,
  STORY_MAX_BLOCKS,
  STORY_TEXT_MAX,
  storyContentPayload,
  type StoryBlock,
  type StoryFormInitial,
  type StoryLessonOption,
  type StoryLevelOption,
} from './story-values';

/**
 * Form soạn truyện (M5.4, Q458) theo story-editor.html, chỉ phần API có
 * (Q91): Thông tin chung + "Đoạn truyện". Tạo → POST /api/admin/content/
 * stories; sửa = tạo bản sửa mới (TL-15). Block `text` cũ hiện được, sửa được
 * và giữ nguyên kiểu khi lưu. Client thuần, không kéo Zod.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const GENERIC_ERROR = 'Thao tác tạm thời không khả dụng. Hãy thử lại.';

type Row = StoryBlock & { key: number };
type Field = 'title' | 'level' | 'order' | 'slug';

const EMPTY_PARAGRAPH: StoryBlock = {
  type: 'paragraph',
  hanzi: '',
  pinyin: '',
  meaningVi: '',
};

export function StoryForm({
  mode,
  storyId,
  levels,
  lessons,
  initial,
  archived = false,
}: {
  mode: 'create' | 'edit';
  /** Bắt buộc khi mode="edit". */
  storyId?: number;
  levels: StoryLevelOption[];
  lessons: StoryLessonOption[];
  initial?: StoryFormInitial;
  archived?: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [levelId, setLevelId] = useState(
    initial?.levelId ? String(initial.levelId) : '',
  );
  const [lessonId, setLessonId] = useState(
    initial?.lessonId ? String(initial.lessonId) : '',
  );
  const [orderIndex, setOrderIndex] = useState(
    initial ? String(initial.orderIndex) : '',
  );
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [rows, setRows] = useState<Row[]>(() =>
    // Key theo vị trí ban đầu: SSR và client trùng id (không lệch hydrate).
    (initial ? initial.blocks : [EMPTY_PARAGRAPH]).map((block, key) => ({
      ...block,
      key,
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Field | number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // R12: giữ pending tới khi router.refresh() xong.
  const [refreshing, startRefresh] = useTransition();
  const pending = submitting || refreshing;

  const levelLessons = lessons.filter(
    (lesson) => String(lesson.levelId) === levelId,
  );
  // Bài đang gắn nhưng ngoài danh sách đã tải: vẫn giữ để không mất dữ liệu.
  const keptLesson =
    lessonId !== '' && !levelLessons.some((l) => String(l.id) === lessonId);

  function fail(field: Field | number | null, message: string) {
    setError(message);
    setInvalid(field);
    if (field !== null) {
      document
        .getElementById(
          typeof field === 'number' ? `story-block-${field}` : `story-${field}`,
        )
        ?.focus();
    }
  }

  /** Lỗi đầu tiên theo thứ tự trên màn: [ô cần focus, câu hiển thị]. */
  function firstProblem(): [Field | number | null, string] | null {
    const order = Number(orderIndex);
    const trimmedSlug = slug.trim();
    if (title.trim() === '') return ['title', 'Vui lòng nhập tiêu đề truyện.'];
    if (levelId === '') return ['level', 'Vui lòng chọn cấp HSK.'];
    if (
      orderIndex.trim() === '' ||
      !Number.isInteger(order) ||
      order < 0 ||
      order > 1_000_000
    ) {
      return ['order', 'Thứ tự phải là số nguyên từ 0 đến 1000000.'];
    }
    if (trimmedSlug === '') return ['slug', 'Vui lòng nhập slug.'];
    if (!SLUG_PATTERN.test(trimmedSlug)) {
      return [
        'slug',
        'Slug chỉ gồm chữ cái thường, chữ số và dấu gạch ngang (ví dụ: bai-12-du-lich).',
      ];
    }
    if (rows.length === 0) return [null, 'Truyện cần ít nhất một đoạn.'];
    for (const [index, row] of rows.entries()) {
      if (row.type === 'text' && row.value.trim() === '') {
        return [row.key, `Đoạn ${index + 1}: vui lòng nhập văn bản.`];
      }
      if (row.type === 'paragraph' && row.hanzi.trim() === '') {
        return [row.key, `Đoạn ${index + 1}: vui lòng nhập chữ Hán.`];
      }
    }
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || archived) return;
    setError(null);
    setInvalid(null);
    const problem = firstProblem();
    if (problem) {
      fail(...problem);
      return;
    }
    setSubmitting(true);
    let keepPending = false;
    try {
      const response = await fetch(
        mode === 'create'
          ? '/api/admin/content/stories'
          : `/api/admin/content/stories/${storyId}/revisions`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            levelId: Number(levelId),
            lessonId: lessonId === '' ? null : Number(lessonId),
            orderIndex: Number(orderIndex),
            slug: slug.trim(),
            content: storyContentPayload(rows),
          }),
        },
      );
      if (response.ok) {
        keepPending = true;
        const payload = (await response.json().catch(() => null)) as {
          data?: { story?: { id?: unknown } };
        } | null;
        const id = payload?.data?.story?.id;
        if (mode === 'create' && typeof id === 'number') {
          router.push(`/admin/content/stories/${id}`);
        } else {
          startRefresh(() => {
            router.refresh();
            setSubmitting(false);
          });
        }
        return;
      }
      if (response.status === 401) {
        keepPending = true;
        router.replace(SESSION_LOGIN_PATH);
        return;
      }
      const payload = (await response.json().catch(() => null)) as {
        error?: { code?: unknown };
      } | null;
      const code =
        typeof payload?.error?.code === 'string'
          ? payload.error.code
          : undefined;
      fail(
        null,
        response.status === 409
          ? contentConflictMessage(code)
          : response.status === 404
            ? 'Cấp độ hoặc bài học không còn tồn tại. Tải lại trang rồi thử lại.'
            : response.status === 403
              ? FORBIDDEN_MESSAGE
              : response.status === 400 || response.status === 422
                ? 'Dữ liệu chưa hợp lệ. Kiểm tra lại các trường.'
                : GENERIC_ERROR,
      );
    } catch {
      fail(null, GENERIC_ERROR);
    } finally {
      if (!keepPending) setSubmitting(false);
    }
  }

  function update(key: number, patch: Partial<StoryBlock>) {
    setRows((current) =>
      current.map((row) =>
        row.key === key ? ({ ...row, ...patch } as Row) : row,
      ),
    );
    if (invalid === key) setInvalid(null);
  }

  function move(index: number, delta: -1 | 1) {
    setRows((current) => {
      const next = [...current];
      next.splice(index + delta, 0, ...next.splice(index, 1));
      return next;
    });
  }

  const describedBy = (field: Field | number) =>
    invalid === field && error ? 'story-form-error' : undefined;
  const ariaInvalid = (field: Field | number) =>
    invalid === field ? true : undefined;

  return (
    <form onSubmit={submit} noValidate aria-busy={pending || undefined}>
      <fieldset className="adm-story-form" disabled={pending || archived}>
        {archived ? (
          <p className="adm-muted" role="note">
            Truyện đã lưu trữ, chỉ xem.
          </p>
        ) : null}
        <section
          className="adm-card adm-panel"
          aria-labelledby="story-info-title"
        >
          <div className="adm-panel__head">
            <h2 className="adm-panel__title" id="story-info-title">
              Thông tin chung
            </h2>
          </div>
          <div className="adm-lesson-form">
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="story-title">
                Tiêu đề *
              </label>
              <input
                className="adm-input"
                id="story-title"
                type="text"
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                aria-invalid={ariaInvalid('title')}
                aria-describedby={describedBy('title')}
              />
            </div>
            <div className="adm-lesson-form__row adm-lesson-form__row--even">
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="story-level">
                  Cấp HSK *
                </label>
                <select
                  className="adm-input"
                  id="story-level"
                  value={levelId}
                  onChange={(event) => {
                    setLevelId(event.target.value);
                    setLessonId('');
                  }}
                  aria-invalid={ariaInvalid('level')}
                  aria-describedby={describedBy('level')}
                >
                  <option value="">Chọn cấp HSK</option>
                  {levels.map((level) => (
                    <option key={level.id} value={level.id}>
                      {levelLabel(level.code)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="story-lesson">
                  Bài học (tuỳ chọn)
                </label>
                <select
                  className="adm-input"
                  id="story-lesson"
                  value={lessonId}
                  onChange={(event) => setLessonId(event.target.value)}
                >
                  <option value="">Không gắn bài học</option>
                  {keptLesson ? (
                    <option value={lessonId}>Bài học #{lessonId}</option>
                  ) : null}
                  {levelLessons.map((lesson) => (
                    <option key={lesson.id} value={lesson.id}>
                      {lesson.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="adm-lesson-form__row adm-lesson-form__row--even">
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="story-order">
                  Thứ tự *
                </label>
                <input
                  className="adm-input"
                  id="story-order"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1_000_000}
                  step={1}
                  value={orderIndex}
                  onChange={(event) => setOrderIndex(event.target.value)}
                  aria-invalid={ariaInvalid('order')}
                  aria-describedby={describedBy('order')}
                />
              </div>
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="story-slug">
                  Slug *
                </label>
                <input
                  className="adm-input"
                  id="story-slug"
                  type="text"
                  maxLength={160}
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  aria-invalid={ariaInvalid('slug')}
                  aria-describedby={describedBy('slug') ?? 'story-slug-hint'}
                />
                <p className="adm-muted adm-story-hint" id="story-slug-hint">
                  Chỉ chữ thường, số và dấu gạch ngang.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          className="adm-card adm-panel"
          aria-labelledby="story-parts-title"
        >
          <div className="adm-panel__head adm-panel__head--row">
            <div>
              <h2 className="adm-panel__title" id="story-parts-title">
                Đoạn truyện
              </h2>
              <p className="adm-muted adm-story-hint">
                Mỗi đoạn gồm chữ Hán, pinyin và nghĩa tiếng Việt; hiện cho người
                học theo thứ tự.
              </p>
            </div>
            {archived ? null : (
              <button
                className="adm-btn adm-btn--outline"
                type="button"
                disabled={rows.length >= STORY_MAX_BLOCKS}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    {
                      ...EMPTY_PARAGRAPH,
                      key: Math.max(-1, ...current.map((row) => row.key)) + 1,
                    },
                  ])
                }
              >
                <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
                Thêm đoạn
              </button>
            )}
          </div>
          <ol className="adm-story-parts">
            {rows.map((row, index) => {
              const n = index + 1;
              const id = `story-block-${row.key}`;
              return (
                <li className="adm-story-part" key={row.key}>
                  <div className="adm-story-part__head">
                    <span className="adm-story-part__n">Đoạn {n}</span>
                    <div className="adm-story-part__order">
                      <button
                        className="adm-icon-btn"
                        type="button"
                        aria-label={`Đưa đoạn ${n} lên`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <AdminIcon name="chevron-up" />
                      </button>
                      <button
                        className="adm-icon-btn"
                        type="button"
                        aria-label={`Đưa đoạn ${n} xuống`}
                        disabled={index === rows.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <AdminIcon name="chevron-down" />
                      </button>
                      <button
                        className="adm-icon-btn"
                        type="button"
                        aria-label={`Xoá đoạn ${n}`}
                        disabled={rows.length === 1}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((item) => item.key !== row.key),
                          )
                        }
                      >
                        <AdminIcon name="x" />
                      </button>
                    </div>
                  </div>
                  {row.type === 'text' ? (
                    <div className="adm-field">
                      <label className="adm-field__label" htmlFor={id}>
                        Văn bản<span className="sr-only"> đoạn {n}</span> (định
                        dạng cũ)
                      </label>
                      <textarea
                        className="adm-input"
                        id={id}
                        rows={3}
                        lang="zh-Hans"
                        maxLength={STORY_TEXT_MAX}
                        value={row.value}
                        onChange={(event) =>
                          update(row.key, { value: event.target.value })
                        }
                        aria-invalid={ariaInvalid(row.key)}
                        aria-describedby={describedBy(row.key)}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="adm-field">
                        <label className="adm-field__label" htmlFor={id}>
                          Chữ Hán<span className="sr-only"> đoạn {n}</span> *
                        </label>
                        <textarea
                          className="adm-input"
                          id={id}
                          rows={2}
                          lang="zh-Hans"
                          maxLength={STORY_FIELD_MAX}
                          value={row.hanzi}
                          onChange={(event) =>
                            update(row.key, { hanzi: event.target.value })
                          }
                          aria-invalid={ariaInvalid(row.key)}
                          aria-describedby={describedBy(row.key)}
                        />
                      </div>
                      <div className="adm-field">
                        <label
                          className="adm-field__label"
                          htmlFor={`${id}-pinyin`}
                        >
                          Pinyin<span className="sr-only"> đoạn {n}</span>
                        </label>
                        <input
                          className="adm-input"
                          id={`${id}-pinyin`}
                          type="text"
                          maxLength={STORY_FIELD_MAX}
                          value={row.pinyin}
                          onChange={(event) =>
                            update(row.key, { pinyin: event.target.value })
                          }
                        />
                      </div>
                      <div className="adm-field">
                        <label
                          className="adm-field__label"
                          htmlFor={`${id}-vi`}
                        >
                          Nghĩa tiếng Việt
                          <span className="sr-only"> đoạn {n}</span>
                        </label>
                        <textarea
                          className="adm-input"
                          id={`${id}-vi`}
                          rows={2}
                          maxLength={STORY_FIELD_MAX}
                          value={row.meaningVi}
                          onChange={(event) =>
                            update(row.key, { meaningVi: event.target.value })
                          }
                        />
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        {error ? (
          <p className="adm-form-error" id="story-form-error" role="alert">
            {error}
          </p>
        ) : null}
        {archived ? null : (
          <div className="adm-lesson-form__actions">
            <button className="adm-btn adm-btn--primary" type="submit">
              {pending
                ? mode === 'create'
                  ? 'Đang tạo…'
                  : 'Đang lưu…'
                : mode === 'create'
                  ? 'Tạo truyện'
                  : 'Lưu bản sửa'}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
