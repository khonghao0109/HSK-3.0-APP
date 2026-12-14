'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState, useTransition } from 'react';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  levelLabel,
  wordConflictMessage,
} from '@/features/admin-shell/admin-labels';

import { FORBIDDEN_MESSAGE, SESSION_LOGIN_PATH } from './content-values';
import {
  PINYIN_TONE_PATTERN,
  WORD_MAX_MEANINGS,
  WORD_MEANING_MAX,
  WORD_POS_MAX,
  wordPayload,
  type WordFormInitial,
  type WordLevelOption,
  type WordMeaningRow,
  type WordSourceLevel,
  type WordSourceMeaning,
} from './word-values';

/**
 * Form thêm/sửa từ (M5.4, Q460) theo khuôn StoryForm: tạo → POST
 * /api/admin/content/words; sửa = tạo bản sửa mới. Chỉ nghĩa/cấp admin soạn
 * (`source` null) sửa được; nghĩa/cấp của nguồn dữ liệu chỉ xem. Nghĩa không
 * có trạng thái riêng (Q460), không có ô Audio/TTS (Q91). Client thuần.
 */

const GENERIC_ERROR = 'Thao tác tạm thời không khả dụng. Hãy thử lại.';

type Row = WordMeaningRow & { key: number };
type Field = 'hanzi' | 'pinyin' | 'pinyin-tone';

const EMPTY_MEANING: WordMeaningRow = {
  meaningVi: '',
  meaningEn: '',
  partOfSpeech: '',
};

export function WordForm({
  mode,
  wordId,
  levels,
  initial,
  sourceMeanings = [],
  sourceLevels = [],
  archived = false,
}: {
  mode: 'create' | 'edit';
  /** Bắt buộc khi mode="edit". */
  wordId?: number;
  levels: WordLevelOption[];
  initial?: WordFormInitial;
  sourceMeanings?: WordSourceMeaning[];
  sourceLevels?: WordSourceLevel[];
  archived?: boolean;
}) {
  const router = useRouter();
  const [hanzi, setHanzi] = useState(initial?.hanzi ?? '');
  const [traditional, setTraditional] = useState(initial?.traditional ?? '');
  const [pinyin, setPinyin] = useState(initial?.pinyin ?? '');
  const [pinyinTone, setPinyinTone] = useState(initial?.pinyinTone ?? '');
  const [hanViet, setHanViet] = useState(initial?.hanViet ?? '');
  const [levelIds, setLevelIds] = useState<number[]>(initial?.levelIds ?? []);
  const [rows, setRows] = useState<Row[]>(() =>
    (initial ? initial.meanings : [EMPTY_MEANING]).map((m, key) => ({
      ...m,
      key,
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Field | number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const pending = submitting || refreshing;

  function fail(field: Field | number | null, message: string) {
    setError(message);
    setInvalid(field);
    if (field !== null) {
      document
        .getElementById(
          typeof field === 'number' ? `word-meaning-${field}` : `word-${field}`,
        )
        ?.focus();
    }
  }

  function firstProblem(): [Field | number, string] | null {
    if (hanzi.trim() === '') return ['hanzi', 'Vui lòng nhập chữ Hán.'];
    if (pinyin.trim() === '') return ['pinyin', 'Vui lòng nhập pinyin.'];
    const tone = pinyinTone.trim().toLowerCase();
    if (tone !== '' && !PINYIN_TONE_PATTERN.test(tone)) {
      return [
        'pinyin-tone',
        'Pinyin số thanh gồm các âm tiết cách nhau một dấu cách, mỗi âm tiết có thể kèm số thanh 1–5 (ví dụ: xue2 sheng5).',
      ];
    }
    for (const [index, row] of rows.entries()) {
      if (row.meaningVi.trim() === '' && row.meaningEn.trim() === '') {
        return [
          row.key,
          `Nghĩa ${index + 1}: nhập nghĩa tiếng Việt hoặc tiếng Anh.`,
        ];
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
          ? '/api/admin/content/words'
          : `/api/admin/content/words/${wordId}/revisions`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(
            wordPayload({
              hanzi,
              traditional,
              pinyin,
              pinyinTone,
              hanViet,
              levelIds,
              meanings: rows,
            }),
          ),
        },
      );
      if (response.ok) {
        keepPending = true;
        const payload = (await response.json().catch(() => null)) as {
          data?: { word?: { id?: unknown } };
        } | null;
        const id = payload?.data?.word?.id;
        if (mode === 'create' && typeof id === 'number') {
          router.push(`/admin/words/${id}`);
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
          ? wordConflictMessage(code)
          : response.status === 404
            ? 'Cấp HSK đã chọn không còn tồn tại. Tải lại trang rồi thử lại.'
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

  function update(key: number, patch: Partial<WordMeaningRow>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
    if (invalid === key) setInvalid(null);
  }

  const describedBy = (field: Field | number) =>
    invalid === field && error ? 'word-form-error' : undefined;
  const ariaInvalid = (field: Field | number) =>
    invalid === field ? true : undefined;

  const textField = (
    field: Field | 'traditional' | 'han-viet',
    label: string,
    value: string,
    set: (value: string) => void,
    options: { max: number; hint?: string; placeholder?: string; zh?: boolean },
  ) => {
    const id = `word-${field}`;
    const checked = field !== 'traditional' && field !== 'han-viet';
    return (
      <div className="adm-field">
        <label className="adm-field__label" htmlFor={id}>
          {label}
        </label>
        <input
          className="adm-input"
          id={id}
          type="text"
          lang={options.zh ? 'zh-Hans' : undefined}
          maxLength={options.max}
          placeholder={options.placeholder}
          value={value}
          onChange={(event) => set(event.target.value)}
          aria-invalid={checked ? ariaInvalid(field) : undefined}
          aria-describedby={
            (checked ? describedBy(field) : undefined) ??
            (options.hint ? `${id}-hint` : undefined)
          }
        />
        {options.hint ? (
          <p className="adm-muted adm-story-hint" id={`${id}-hint`}>
            {options.hint}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-busy={pending || undefined}>
      <fieldset className="adm-story-form" disabled={pending || archived}>
        {archived ? (
          <p className="adm-muted" role="note">
            Từ đã lưu trữ, chỉ xem.
          </p>
        ) : null}
        <section
          className="adm-card adm-panel"
          aria-labelledby="word-info-title"
        >
          <div className="adm-panel__head">
            <h2 className="adm-panel__title" id="word-info-title">
              Thông tin chung
            </h2>
          </div>
          <div className="adm-lesson-form">
            <div className="adm-lesson-form__row adm-lesson-form__row--even">
              {textField('hanzi', 'Chữ Hán *', hanzi, setHanzi, {
                max: 32,
                zh: true,
                placeholder: 'Ví dụ: 旅行',
                hint: 'Hệ thống lưu đúng chữ bạn nhập; dạng phồn thể (nếu có) ghi ở ô Phồn thể.',
              })}
              {textField(
                'traditional',
                'Phồn thể',
                traditional,
                setTraditional,
                {
                  max: 32,
                  zh: true,
                },
              )}
            </div>
            <div className="adm-lesson-form__row adm-lesson-form__row--even">
              {textField('pinyin', 'Pinyin *', pinyin, setPinyin, {
                max: 200,
                placeholder: 'Ví dụ: lǚxíng',
                hint: 'Lưu dạng không dấu để tìm kiếm; thanh điệu ghi ở ô Pinyin số thanh.',
              })}
              {textField(
                'pinyin-tone',
                'Pinyin số thanh',
                pinyinTone,
                setPinyinTone,
                { max: 200, placeholder: 'Ví dụ: lu:3 xing2' },
              )}
            </div>
            {textField('han-viet', 'Âm Hán Việt', hanViet, setHanViet, {
              max: 200,
              placeholder: 'Ví dụ: lữ hành',
            })}
            <fieldset className="adm-word-levels">
              <legend className="adm-field__label">Cấp HSK</legend>
              {levels.map((level) => (
                <label key={level.id} className="adm-word-levels__option">
                  <input
                    type="checkbox"
                    checked={levelIds.includes(level.id)}
                    onChange={(event) =>
                      setLevelIds((current) =>
                        event.target.checked
                          ? [...current, level.id]
                          : current.filter((id) => id !== level.id),
                      )
                    }
                  />
                  {levelLabel(level.code)}
                </label>
              ))}
            </fieldset>
          </div>
        </section>

        <section
          className="adm-card adm-panel"
          aria-labelledby="word-meanings-title"
        >
          <div className="adm-panel__head adm-panel__head--row">
            <div>
              <h2 className="adm-panel__title" id="word-meanings-title">
                Nghĩa
              </h2>
              <p className="adm-muted adm-story-hint">
                Mỗi nghĩa cần nghĩa tiếng Việt hoặc tiếng Anh; hiện cho người
                học theo thứ tự, sau nghĩa từ nguồn dữ liệu.
              </p>
            </div>
            {archived ? null : (
              <button
                className="adm-btn adm-btn--outline"
                type="button"
                disabled={rows.length >= WORD_MAX_MEANINGS}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    {
                      ...EMPTY_MEANING,
                      key: Math.max(-1, ...current.map((row) => row.key)) + 1,
                    },
                  ])
                }
              >
                <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
                Thêm nghĩa
              </button>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="adm-muted">Chưa có nghĩa tự soạn.</p>
          ) : (
            <ol className="adm-story-parts">
              {rows.map((row, index) => {
                const n = index + 1;
                const id = `word-meaning-${row.key}`;
                return (
                  <li className="adm-story-part" key={row.key}>
                    <div className="adm-story-part__head">
                      <span className="adm-story-part__n">Nghĩa {n}</span>
                      <button
                        className="adm-icon-btn"
                        type="button"
                        aria-label={`Xoá nghĩa ${n}`}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((item) => item.key !== row.key),
                          )
                        }
                      >
                        <AdminIcon name="x" />
                      </button>
                    </div>
                    <div className="adm-word-meaning">
                      <div className="adm-field">
                        <label className="adm-field__label" htmlFor={id}>
                          Nghĩa tiếng Việt<span className="sr-only"> {n}</span>
                        </label>
                        <input
                          className="adm-input"
                          id={id}
                          type="text"
                          maxLength={WORD_MEANING_MAX}
                          value={row.meaningVi}
                          onChange={(event) =>
                            update(row.key, { meaningVi: event.target.value })
                          }
                          aria-invalid={ariaInvalid(row.key)}
                          aria-describedby={describedBy(row.key)}
                        />
                      </div>
                      <div className="adm-field">
                        <label
                          className="adm-field__label"
                          htmlFor={`${id}-en`}
                        >
                          Nghĩa tiếng Anh<span className="sr-only"> {n}</span>
                        </label>
                        <input
                          className="adm-input"
                          id={`${id}-en`}
                          type="text"
                          maxLength={WORD_MEANING_MAX}
                          value={row.meaningEn}
                          onChange={(event) =>
                            update(row.key, { meaningEn: event.target.value })
                          }
                        />
                      </div>
                      <div className="adm-field">
                        <label
                          className="adm-field__label"
                          htmlFor={`${id}-pos`}
                        >
                          Từ loại<span className="sr-only"> {n}</span>
                        </label>
                        <input
                          className="adm-input"
                          id={`${id}-pos`}
                          type="text"
                          maxLength={WORD_POS_MAX}
                          value={row.partOfSpeech}
                          onChange={(event) =>
                            update(row.key, {
                              partOfSpeech: event.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {sourceMeanings.length > 0 || sourceLevels.length > 0 ? (
          <section
            className="adm-card adm-panel"
            aria-labelledby="word-source-title"
          >
            <div className="adm-panel__head">
              <h2 className="adm-panel__title" id="word-source-title">
                Từ nguồn dữ liệu
              </h2>
              <p className="adm-muted adm-story-hint">
                Nghĩa và cấp do nguồn dữ liệu cung cấp chỉ xem ở đây, không sửa
                được.
              </p>
            </div>
            <ul className="adm-word-sources">
              {sourceMeanings.map((m) => (
                <li key={`m-${m.id}`}>
                  <span className="adm-mono">{m.source}</span>
                  <span>
                    {[m.meaningVi, m.meaningEn].filter(Boolean).join(' · ')}
                    {m.partOfSpeech ? ` (${m.partOfSpeech})` : ''}
                  </span>
                </li>
              ))}
              {sourceLevels.map((level) => (
                <li key={`l-${level.levelId}`}>
                  <span className="adm-mono">{level.source}</span>
                  <span>Cấp {levelLabel(level.code)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {error ? (
          <p className="adm-form-error" id="word-form-error" role="alert">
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
                  ? 'Tạo từ'
                  : 'Lưu bản sửa'}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
