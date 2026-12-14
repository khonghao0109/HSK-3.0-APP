import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import {
  adminDateTime,
  contentStatusLabel,
} from '@/features/admin-shell/admin-labels';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import {
  loadAdminLevels,
  loadSessionAdminId,
  loadWord,
} from '@/features/content/content-service';
import { parseRouteId } from '@/features/content/content-values';
import { ContentWorkflow } from '@/features/content/content-workflow';
import { RevisionHistory } from '@/features/content/revision-history';
import { WordForm } from '@/features/content/word-form';
import { wordFormInitial } from '@/features/content/word-values';
import { loadContentSchedule } from '@/features/schedules/schedules-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-content-editor.css';
import '../../admin-stories.css';
import '../../admin-words.css';
import '../../admin-levels.css';
import '../../admin-schedules.css';

export const metadata: Metadata = { title: 'Sửa từ' };

export default async function WordDetailPage({
  params,
}: {
  params: Promise<{ wordId: string }>;
}) {
  const wordId = parseRouteId((await params).wordId);
  if (wordId === null) notFound();

  let detail;
  let levels;
  let sessionAdminId;
  let schedules;
  try {
    [detail, levels, sessionAdminId, schedules] = await Promise.all([
      loadWord(wordId),
      loadAdminLevels(),
      loadSessionAdminId(),
      loadContentSchedule('word', wordId),
    ]);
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

  const { word, revisions, currentSnapshot } = detail;
  const latestRevision = revisions[0] ?? null;
  const initial = wordFormInitial(detail);
  if (!initial) throw new Error('Word snapshot has an unknown shape.');
  const sourceMeanings = detail.meanings.flatMap(({ source, ...m }) =>
    source === null ? [] : [{ ...m, source }],
  );
  const sourceLevels = detail.levels.flatMap(({ source, ...l }) =>
    source === null ? [] : [{ ...l, source }],
  );
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/words">Từ vựng</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" lang="zh-Hans">
          {word.hanzi}
        </span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Sửa từ</h1>
          <p>
            <span lang="zh-Hans">{word.hanzi}</span> · {word.pinyin} · cập nhật{' '}
            {adminDateTime(word.updatedAt)}
          </p>
        </div>
        <AdminBadge
          status={word.status}
          label={contentStatusLabel(word.status)}
        />
      </header>
      <div className="adm-detail-grid">
        <WordForm
          mode="edit"
          wordId={word.id}
          levels={levels.map(({ id, code }) => ({ id, code }))}
          initial={initial}
          sourceMeanings={sourceMeanings}
          sourceLevels={sourceLevels}
          archived={word.status === 'archived'}
        />
        <div className="adm-story-aside">
          <section
            className="adm-card adm-panel"
            aria-labelledby="word-workflow-title"
          >
            <div className="adm-panel__head">
              <h2 className="adm-panel__title" id="word-workflow-title">
                Quy trình xuất bản
              </h2>
            </div>
            <ContentWorkflow
              entity="words"
              entityId={word.id}
              status={word.status}
              publishedAt={word.publishedAt}
              publishedById={word.publishedById}
              latestRevision={latestRevision}
              live={currentSnapshot}
              snapshot={latestRevision?.snapshot ?? null}
              sessionAdminId={sessionAdminId}
              schedule={
                schedules ? { entityType: 'word', rows: schedules } : undefined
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
