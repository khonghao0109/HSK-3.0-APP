import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  adminDateTime,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';

import type { WordListItem } from './content-contract';

/**
 * Bảng màn Từ vựng (M5.4) theo vocabulary.html, cùng khuôn bảng/thẻ ≤900px
 * với StoryTable. Q460/Q91: không chọn nhiều, không gửi/xem lô duyệt nghĩa.
 * Audio chỉ hiển thị (không có API gắn audio).
 */
export function WordTable({ words }: { words: WordListItem[] }) {
  if (words.length === 0) {
    return (
      <div className="adm-empty" role="status">
        <AdminIcon name="search" />
        <p>Không có từ nào phù hợp với bộ lọc.</p>
        <Link
          className="adm-btn adm-btn--outline adm-btn--sm"
          href="/admin/words"
        >
          Xoá lọc
        </Link>
      </div>
    );
  }
  const levels = (word: WordListItem) =>
    word.levels.length > 0 ? word.levels.map(levelLabel).join(', ') : '—';
  const audio = (word: WordListItem) =>
    word.hasAudio ? (
      <>
        <AdminIcon name="volume" className="adm-icon adm-icon--sm" />
        <span className="sr-only">Có audio</span>
      </>
    ) : (
      <>
        <span className="adm-muted" aria-hidden="true">
          Không
        </span>
        <span className="sr-only">Không có audio</span>
      </>
    );
  const badge = (word: WordListItem) => (
    <AdminBadge status={word.status} label={contentStatusLabel(word.status)} />
  );
  // Homographs (行 hang2 / xing2) need the reading to get distinct names.
  const name = (word: WordListItem) =>
    `${word.hanzi} ${word.pinyinTone ?? word.pinyin}`;
  const edit = (word: WordListItem) => (
    <Link
      className="adm-icon-btn"
      href={`/admin/words/${word.id}`}
      aria-label={`Sửa từ ${name(word)}`}
    >
      <AdminIcon name="pencil" />
    </Link>
  );
  return (
    <>
      <div className="adm-table-wrap adm-table-wrap--swap">
        <table className="adm-table">
          <caption className="sr-only">
            Danh sách từ vựng, trang hiện tại
          </caption>
          <thead>
            <tr>
              <th scope="col">Chữ Hán</th>
              <th scope="col">Pinyin</th>
              <th scope="col">Nghĩa tiếng Việt</th>
              <th scope="col">Nghĩa tiếng Anh</th>
              <th scope="col">HSK</th>
              <th scope="col">Audio</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Cập nhật</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {words.map((word) => (
              <tr key={word.id} aria-label={`Từ ${name(word)}`}>
                <td className="adm-table__strong" lang="zh-Hans">
                  {word.hanzi}
                </td>
                <td>
                  {word.pinyin}
                  {word.pinyinTone ? (
                    <span className="adm-table__sub">{word.pinyinTone}</span>
                  ) : null}
                </td>
                <td>{word.meaningVi ?? '—'}</td>
                <td>{word.meaningEn ?? '—'}</td>
                <td>{levels(word)}</td>
                <td>{audio(word)}</td>
                <td>{badge(word)}</td>
                <td className="adm-content-date">
                  {adminDateTime(word.updatedAt)}
                </td>
                <td>{edit(word)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol
        className="adm-record-list adm-record-list--swap"
        aria-label="Danh sách từ vựng cho màn hẹp"
      >
        {words.map((word) => (
          <li key={word.id} aria-label={`Từ ${name(word)}`}>
            <div className="adm-record-list__head">
              <div>
                <strong lang="zh-Hans">{word.hanzi}</strong>
                <span className="adm-table__sub">{word.pinyin}</span>
              </div>
              {badge(word)}
            </div>
            <dl className="adm-record-list__facts">
              <div>
                <dt>Nghĩa tiếng Việt</dt>
                <dd>{word.meaningVi ?? '—'}</dd>
              </div>
              <div>
                <dt>Nghĩa tiếng Anh</dt>
                <dd>{word.meaningEn ?? '—'}</dd>
              </div>
              <div>
                <dt>HSK</dt>
                <dd>{levels(word)}</dd>
              </div>
              <div>
                <dt>Audio</dt>
                <dd>{audio(word)}</dd>
              </div>
              <div>
                <dt>Cập nhật</dt>
                <dd>{adminDateTime(word.updatedAt)}</dd>
              </div>
            </dl>
            {edit(word)}
          </li>
        ))}
      </ol>
    </>
  );
}
