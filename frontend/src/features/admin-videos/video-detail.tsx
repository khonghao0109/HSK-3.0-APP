import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { adminDateTime, levelLabel } from '@/features/admin-shell/admin-labels';

import type { VideoListItem, VideoWord } from './video-contract';
import { videoDuration, videoReviewBadge } from './video-values';

/** Facts of the "Trạng thái" card of admin/video-editor.html (duration = subtitles, Q424). */
export function VideoStatusCard({
  video,
  children,
}: {
  video: VideoListItem;
  children?: React.ReactNode;
}) {
  const badge = videoReviewBadge(video);
  return (
    <section
      className="adm-card adm-panel"
      aria-labelledby="video-status-title"
    >
      <div className="adm-panel__head">
        <h2 className="adm-panel__title" id="video-status-title">
          Trạng thái
        </h2>
        <AdminBadge tone={badge.tone} label={badge.label} />
      </div>
      <dl className="adm-facts">
        <div>
          <dt>Thời lượng</dt>
          <dd className="adm-video-nowrap">
            {videoDuration(video.subtitleDurationMs)}
          </dd>
        </div>
        <div>
          <dt>Dòng phụ đề</dt>
          <dd>{video.lineCount}</dd>
        </div>
        <div>
          <dt>Từ đã tách</dt>
          <dd>{video.wordCount}</dd>
        </div>
        <div>
          <dt>Cập nhật</dt>
          <dd className="adm-video-nowrap">{adminDateTime(video.updatedAt)}</dd>
        </div>
      </dl>
      {children}
    </section>
  );
}

/** "N từ · X từ đã gắn nghĩa, Y từ chờ gắn." of the mockup's word card. */
export function wordSummary(words: ReadonlyArray<{ status: string }>): string {
  const linked = words.filter((word) => word.status === 'linked').length;
  return `${words.length} từ · ${linked} từ đã gắn nghĩa, ${words.length - linked} từ chờ gắn.`;
}

/** Word table of the mockup's "Từ đã tách" card; `action` adds a per-row control (B3). */
export function VideoWordTable({
  words,
  action,
}: {
  words: ReadonlyArray<
    Pick<VideoWord, 'hanzi' | 'pinyin' | 'meaningVi' | 'levelCode' | 'status'>
  >;
  action?: (hanzi: string) => React.ReactNode;
}) {
  if (words.length === 0)
    return <p className="adm-muted">Chưa có từ nào được tách.</p>;
  return (
    <div className="adm-table-wrap adm-video-words">
      <table className="adm-table">
        <caption className="sr-only">Từ đã tách từ phụ đề video</caption>
        <thead>
          <tr>
            <th scope="col">Chữ Hán</th>
            <th scope="col">Pinyin</th>
            <th scope="col">Nghĩa</th>
            <th scope="col">Gắn cấp</th>
            <th scope="col">Trạng thái</th>
            {action ? <th scope="col">Thao tác</th> : null}
          </tr>
        </thead>
        <tbody>
          {words.map((word) => (
            <tr key={word.hanzi}>
              <td
                className="adm-table__strong adm-video-cn"
                lang="zh-Hans"
                data-label="Chữ Hán"
              >
                {word.hanzi}
              </td>
              <td data-label="Pinyin">{word.pinyin ?? '—'}</td>
              <td data-label="Nghĩa">{word.meaningVi ?? '—'}</td>
              <td className="adm-video-nowrap" data-label="Gắn cấp">
                {word.levelCode ? levelLabel(word.levelCode) : '—'}
              </td>
              <td data-label="Trạng thái">
                {word.status === 'linked' ? (
                  <AdminBadge tone="ok" label="Đã gắn" />
                ) : (
                  <AdminBadge tone="draft" label="Chờ gắn" />
                )}
              </td>
              {action ? (
                <td data-label="Thao tác">{action(word.hanzi)}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
