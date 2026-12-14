import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { contentStatuses } from '@/features/content/content-contract';
import { loadAdminLevels, loadWords } from '@/features/content/content-service';
import { ContentPagination } from '@/features/content/content-table';
import {
  parseWordQuery,
  serializeWordQuery,
  wordPageHref,
} from '@/features/content/word-query';
import { WordTable } from '@/features/content/word-table';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-content-list.css';
import '../admin-users.css';

export const metadata: Metadata = { title: 'Từ vựng' };

/**
 * Màn Từ vựng (M5.4) theo vocabulary.html. Q460: nghĩa không có trạng thái,
 * duyệt nghĩa theo lô ở /admin/meanings (M1.2a); bộ lọc "Trạng thái nghĩa" của mẫu thành
 * "Nghĩa tiếng Việt" có/chưa có (`hasMeaningVi`).
 */
export default async function WordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseWordQuery(await searchParams);
  let levels;
  let list;
  try {
    [levels, list] = await Promise.all([
      loadAdminLevels(),
      loadWords(serializeWordQuery(query)),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Từ vựng</h1>
          <p>
            Kho từ HSK 1–9: thêm, sửa nghĩa và cấp, duyệt rồi xuất bản từng từ.
          </p>
        </div>
        <div className="adm-page-head__actions">
          {/* M1.2a (Q460): nghĩa duyệt theo lô ở màn riêng (vocabulary.html). */}
          <Link className="adm-btn adm-btn--outline" href="/admin/meanings">
            <AdminIcon name="check" className="adm-icon adm-icon--sm" />
            Duyệt nghĩa theo lô
          </Link>
          <Link className="adm-btn adm-btn--primary" href="/admin/words/new">
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Thêm từ
          </Link>
        </div>
      </header>
      <form
        className="adm-filters"
        method="get"
        action="/admin/words"
        role="search"
        aria-label="Lọc từ vựng"
      >
        <input type="hidden" name="page" value="1" />
        <input type="hidden" name="limit" value={query.limit} />
        <div className="adm-search">
          <AdminIcon name="search" className="adm-icon adm-icon--sm" />
          <label className="sr-only" htmlFor="word-search">
            Tìm theo chữ Hán, pinyin hoặc nghĩa
          </label>
          <input
            className="adm-input"
            id="word-search"
            name="q"
            type="search"
            maxLength={64}
            defaultValue={query.q ?? ''}
            placeholder="Tìm chữ Hán, pinyin hoặc nghĩa..."
            autoComplete="off"
          />
        </div>
        <label className="sr-only" htmlFor="word-level">
          Cấp HSK
        </label>
        <select
          className="adm-input"
          id="word-level"
          name="levelId"
          defaultValue={query.levelId ?? ''}
        >
          <option value="">Tất cả cấp</option>
          {levels.map((level) => (
            <option key={level.id} value={level.id}>
              {levelLabel(level.code)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="word-status">
          Trạng thái
        </label>
        <select
          className="adm-input"
          id="word-status"
          name="status"
          defaultValue={query.status ?? ''}
        >
          <option value="">Tất cả trạng thái</option>
          {contentStatuses.map((status) => (
            <option key={status} value={status}>
              {contentStatusLabel(status)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="word-meaning-vi">
          Nghĩa tiếng Việt
        </label>
        <select
          className="adm-input"
          id="word-meaning-vi"
          name="hasMeaningVi"
          defaultValue={query.hasMeaningVi ?? ''}
        >
          <option value="">Tất cả nghĩa tiếng Việt</option>
          <option value="true">Có nghĩa tiếng Việt</option>
          <option value="false">Chưa có nghĩa tiếng Việt</option>
        </select>
        <button className="adm-btn adm-btn--primary" type="submit">
          Lọc
        </button>
        <Link className="adm-btn adm-btn--ghost" href="/admin/words">
          Xoá lọc
        </Link>
      </form>
      <div className="adm-card adm-card--clip">
        <WordTable words={list.data} />
        <ContentPagination
          query={query}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
          label="Phân trang từ vựng"
          pageHref={(page) => wordPageHref(query, page)}
        />
      </div>
    </div>
  );
}
