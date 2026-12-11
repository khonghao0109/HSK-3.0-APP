import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  VideoFilters,
  VideoPagination,
  VideoTable,
} from '@/features/admin-videos/video-list';
import {
  parseVideoQuery,
  serializeVideoQuery,
} from '@/features/admin-videos/video-query';
import { loadVideos } from '@/features/admin-videos/video-service';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadLevels } from '@/features/content/content-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-videos.css';

export const metadata: Metadata = { title: 'Video' };

export default async function VideosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseVideoQuery(await searchParams);
  let result;
  try {
    result = await Promise.all([
      loadLevels(),
      loadVideos(serializeVideoQuery(query)),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // The backend's per-request 403 is authoritative over a stale layout check.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  const [levels, list] = result;
  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Video</h1>
          <p>
            Video bài học kèm phụ đề đã tách từ và gắn cấp HSK, duyệt trước khi
            xuất bản.
          </p>
        </div>
        <div className="adm-page-head__actions">
          <Link className="adm-btn adm-btn--primary" href="/admin/videos/new">
            <AdminIcon name="plus" className="adm-icon adm-icon--sm" />
            Thêm video
          </Link>
        </div>
      </header>
      <VideoFilters query={query} levels={levels} />
      <div className="adm-card adm-card--clip">
        <VideoTable videos={list.data} levels={levels} />
        <VideoPagination
          query={query}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
        />
      </div>
    </div>
  );
}
