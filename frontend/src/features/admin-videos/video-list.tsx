import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  ADMIN_ACTION,
  adminDateTime,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';

import type { VideoListItem } from './video-contract';
import { withVideoPage, type VideoQuery } from './video-query';
import {
  subtitleBadge,
  VIDEO_REVIEW_STATE_LABEL,
  VIDEO_REVIEW_STATES,
  VIDEO_STATUSES,
  videoDuration,
  videoReviewBadge,
} from './video-values';

type Level = { id: number; code: string };

/** Play mark of the mockup's preview cell; an inline shape, not an external image. */
export function VideoPlayMark() {
  return (
    <span className="adm-video-thumb" aria-hidden="true">
      <svg viewBox="0 0 16 16" focusable="false">
        <path d="M5 3.5v9l7.5-4.5z" />
      </svg>
    </span>
  );
}

/** Filter bar of admin/videos.html as a server-driven GET form. */
export function VideoFilters({
  query,
  levels,
}: {
  query: VideoQuery;
  levels: Level[];
}) {
  return (
    <form
      className="adm-filters"
      method="get"
      action="/admin/videos"
      role="search"
      aria-label="Lọc video"
    >
      <input type="hidden" name="page" value="1" />
      <input type="hidden" name="limit" value={query.limit} />
      <div className="adm-search">
        <AdminIcon name="search" className="adm-icon adm-icon--sm" />
        <label className="sr-only" htmlFor="video-search">
          Tìm theo tiêu đề hoặc kênh
        </label>
        <input
          className="adm-input"
          id="video-search"
          name="search"
          type="search"
          maxLength={200}
          defaultValue={query.search ?? ''}
          placeholder="Tìm tiêu đề, kênh..."
          autoComplete="off"
        />
      </div>
      <label className="sr-only" htmlFor="video-level">
        Cấp HSK
      </label>
      <select
        className="adm-input"
        id="video-level"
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
      <label className="sr-only" htmlFor="video-status">
        Trạng thái
      </label>
      <select
        className="adm-input"
        id="video-status"
        name="status"
        defaultValue={query.status ?? ''}
      >
        <option value="">Mọi trạng thái xuất bản</option>
        {VIDEO_STATUSES.map((status) => (
          <option key={status} value={status}>
            {contentStatusLabel(status)}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="video-review">
        Trạng thái duyệt
      </label>
      <select
        className="adm-input"
        id="video-review"
        name="reviewState"
        defaultValue={query.reviewState ?? ''}
      >
        <option value="">Tất cả trạng thái</option>
        {VIDEO_REVIEW_STATES.map((state) => (
          <option key={state} value={state}>
            {VIDEO_REVIEW_STATE_LABEL[state]}
          </option>
        ))}
      </select>
      <button className="adm-btn adm-btn--primary" type="submit">
        <AdminIcon name="filter" className="adm-icon adm-icon--sm" />
        Lọc
      </button>
      <Link className="adm-btn adm-btn--ghost" href="/admin/videos">
        Xoá lọc
      </Link>
    </form>
  );
}

function levelText(levelId: number, levels: Level[]): string {
  const code = levels.find((level) => level.id === levelId)?.code;
  return code ? levelLabel(code) : '—';
}

function Subtitles({ video }: { video: VideoListItem }) {
  const badge = subtitleBadge(video);
  return (
    <span className="adm-video-subtitles">
      <span className="adm-video-nowrap">{badge.text}</span>
      <AdminBadge tone={badge.tone} label={badge.label} />
    </span>
  );
}

function Review({ video }: { video: VideoListItem }) {
  const badge = videoReviewBadge(video);
  return <AdminBadge tone={badge.tone} label={badge.label} />;
}

function EditLink({ video }: { video: VideoListItem }) {
  return (
    <Link
      className="adm-video-edit"
      href={`/admin/videos/${video.id}`}
      aria-label={`Sửa video ${video.title}`}
    >
      <AdminIcon name="pencil" className="adm-icon adm-icon--sm" />
    </Link>
  );
}

/**
 * Table of admin/videos.html (no view count, Q424; duration = subtitle
 * duration), with the record list the other admin lists use at ≤900px.
 */
export function VideoTable({
  videos,
  levels,
}: {
  videos: VideoListItem[];
  levels: Level[];
}) {
  if (videos.length === 0) {
    return (
      <div className="adm-empty" role="status">
        <AdminIcon name="search" />
        <p>Không có video nào khớp bộ lọc.</p>
        <Link
          className="adm-btn adm-btn--outline adm-btn--sm"
          href="/admin/videos"
        >
          Xoá lọc
        </Link>
      </div>
    );
  }
  return (
    <>
      <div className="adm-table-wrap adm-table-wrap--swap">
        <table className="adm-table">
          <caption className="sr-only">Danh sách video bài học</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Xem trước</span>
              </th>
              <th scope="col">Tiêu đề</th>
              <th scope="col">Kênh</th>
              <th scope="col">HSK</th>
              <th scope="col" className="adm-video-nowrap">
                Thời lượng
              </th>
              <th scope="col">Phụ đề (đã tách)</th>
              <th scope="col">Trạng thái duyệt</th>
              <th scope="col" className="adm-video-nowrap">
                Cập nhật
              </th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {videos.map((video) => (
              <tr key={video.id}>
                <td>
                  <VideoPlayMark />
                </td>
                <td>
                  <span className="adm-table__strong">{video.title}</span>
                </td>
                <td>{video.channel ?? '—'}</td>
                <td className="adm-video-nowrap">
                  {levelText(video.levelId, levels)}
                </td>
                <td className="adm-video-nowrap">
                  {videoDuration(video.subtitleDurationMs)}
                </td>
                <td>
                  <Subtitles video={video} />
                </td>
                <td>
                  <Review video={video} />
                </td>
                <td className="adm-video-nowrap">
                  {adminDateTime(video.updatedAt)}
                </td>
                <td>
                  <EditLink video={video} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol
        className="adm-record-list adm-record-list--swap"
        aria-label="Danh sách video cho màn hẹp"
      >
        {videos.map((video) => (
          <li key={video.id}>
            <div className="adm-record-list__head">
              <div>
                <strong>{video.title}</strong>
                <span className="adm-table__sub">{video.channel ?? '—'}</span>
              </div>
              <Review video={video} />
            </div>
            <dl className="adm-record-list__facts">
              <div>
                <dt>HSK</dt>
                <dd>{levelText(video.levelId, levels)}</dd>
              </div>
              <div>
                <dt>Thời lượng</dt>
                <dd className="adm-video-nowrap">
                  {videoDuration(video.subtitleDurationMs)}
                </dd>
              </div>
              <div>
                <dt>Phụ đề (đã tách)</dt>
                <dd>
                  <Subtitles video={video} />
                </dd>
              </div>
              <div>
                <dt>Cập nhật</dt>
                <dd className="adm-video-nowrap">
                  {adminDateTime(video.updatedAt)}
                </dd>
              </div>
            </dl>
            <EditLink video={video} />
          </li>
        ))}
      </ol>
    </>
  );
}

export function VideoPagination({
  query,
  total,
  totalPages,
}: {
  query: VideoQuery;
  total: number;
  totalPages: number;
}) {
  // A stale ?page past the end shows 0–0 and "Trước" goes back to the last page.
  const inRange = query.page <= totalPages;
  const from = inRange && total > 0 ? (query.page - 1) * query.limit + 1 : 0;
  const to = inRange ? Math.min(query.page * query.limit, total) : 0;
  const step = (page: number, label: string, icon: 'left' | 'right') => {
    const content = (
      <>
        {icon === 'left' ? (
          <AdminIcon name="chevron-left" className="adm-icon adm-icon--sm" />
        ) : null}
        {label}
        {icon === 'right' ? (
          <AdminIcon name="chevron-right" className="adm-icon adm-icon--sm" />
        ) : null}
      </>
    );
    return page >= 1 && page <= totalPages && page !== query.page ? (
      <Link className="adm-page-btn" href={withVideoPage(query, page)}>
        {content}
      </Link>
    ) : (
      <span
        className="adm-page-btn adm-page-btn--disabled"
        aria-disabled="true"
      >
        {content}
      </span>
    );
  };
  return (
    <nav className="adm-pagination" aria-label="Phân trang video">
      <p className="adm-pagination__info" aria-live="polite">
        Hiển thị {from} đến {to} của {total} video
      </p>
      <div className="adm-pagination__pages">
        {step(
          Math.min(query.page - 1, totalPages),
          ADMIN_ACTION.previous,
          'left',
        )}
        {step(query.page + 1, ADMIN_ACTION.next, 'right')}
      </div>
    </nav>
  );
}
