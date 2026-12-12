import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { videoEditorInitial } from '@/features/admin-videos/video-contract';
import { VideoStatusCard } from '@/features/admin-videos/video-detail';
import { VideoEditor } from '@/features/admin-videos/video-editor';
import { toEditorLine } from '@/features/admin-videos/video-editor-values';
import { loadVideo } from '@/features/admin-videos/video-service';
import { VideoWorkflow } from '@/features/admin-videos/video-workflow';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import {
  loadLevels,
  loadSessionAdminId,
} from '@/features/content/content-service';
import { parseRouteId } from '@/features/content/content-values';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-videos.css';

export const metadata: Metadata = { title: 'Soạn video' };

export default async function VideoEditorPage({
  params,
}: {
  params: Promise<{ videoId: string }>;
}) {
  const videoId = parseRouteId((await params).videoId);
  if (videoId === null) notFound();
  let result;
  try {
    result = await Promise.all([
      loadVideo(videoId),
      loadLevels(),
      loadSessionAdminId(),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    throw error;
  }
  const [detail, levels, sessionAdminId] = result;
  const { video } = detail;
  const initial = videoEditorInitial(detail);
  const archived = video.status === 'archived';
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/videos">Video</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{video.title}</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Soạn video</h1>
          <p>Nhập phụ đề, tách từ và gắn cấp HSK trước khi gửi duyệt.</p>
        </div>
        <div className="adm-page-head__actions">
          <a
            className="adm-btn adm-btn--outline"
            href={initial.metadata.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Xem trước
            <span className="sr-only"> (mở YouTube trong thẻ mới)</span>
          </a>
          <button
            className="adm-btn adm-btn--primary"
            type="submit"
            form="video-editor-form"
            disabled={archived}
          >
            Gửi duyệt
          </button>
        </div>
      </header>
      <VideoEditor
        videoId={video.id}
        latestRevisionId={detail.revisions[0]?.id ?? 0}
        levels={levels}
        archived={archived}
        initial={{ ...initial, lines: initial.lines.map(toEditorLine) }}
        aside={
          <>
            <VideoStatusCard video={video} />
            <section
              className="adm-card adm-panel"
              aria-labelledby="video-workflow-title"
            >
              <h2 className="adm-panel__title" id="video-workflow-title">
                Quy trình xuất bản
              </h2>
              <VideoWorkflow
                videoId={video.id}
                status={video.status}
                publishedAt={video.publishedAt}
                latestRevision={detail.revisions[0] ?? null}
                sessionAdminId={sessionAdminId}
              />
            </section>
          </>
        }
      />
    </div>
  );
}
