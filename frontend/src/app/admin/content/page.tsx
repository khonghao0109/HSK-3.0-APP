import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { ContentFilters } from '@/features/content/content-filters';
import {
  parseContentQuery,
  serializeContentQuery,
  serializeStoryQuery,
  type ContentQuery,
} from '@/features/content/content-query';
import {
  loadAdminLevels,
  loadLessons,
  loadLevels,
  loadStories,
} from '@/features/content/content-service';
import {
  ContentPagination,
  ContentTable,
} from '@/features/content/content-table';
import { StoryTable } from '@/features/content/story-table';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-content-list.css';
import '../admin-users.css';

export const metadata: Metadata = { title: 'Nội dung' };

export default async function ContentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseContentQuery(await searchParams);
  try {
    return query.type === 'story'
      ? await storiesTab(query)
      : await lessonsTab(query);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
}

/** M5.4: tab Bài học | Truyện, trạng thái chọn nằm trên URL (mẫu uo-tabs). */
function ContentTabs({ story }: { story: boolean }) {
  return (
    <nav className="uo-tabs" aria-label="Loại nội dung">
      <Link
        className="uo-tab"
        href="/admin/content"
        aria-current={story ? undefined : 'page'}
      >
        Bài học
      </Link>
      <Link
        className="uo-tab"
        href="/admin/content?type=story"
        aria-current={story ? 'page' : undefined}
      >
        Truyện
      </Link>
    </nav>
  );
}

async function storiesTab(query: ContentQuery) {
  const [levels, list] = await Promise.all([
    loadAdminLevels(),
    loadStories(serializeStoryQuery(query)),
  ]);
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Nội dung</h1>
          <p>
            Quản lý truyện đọc hiểu: tạo mới, theo dõi trạng thái duyệt và xuất
            bản.
          </p>
        </div>
        <div className="adm-page-head__actions">
          <Link
            className="adm-btn adm-btn--primary"
            href="/admin/content/stories/new"
          >
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Tạo truyện
          </Link>
        </div>
      </header>
      <ContentTabs story />
      <ContentFilters query={query} levels={levels} />
      <div className="adm-card adm-card--clip">
        <StoryTable
          stories={list.data}
          levelCodeById={new Map(levels.map((l) => [l.id, l.code]))}
        />
        <ContentPagination
          query={query}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
          label="Phân trang truyện"
        />
      </div>
    </div>
  );
}

async function lessonsTab(query: ContentQuery) {
  const [levels, list] = await Promise.all([
    loadLevels(),
    loadLessons(serializeContentQuery(query)),
  ]);
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Nội dung</h1>
          <p>
            Quản lý bài học: tạo mới, theo dõi trạng thái duyệt và xuất bản.
          </p>
        </div>
        <div className="adm-page-head__actions">
          <Link
            className="adm-btn adm-btn--primary"
            href="/admin/content/lessons/new"
          >
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Tạo bài học
          </Link>
        </div>
      </header>
      <ContentTabs story={false} />
      <ContentFilters query={query} levels={levels} />
      <div className="adm-card adm-card--clip">
        <ContentTable lessons={list.data} levels={levels} />
        <ContentPagination
          query={query}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
        />
      </div>
    </div>
  );
}
