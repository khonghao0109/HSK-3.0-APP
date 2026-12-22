'use client';

import { useRouter } from 'next/navigation';
import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';

import { SESSION_LOGIN_PATH } from '@/features/content/content-values';

import { VideoWordTable, wordSummary } from './video-detail';
import {
  applyWordTags,
  callVideoApi,
  checkLines,
  draftErrorMessage,
  metadataBody,
  tagsForWords,
  toEditorLine,
  videoErrorMessage,
  youtubeUrlLooksValid,
  type EditorLine,
  type EditorWord,
  type LocalTag,
  type MetadataInput,
  type SubtitleLineInput,
} from './video-editor-values';
import { VideoMetadataFields } from './video-metadata-form';
import { VideoTagPicker } from './video-tag-picker';

type Level = { id: number; code: string };
type Segmented = { lines: SubtitleLineInput[]; words: EditorWord[] };
type Draft = Segmented & { issues: unknown[] };

export type VideoEditorInitial = {
  metadata: MetadataInput;
  lines: EditorLine[];
  tags: Record<string, LocalTag>;
};

const PREVIEW_PATH = '/api/admin/videos/subtitles/preview';

const EMPTY_LINE: EditorLine = {
  start: '',
  end: '',
  hanzi: '',
  pinyin: '',
  meaningVi: '',
};
const TABS = [
  { key: 'table', label: 'Bảng dòng thời gian' },
  { key: 'srt', label: 'Dán SRT' },
] as const;

/**
 * Editor of admin/video-editor.html (M3.8a Pha B3): metadata, subtitle lines
 * (table or pasted SRT), segmented words with manual tags, and "Gửi duyệt"
 * (Q426: every save is a revision). The form id lets the page head's button
 * submit it too.
 */
export function VideoEditor({
  videoId,
  latestRevisionId,
  levels,
  initial,
  archived,
  aside,
}: {
  videoId: number;
  /** Id of the latest revision (0 without one): the loaded lines are segmented once per id. */
  latestRevisionId: number;
  levels: Level[];
  initial: VideoEditorInitial;
  archived: boolean;
  aside?: React.ReactNode;
}) {
  const router = useRouter();
  const [metadata, setMetadata] = useState(initial.metadata);
  const [lines, setLines] = useState(initial.lines);
  // Segmentation of the current lines; manual tags are shown on top of it.
  // Live rows already carry earlier tags, so the loaded lines are segmented again.
  const [words, setWords] = useState<EditorWord[]>([]);
  const [tags, setTags] = useState(initial.tags);
  // JSON of the checked lines `words` came from; null until then and after an edit.
  const [segmentedKey, setSegmentedKey] = useState<string | null>(null);
  // Revision whose loaded lines were segmented (or failed to), for the loading text.
  const [loadedRevision, setLoadedRevision] = useState<number | null>(null);
  // Every segmentation takes a number; only the latest one may write `words`.
  const segmentSeq = useRef(0);
  // JSON of the checked lines as they are now, read by the load effect.
  const linesKey = useRef(JSON.stringify(checkLines(initial.lines).lines));
  /** Id focused once the new lines are rendered (the form is unlocked again). */
  const focusNext = useRef<string | null>(null);
  const replaceRef = useRef<HTMLDialogElement>(null);
  const errorRef = useRef<HTMLUListElement>(null);
  const [tab, setTab] = useState<'table' | 'srt'>('table');
  const [srt, setSrt] = useState('');
  const [busy, setBusy] = useState<
    'parse' | 'draft' | 'preview' | 'submit' | null
  >(null);
  const [refreshing, startRefresh] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [invalid, setInvalid] = useState<keyof MetadataInput | null>(null);

  const checked = useMemo(() => checkLines(lines), [lines]);
  const shownWords = useMemo(() => applyWordTags(words, tags), [words, tags]);
  const pendingWords = shownWords.filter((word) => word.status === 'pending');
  const loadingWords =
    words.length === 0 &&
    segmentedKey === null &&
    loadedRevision !== latestRevisionId &&
    JSON.stringify(checked.lines) ===
      JSON.stringify(checkLines(initial.lines).lines) &&
    checked.lines !== null;
  const disabled = archived || busy !== null || refreshing;

  // V2: segment the loaded lines once per latest revision id, keyed by value,
  // never over lines the admin has edited since, and never touching `busy`.
  const initialKey = JSON.stringify(checkLines(initial.lines).lines);
  useEffect(() => {
    if (initialKey === 'null' || linesKey.current !== initialKey) return;
    const mine = ++segmentSeq.current;
    const first = JSON.parse(initialKey) as SubtitleLineInput[];
    void callVideoApi<Segmented>(PREVIEW_PATH, 'POST', { lines: first }).then(
      (result) => {
        if (mine !== segmentSeq.current) return;
        setLoadedRevision(latestRevisionId);
        if (!result.ok) {
          setErrors([videoErrorMessage(result.status, result.code)]);
          return;
        }
        setWords(result.data.words);
        setSegmentedKey(initialKey);
      },
    );
  }, [initialKey, latestRevisionId]);

  useEffect(() => {
    if (focusNext.current === null) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  }, [lines]);

  useEffect(() => {
    if (errors.length > 0) errorRef.current?.focus();
  }, [errors]);

  function editLines(next: EditorLine[]) {
    linesKey.current = JSON.stringify(checkLines(next).lines);
    setLines(next);
    setSegmentedKey(null);
  }

  // V4: focus the next delete button, the previous one after the last row, or "Thêm dòng".
  function removeLine(index: number) {
    const next = lines.filter((_, i) => i !== index);
    focusNext.current =
      next.length === 0
        ? 'video-add-line'
        : `line-${Math.min(index, next.length - 1) + 1}-remove`;
    editLines(next);
  }

  function fail(status: number, code?: string) {
    if (status === 401) router.replace(SESSION_LOGIN_PATH);
    else setErrors([videoErrorMessage(status, code)]);
  }

  async function segment(
    input: SubtitleLineInput[],
  ): Promise<Segmented | null> {
    const mine = ++segmentSeq.current;
    const result = await callVideoApi<Segmented>(PREVIEW_PATH, 'POST', {
      lines: input,
    });
    if (mine !== segmentSeq.current) return null;
    if (!result.ok) {
      fail(result.status, result.code);
      return null;
    }
    setWords(result.data.words);
    setSegmentedKey(JSON.stringify(input));
    return result.data;
  }

  async function parseSrt() {
    setInvalid(null);
    setErrors([]);
    setNotice(null);
    // Q425: bytes, not characters; the BFF answers SRT_TOO_LARGE the same way.
    if (new TextEncoder().encode(srt).length > 90_000)
      return fail(413, 'SRT_TOO_LARGE');
    setBusy('parse');
    const mine = ++segmentSeq.current;
    const result = await callVideoApi<Segmented>(
      '/api/admin/videos/subtitles/parse',
      'POST',
      { srt },
    );
    setBusy(null);
    if (mine !== segmentSeq.current) return;
    if (!result.ok) return fail(result.status, result.code);
    fillTable(result.data);
    setNotice(`Đã tách ${result.data.lines.length} dòng phụ đề từ SRT.`);
  }

  /** Shows parsed or drafted lines with their words; returns their issues. */
  function fillTable(data: Segmented): string[] {
    const next = data.lines.map(toEditorLine);
    const { lines: valid, issues } = checkLines(next);
    linesKey.current = JSON.stringify(valid);
    setLines(next);
    setWords(data.words);
    setSegmentedKey(JSON.stringify(valid));
    setTab('table');
    focusNext.current = 'video-tab-table';
    return issues;
  }

  // M3.8d (Q561): a draft like a parsed SRT; nothing is saved before "Gửi duyệt".
  async function draftFromYoutube() {
    replaceRef.current?.close();
    setInvalid(null);
    setErrors([]);
    setNotice(null);
    setBusy('draft');
    const result = await callVideoApi<Draft>(
      '/api/admin/videos/subtitles/draft-from-youtube',
      'POST',
      { youtubeUrl: initial.metadata.youtubeUrl },
    );
    setBusy(null);
    if (!result.ok)
      return result.status === 401
        ? fail(401)
        : setErrors([draftErrorMessage(result.status, result.code)]);
    // A segmentation still running belongs to the lines replaced here.
    segmentSeq.current += 1;
    const issues = fillTable(result.data);
    // Also clears an error the page-load segmentation left meanwhile.
    setErrors(
      issues.length === 0 && result.data.issues.length > 0
        ? [videoErrorMessage(422, 'VIDEO_SUBTITLES_INVALID')]
        : issues,
    );
    setNotice(`Đã tạo ${result.data.lines.length} dòng phụ đề nháp.`);
  }

  async function resegment() {
    setInvalid(null);
    setErrors([]);
    setNotice(null);
    if (!checked.lines) return setErrors(checked.issues);
    setBusy('preview');
    const result = await segment(checked.lines);
    setBusy(null);
    if (result) setNotice(`Đã tách lại ${result.words.length} từ từ phụ đề.`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // The page head's button sits outside the fieldset: no second revision while one is in flight.
    if (archived || busy !== null || refreshing) return;
    setErrors([]);
    setNotice(null);
    const built = metadataBody(metadata);
    if ('issue' in built) {
      setInvalid(built.field);
      setErrors([built.issue]);
      document.getElementById(`video-${built.field}`)?.focus();
      return;
    }
    setInvalid(null);
    if (!checked.lines) return setErrors(checked.issues);
    if (!checked.submittable)
      return setErrors([
        'Cần ít nhất 1 dòng phụ đề có chữ Hán và nghĩa Việt trước khi gửi duyệt.',
      ]);
    setBusy('submit');
    // Tags go with the words of these lines: segment again after an edit.
    let current = words;
    if (segmentedKey !== JSON.stringify(checked.lines)) {
      const fresh = await segment(checked.lines);
      if (!fresh) return setBusy(null);
      current = fresh.words;
    }
    const result = await callVideoApi<{ idempotent: boolean }>(
      `/api/admin/videos/${videoId}/revisions`,
      'POST',
      {
        ...built.body,
        lines: checked.lines,
        wordTags: tagsForWords(current, tags),
      },
    );
    if (!result.ok) {
      setBusy(null);
      return fail(result.status, result.code);
    }
    // The notice lands with the refreshed page: before it, the review block
    // still holds the previous revision (REVISION_NOT_LATEST on a quick review).
    startRefresh(() => {
      router.refresh();
      setNotice(
        result.data.idempotent
          ? 'Bản gửi giống hệt bản sửa mới nhất nên không tạo bản sửa mới.'
          : 'Đã gửi duyệt bản sửa mới.',
      );
      setBusy(null);
    });
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = tab === 'table' ? 'srt' : 'table';
    setTab(next);
    document.getElementById(`video-tab-${next}`)?.focus();
  }

  return (
    <div className="adm-detail-grid">
      <form
        id="video-editor-form"
        className="adm-video-stack"
        noValidate
        aria-busy={busy !== null}
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          // Only the buttons send a revision: Enter in a field or radio does not.
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement)
            event.preventDefault();
        }}
      >
        <fieldset
          className="adm-video-fieldset adm-video-stack"
          disabled={disabled}
        >
          <section
            className="adm-card adm-panel"
            aria-labelledby="video-info-title"
          >
            <div className="adm-panel__head">
              <h2 className="adm-panel__title" id="video-info-title">
                Thông tin video
              </h2>
              <p className="adm-muted">
                Chỉ nhận video công khai; hệ thống không tải hay chuyển mã
                video.
              </p>
            </div>
            <VideoMetadataFields
              value={metadata}
              onChange={setMetadata}
              levels={levels}
              invalid={invalid}
            />
          </section>

          <section
            className="adm-card adm-panel"
            aria-labelledby="video-lines-title"
          >
            <div className="adm-panel__head">
              <h2 className="adm-panel__title" id="video-lines-title">
                Phụ đề
              </h2>
              <p className="adm-muted">
                Dán SRT hoặc nhập từng dòng thời gian; mỗi dòng gồm chữ Hán,
                pinyin, nghĩa Việt.
              </p>
            </div>
            <div className="adm-video-tabbar">
              <div
                className="adm-video-tabs"
                role="tablist"
                aria-label="Cách nhập phụ đề"
              >
                {TABS.map((item) => (
                  <button
                    key={item.key}
                    id={`video-tab-${item.key}`}
                    className="adm-video-tab"
                    type="button"
                    role="tab"
                    aria-selected={tab === item.key}
                    aria-controls={`video-panel-${item.key}`}
                    tabIndex={tab === item.key ? 0 : -1}
                    onClick={() => setTab(item.key)}
                    onKeyDown={onTabKey}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                className="adm-btn adm-btn--outline"
                type="button"
                aria-describedby="video-draft-hint"
                onClick={() =>
                  lines.length > 0
                    ? replaceRef.current?.showModal()
                    : void draftFromYoutube()
                }
              >
                Tạo phụ đề tự động
              </button>
            </div>
            <p
              className="adm-video-hint adm-video-draft-hint"
              id="video-draft-hint"
              aria-live="polite"
            >
              {busy === 'draft'
                ? 'Đang tạo phụ đề… (có thể mất 1–2 phút)'
                : 'Tạo tự động dùng link YouTube đã lưu. Phụ đề do AI soạn, cần kiểm tra mốc thời gian và nghĩa trước khi gửi duyệt.'}
            </p>
            <dialog
              ref={replaceRef}
              className="adm-dialog"
              aria-labelledby="video-replace-title"
            >
              <div className="adm-dialog__body">
                <h2 className="adm-dialog__title" id="video-replace-title">
                  Thay phụ đề đang có?
                </h2>
                <p>
                  {lines.length} dòng trong bảng sẽ bị thay bằng phụ đề do AI
                  soạn.
                </p>
                <div className="adm-dialog__actions">
                  <button
                    className="adm-btn adm-btn--primary"
                    type="button"
                    onClick={() => void draftFromYoutube()}
                  >
                    Thay phụ đề
                  </button>
                  <button
                    className="adm-btn adm-btn--ghost"
                    type="button"
                    onClick={() => replaceRef.current?.close()}
                  >
                    Huỷ
                  </button>
                </div>
              </div>
            </dialog>
            <div
              id="video-panel-table"
              role="tabpanel"
              aria-labelledby="video-tab-table"
              hidden={tab !== 'table'}
            >
              <ol className="adm-video-rows">
                {lines.map((line, index) => (
                  <LineRow
                    key={index}
                    index={index}
                    line={line}
                    onChange={(next) =>
                      editLines(
                        lines.map((row, i) => (i === index ? next : row)),
                      )
                    }
                    onRemove={() => removeLine(index)}
                  />
                ))}
              </ol>
              <div className="adm-video-actions">
                <button
                  id="video-add-line"
                  className="adm-btn adm-btn--outline"
                  type="button"
                  onClick={() => editLines([...lines, EMPTY_LINE])}
                  disabled={lines.length >= 400}
                >
                  Thêm dòng
                </button>
                <p className="adm-video-hint">
                  Mốc thời gian dạng hh:mm:ss (có thể kèm ,mmm), không chồng
                  lấn.
                </p>
              </div>
            </div>
            <div
              id="video-panel-srt"
              role="tabpanel"
              aria-labelledby="video-tab-srt"
              hidden={tab !== 'srt'}
            >
              <div className="adm-field">
                <label className="adm-field__label" htmlFor="video-srt">
                  Nội dung SRT
                </label>
                <textarea
                  id="video-srt"
                  className="adm-input adm-video-srt"
                  rows={6}
                  value={srt}
                  onChange={(event) => setSrt(event.target.value)}
                />
                <p className="adm-video-hint">
                  Tối đa 90 KB và 400 dòng mỗi lần; hệ thống tách thời gian và
                  chữ Hán, pinyin và nghĩa Việt bổ sung ở bảng dòng thời gian.
                </p>
              </div>
              <div className="adm-video-actions">
                <button
                  className="adm-btn adm-btn--outline"
                  type="button"
                  disabled={!srt.trim()}
                  onClick={() => void parseSrt()}
                >
                  {busy === 'parse' ? 'Đang tách…' : 'Tách phụ đề'}
                </button>
                <button
                  className="adm-btn adm-btn--ghost"
                  type="button"
                  onClick={() => setSrt('')}
                >
                  Xoá nội dung
                </button>
              </div>
            </div>
            {!checked.submittable ? (
              <p className="adm-video-warn" role="note">
                Video chưa có phụ đề đã duyệt. Cần ít nhất 1 dòng phụ đề có chữ
                Hán và nghĩa Việt trước khi gửi duyệt.
              </p>
            ) : null}
          </section>

          <section
            className="adm-card adm-panel"
            aria-labelledby="video-words-title"
          >
            <div className="adm-panel__head adm-video-head">
              <div>
                <h2 className="adm-panel__title" id="video-words-title">
                  Từ đã tách
                </h2>
                <p className="adm-muted">{wordSummary(shownWords)}</p>
              </div>
              <div className="adm-video-actions adm-video-actions--tight">
                <button
                  className="adm-btn adm-btn--outline adm-btn--sm"
                  type="button"
                  onClick={() => void resegment()}
                >
                  {busy === 'preview' ? 'Đang tách…' : 'Tự tách từ'}
                </button>
                <button
                  className="adm-btn adm-btn--outline adm-btn--sm"
                  type="button"
                  disabled={pendingWords.length === 0}
                  // Opens the picker of the first word still "Chờ gắn".
                  onClick={() =>
                    document
                      .querySelector<HTMLButtonElement>(
                        '[data-video-tag-pending]',
                      )
                      ?.click()
                  }
                >
                  Gắn nghĩa
                </button>
              </div>
            </div>
            {loadingWords ? (
              <p className="adm-muted" role="status">
                Đang tách từ…
              </p>
            ) : (
              <VideoWordTable
                words={shownWords}
                action={(hanzi) => {
                  const word = words.find((entry) => entry.hanzi === hanzi);
                  return word ? (
                    <VideoTagPicker
                      word={word}
                      tag={tags[hanzi]}
                      levels={levels}
                      onTag={(tag) => {
                        const next = { ...tags };
                        if (tag) next[hanzi] = tag;
                        else delete next[hanzi];
                        setTags(next);
                      }}
                    />
                  ) : null;
                }}
              />
            )}
          </section>
        </fieldset>
      </form>

      <div className="adm-video-stack">
        {aside}
        <section
          className="adm-card adm-panel"
          aria-labelledby="video-checks-title"
        >
          <h2 className="adm-panel__title" id="video-checks-title">
            Kiểm tra trước khi gửi
          </h2>
          <ul className="adm-video-checks">
            <Check ok={youtubeUrlLooksValid(metadata.youtubeUrl)}>
              {youtubeUrlLooksValid(metadata.youtubeUrl)
                ? 'URL YouTube hợp lệ.'
                : 'URL YouTube chưa hợp lệ.'}
            </Check>
            <Check ok={checked.lines !== null}>
              {checked.lines
                ? `Có ${checked.lines.length} dòng phụ đề, không chồng lấn.`
                : (checked.issues[0] ?? '')}
            </Check>
            <Check ok={pendingWords.length === 0}>
              {pendingWords.length === 0
                ? 'Mọi từ đã gắn cấp HSK.'
                : `${pendingWords.length} từ chưa gắn cấp HSK — nên gắn trước khi gửi duyệt.`}
            </Check>
          </ul>
          <div className="adm-video-actions">
            <button
              className="adm-btn adm-btn--primary"
              type="submit"
              form="video-editor-form"
              disabled={disabled}
            >
              {busy === 'submit' ? 'Đang gửi duyệt…' : 'Gửi duyệt'}
            </button>
          </div>
          <div aria-live="polite">
            {notice ? <p className="adm-video-notice">{notice}</p> : null}
          </div>
          {errors.length > 0 ? (
            <ul
              ref={errorRef}
              className="adm-form-error"
              id="video-metadata-error"
              role="alert"
              tabIndex={-1}
            >
              {errors.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          ) : null}
          {archived ? (
            <p className="adm-muted">Video đã lưu trữ — không thể thay đổi.</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? 'adm-video-check' : 'adm-video-check is-warn'}>
      <span className="sr-only">{ok ? 'Đạt: ' : 'Cần xem: '}</span>
      {children}
    </li>
  );
}

function LineRow({
  index,
  line,
  onChange,
  onRemove,
}: {
  index: number;
  line: EditorLine;
  onChange: (line: EditorLine) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const input = (
    key: keyof EditorLine,
    label: string,
    placeholder: string,
    extra: { lang?: string; className?: string } = {},
  ) => (
    <div className={`adm-field ${extra.className ?? ''}`}>
      <label className="adm-field__label" htmlFor={`line-${n}-${key}`}>
        {label}
      </label>
      <input
        id={`line-${n}-${key}`}
        className="adm-input"
        value={line[key]}
        placeholder={placeholder}
        aria-label={`${label} dòng ${n}`}
        lang={extra.lang}
        onChange={(event) => onChange({ ...line, [key]: event.target.value })}
      />
    </div>
  );
  return (
    <li className="adm-video-row" aria-label={`Dòng ${n}`}>
      <div className="adm-video-row__head">
        <b>Dòng {n}</b>
        <button
          id={`line-${n}-remove`}
          className="adm-btn adm-btn--ghost adm-btn--sm"
          type="button"
          aria-label={`Xoá dòng phụ đề ${n}`}
          onClick={onRemove}
        >
          ×
        </button>
      </div>
      <div className="adm-video-row__time">
        {input('start', 'Bắt đầu', '00:00:00')}
        {input('end', 'Kết thúc', '00:00:00')}
        {input('hanzi', 'Chữ Hán', 'Nhập chữ Hán', {
          lang: 'zh-Hans',
          className: 'adm-video-row__cn',
        })}
      </div>
      <div className="adm-video-row__text">
        {input('pinyin', 'Pinyin', 'Nhập pinyin')}
        {input('meaningVi', 'Nghĩa tiếng Việt', 'Nhập nghĩa tiếng Việt')}
      </div>
    </li>
  );
}
