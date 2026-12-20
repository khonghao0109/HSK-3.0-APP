'use client';

import { useRef, useState } from 'react';

import { levelLabel } from '@/features/admin-shell/admin-labels';

import {
  callVideoApi,
  videoErrorMessage,
  type EditorWord,
  type LocalTag,
} from './video-editor-values';

type Level = { id: number; code: string };
type Found = {
  wordId: number;
  hanzi: string;
  pinyin: string;
  meaningVi: string | null;
  levelCode: string | null;
};

/**
 * Manual tag of one segmented word (Q427, Q467): pick a public dictionary
 * word (its pinyin and meaning) or, when segmentation found a Word, only a
 * level. No free pinyin or meaning. Opens in a native modal dialog.
 */
export function VideoTagPicker({
  word,
  tag,
  levels,
  onTag,
}: {
  word: EditorWord;
  tag: LocalTag | undefined;
  levels: Level[];
  onTag: (tag: LocalTag | null) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<'word' | 'level'>('word');
  const [query, setQuery] = useState(word.hanzi);
  const [results, setResults] = useState<Found[] | null>(null);
  const [chosen, setChosen] = useState<Found | null>(null);
  const [levelId, setLevelId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const levelOnly = word.wordId !== null;
  const titleId = `video-tag-title-${word.hanzi}`;

  function open() {
    setMode('word');
    setResults(null);
    setChosen(null);
    setLevelId('');
    setMessage(null);
    dialogRef.current?.showModal();
  }

  function close() {
    if (dialogRef.current?.open) dialogRef.current.close();
  }

  async function search() {
    if (!query.trim()) return;
    setSearching(true);
    setMessage(null);
    const result = await callVideoApi<Found[]>(
      `/api/admin/videos/dictionary?q=${encodeURIComponent(query.trim())}`,
      'GET',
    );
    setSearching(false);
    if (!result.ok) {
      setResults(null);
      setMessage(videoErrorMessage(result.status, result.code));
      return;
    }
    setResults(result.data);
    setChosen(null);
  }

  function apply() {
    const level = levels.find((entry) => String(entry.id) === levelId);
    if (mode === 'word') {
      if (!chosen) return setMessage('Chọn một từ trong kết quả tìm.');
      if (!level && !chosen.levelCode)
        return setMessage('Từ này chưa có cấp HSK; hãy chọn cấp.');
      onTag({
        wordId: chosen.wordId,
        hanzi: chosen.hanzi,
        pinyin: chosen.pinyin,
        meaningVi: chosen.meaningVi,
        levelCode: level?.code ?? chosen.levelCode,
        ...(level ? { levelId: level.id } : {}),
      });
    } else {
      if (!level) return setMessage('Chọn cấp HSK.');
      onTag({ levelId: level.id, levelCode: level.code });
    }
    close();
  }

  return (
    <span className="adm-video-tag">
      <button
        ref={openRef}
        className="adm-btn adm-btn--outline adm-btn--sm"
        type="button"
        data-video-tag-pending={
          word.status === 'pending' && !tag ? '' : undefined
        }
        aria-label={`${tag ? 'Sửa gắn' : 'Gắn'} từ ${word.hanzi}`}
        onClick={open}
      >
        {tag ? 'Sửa gắn' : 'Gắn'}
      </button>
      {tag ? (
        <button
          className="adm-btn adm-btn--ghost adm-btn--sm"
          type="button"
          aria-label={`Bỏ gắn từ ${word.hanzi}`}
          onClick={() => {
            onTag(null);
            openRef.current?.focus();
          }}
        >
          Bỏ gắn
        </button>
      ) : null}
      <dialog
        ref={dialogRef}
        className="adm-dialog adm-dialog--wide"
        aria-labelledby={titleId}
        onClose={() => openRef.current?.focus()}
      >
        <div className="adm-dialog__body">
          <h2 className="adm-dialog__title" id={titleId}>
            Gắn từ <span lang="zh-Hans">{word.hanzi}</span>
          </h2>
          <fieldset className="adm-video-fieldset">
            <legend className="adm-field__label">Cách gắn</legend>
            <label className="adm-video-choice">
              <input
                type="radio"
                name={`mode-${word.hanzi}`}
                checked={mode === 'word'}
                onChange={() => setMode('word')}
              />
              Chọn từ trong từ điển
            </label>
            <label className="adm-video-choice">
              <input
                type="radio"
                name={`mode-${word.hanzi}`}
                checked={mode === 'level'}
                disabled={!levelOnly}
                onChange={() => setMode('level')}
              />
              Chỉ gắn cấp HSK
            </label>
            {!levelOnly ? (
              <p className="adm-video-hint">
                Từ này chưa khớp từ nào trong từ điển nên chỉ gắn được bằng cách
                chọn từ.
              </p>
            ) : null}
          </fieldset>
          {mode === 'word' ? (
            <div className="adm-video-search" role="search">
              <label
                className="adm-field__label"
                htmlFor={`tag-q-${word.hanzi}`}
              >
                Tìm từ (chữ Hán hoặc pinyin)
              </label>
              <div className="adm-video-actions">
                <input
                  id={`tag-q-${word.hanzi}`}
                  className="adm-input"
                  value={query}
                  maxLength={64}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter searches; it must not submit the editor form around the dialog.
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    void search();
                  }}
                />
                <button
                  className="adm-btn adm-btn--outline"
                  type="button"
                  onClick={() => void search()}
                >
                  {searching ? 'Đang tìm…' : 'Tìm'}
                </button>
              </div>
            </div>
          ) : null}
          <div aria-live="polite">
            {mode === 'word' && results !== null ? (
              results.length === 0 ? (
                <p className="adm-muted">Không tìm thấy từ công khai nào.</p>
              ) : (
                <fieldset className="adm-video-fieldset adm-video-results">
                  <legend className="sr-only">Kết quả tìm</legend>
                  {results.map((found) => (
                    <label key={found.wordId} className="adm-video-choice">
                      <input
                        type="radio"
                        name={`found-${word.hanzi}`}
                        checked={chosen?.wordId === found.wordId}
                        onChange={() => setChosen(found)}
                      />
                      <span lang="zh-Hans" className="adm-table__strong">
                        {found.hanzi}
                      </span>
                      <span>{found.pinyin}</span>
                      <span>{found.meaningVi ?? '—'}</span>
                      <span>
                        {found.levelCode ? levelLabel(found.levelCode) : '—'}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )
            ) : null}
          </div>
          <div className="adm-field">
            <label
              className="adm-field__label"
              htmlFor={`tag-level-${word.hanzi}`}
            >
              {mode === 'word'
                ? 'Cấp HSK (bỏ trống: theo từ đã chọn)'
                : 'Cấp HSK'}
            </label>
            <select
              id={`tag-level-${word.hanzi}`}
              className="adm-input"
              value={levelId}
              onChange={(event) => setLevelId(event.target.value)}
            >
              <option value="">Chọn cấp</option>
              {levels.map((level) => (
                <option key={level.id} value={level.id}>
                  {levelLabel(level.code)}
                </option>
              ))}
            </select>
          </div>
          <p className="adm-form-error" role="alert">
            {message ?? ''}
          </p>
          <div className="adm-video-actions adm-video-actions--tight">
            <button
              className="adm-btn adm-btn--primary"
              type="button"
              onClick={apply}
            >
              Gắn
            </button>
            <button
              className="adm-btn adm-btn--ghost"
              type="button"
              onClick={close}
            >
              Huỷ
            </button>
          </div>
        </div>
      </dialog>
    </span>
  );
}
