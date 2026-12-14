import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { AdminIcon } from '@/features/admin-shell/admin-icon';
import {
  adminDateTime,
  contentStatusLabel,
  levelLabel,
} from '@/features/admin-shell/admin-labels';

import type { StoryListItem } from './content-contract';
import { ReviewState } from './content-table';

/**
 * Tab Truyện của trang Nội dung (M5.4): cùng khuôn bảng/thẻ ≤900px với
 * ContentTable. Không hành động hàng loạt/nhân bản/xoá (API không có, Q91).
 */
export function StoryTable({
  stories,
  levelCodeById,
}: {
  stories: StoryListItem[];
  levelCodeById: ReadonlyMap<number, string>;
}) {
  const level = (id: number) => {
    const code = levelCodeById.get(id);
    return code ? levelLabel(code) : '—';
  };
  if (stories.length === 0) {
    return (
      <div className="adm-empty" role="status">
        <AdminIcon name="search" />
        <p>Không có truyện nào khớp bộ lọc.</p>
        <Link
          className="adm-btn adm-btn--outline adm-btn--sm"
          href="/admin/content?type=story"
        >
          Xoá lọc
        </Link>
      </div>
    );
  }
  const edit = (story: StoryListItem) => (
    <Link
      className="adm-link"
      href={`/admin/content/stories/${story.id}`}
      aria-label={`Sửa ${story.title}`}
    >
      Sửa
    </Link>
  );
  return (
    <>
      <div className="adm-table-wrap adm-table-wrap--swap">
        <table className="adm-table">
          <caption className="sr-only">
            Danh sách truyện, trang hiện tại
          </caption>
          <thead>
            <tr>
              <th scope="col">Tiêu đề</th>
              <th scope="col">Cấp độ</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Trạng thái duyệt</th>
              <th scope="col">Cập nhật gần nhất</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {stories.map((story) => (
              <tr key={story.id} aria-label={`Truyện ${story.title}`}>
                <td>
                  <span className="adm-table__strong">{story.title}</span>
                  <span className="adm-table__sub">{story.slug}</span>
                </td>
                <td>{level(story.levelId)}</td>
                <td>
                  <AdminBadge
                    status={story.status}
                    label={contentStatusLabel(story.status)}
                  />
                </td>
                <td>
                  <ReviewState latestRevision={story.latestRevision} />
                </td>
                <td className="adm-content-date">
                  {adminDateTime(story.updatedAt)}
                </td>
                <td>{edit(story)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol
        className="adm-record-list adm-record-list--swap"
        aria-label="Danh sách truyện cho màn hẹp"
      >
        {stories.map((story) => (
          <li key={story.id} aria-label={`Truyện ${story.title}`}>
            <div className="adm-record-list__head">
              <div>
                <strong>{story.title}</strong>
                <span className="adm-table__sub">{story.slug}</span>
              </div>
              <AdminBadge
                status={story.status}
                label={contentStatusLabel(story.status)}
              />
            </div>
            <dl className="adm-record-list__facts">
              <div>
                <dt>Cấp độ</dt>
                <dd>{level(story.levelId)}</dd>
              </div>
              <div>
                <dt>Trạng thái duyệt</dt>
                <dd>
                  <ReviewState latestRevision={story.latestRevision} />
                </dd>
              </div>
              <div>
                <dt>Cập nhật gần nhất</dt>
                <dd>{adminDateTime(story.updatedAt)}</dd>
              </div>
            </dl>
            {edit(story)}
          </li>
        ))}
      </ol>
    </>
  );
}
