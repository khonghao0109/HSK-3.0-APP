import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import {
  adminDateTime,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import {
  loadAdminLevels,
  loadLessonOptions,
  loadSessionAdminId,
  loadStory,
} from '@/features/content/content-service';
import { parseRouteId } from '@/features/content/content-values';
import { ContentWorkflow } from '@/features/content/content-workflow';
import { RevisionHistory } from '@/features/content/revision-history';
import { StoryForm } from '@/features/content/story-form';
import {
  storyHanziCount,
  storyInitialFrom,
} from '@/features/content/story-values';
import { loadContentSchedule } from '@/features/schedules/schedules-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../../admin-content-editor.css';
import '../../../admin-stories.css';
import '../../../admin-levels.css';
import '../../../admin-schedules.css';

export const metadata: Metadata = { title: 'Soạn truyện' };

export default async function StoryDetailPage({
  params,
}: {
  params: Promise<{ storyId: string }>;
}) {
  const storyId = parseRouteId((await params).storyId);
  if (storyId === null) notFound();

  let detail;
  let levels;
  let lessons;
  let sessionAdminId;
  let schedules;
  try {
    [detail, levels, sessionAdminId, schedules] = await Promise.all([
      loadStory(storyId),
      loadAdminLevels(),
      loadSessionAdminId(),
      loadContentSchedule('story', storyId),
    ]);
    lessons = await loadLessonOptions(levels.map((level) => level.id));
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    throw error;
  }

  const { story, revisions } = detail;
  // Backend trả revisions desc: phần tử đầu là bản sửa mới nhất (prefill R1).
  const latestRevision = revisions[0] ?? null;
  const initial =
    (latestRevision && storyInitialFrom(latestRevision.snapshot)) ??
    storyInitialFrom(story);
  if (!initial) throw new Error('Story content has an unknown shape.');
  const levelCode = levels.find((level) => level.id === initial.levelId)?.code;
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/content">Nội dung</Link>
        <span aria-hidden="true">/</span>
        <Link href="/admin/content?type=story">Truyện</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{story.title}</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Soạn truyện</h1>
          <p>
            Truyện đọc hiểu {levelCode ? levelLabel(levelCode) : '—'} ·{' '}
            {initial.blocks.length} đoạn · cập nhật{' '}
            {adminDateTime(story.updatedAt)}
          </p>
        </div>
      </header>
      <div className="adm-detail-grid">
        <StoryForm
          mode="edit"
          storyId={story.id}
          levels={levels.map(({ id, code }) => ({ id, code }))}
          lessons={lessons}
          initial={initial}
          archived={story.status === 'archived'}
        />
        <div className="adm-story-aside">
          <section
            className="adm-card adm-panel"
            aria-labelledby="story-state-title"
          >
            <div className="adm-panel__head adm-panel__head--row">
              <h2 className="adm-panel__title" id="story-state-title">
                Trạng thái
              </h2>
              <AdminBadge
                status={story.status}
                label={contentStatusLabel(story.status)}
              />
            </div>
            <dl className="adm-facts adm-facts--two-col">
              <div>
                <dt>Số đoạn</dt>
                <dd>{initial.blocks.length}</dd>
              </div>
              <div>
                <dt>Số chữ Hán</dt>
                <dd>{storyHanziCount(initial.blocks)}</dd>
              </div>
              <div>
                <dt>Phiên bản</dt>
                <dd>{latestRevision ? `v${latestRevision.revision}` : '—'}</dd>
              </div>
              <div>
                <dt>Cập nhật</dt>
                <dd>{adminDateTime(story.updatedAt)}</dd>
              </div>
            </dl>
          </section>
          <section
            className="adm-card adm-panel"
            aria-labelledby="story-workflow-title"
          >
            <div className="adm-panel__head">
              <h2 className="adm-panel__title" id="story-workflow-title">
                Quy trình xuất bản
              </h2>
            </div>
            <ContentWorkflow
              entity="stories"
              entityId={story.id}
              status={story.status}
              publishedAt={story.publishedAt}
              publishedById={story.publishedById}
              latestRevision={latestRevision}
              live={story}
              snapshot={latestRevision?.snapshot ?? null}
              sessionAdminId={sessionAdminId}
              schedule={
                schedules ? { entityType: 'story', rows: schedules } : undefined
              }
            />
          </section>
          <RevisionHistory
            revisions={revisions}
            sessionAdminId={sessionAdminId}
          />
        </div>
      </div>
    </div>
  );
}
