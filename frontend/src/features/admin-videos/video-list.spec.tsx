import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { VideoListItem } from './video-contract';
import { VideoFilters, VideoPagination, VideoTable } from './video-list';
import { parseVideoQuery } from './video-query';

const levels = [
  { id: 3, code: 'HSK3' },
  { id: 9, code: 'HSK7_9' },
];

const videoFixture: VideoListItem = {
  id: 7,
  levelId: 3,
  youtubeVideoId: 'dQw4w9WgXcQ',
  title: 'Hội thoại đặt phòng khách sạn',
  channel: 'Hán Lộ Studio',
  description: null,
  orderIndex: 1,
  status: 'draft',
  createdById: 1,
  updatedById: 1,
  publishedById: null,
  publishedAt: null,
  deletedAt: null,
  createdAt: '2026-10-19T08:00:00.000Z',
  updatedAt: '2026-10-19T08:10:00.000Z',
  lineCount: 28,
  completeLineCount: 18,
  subtitleDurationMs: 138_000,
  wordCount: 24,
  linkedWordCount: 18,
  reviewState: 'pending',
};

describe('VideoTable', () => {
  it('renders the mockup columns without a view count (Q424)', () => {
    render(<VideoTable videos={[videoFixture]} levels={levels} />);
    const table = screen.getByRole('table', {
      name: 'Danh sách video bài học',
    });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual([
      'Xem trước',
      'Tiêu đề',
      'Kênh',
      'HSK',
      'Thời lượng',
      'Phụ đề (đã tách)',
      'Trạng thái duyệt',
      'Cập nhật',
      'Thao tác',
    ]);
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(row).toHaveTextContent('Hội thoại đặt phòng khách sạn');
    expect(row).toHaveTextContent('HSK 3');
    expect(row).toHaveTextContent('02:18');
    expect(row).toHaveTextContent('18/28 dòng');
    expect(row).toHaveTextContent('Đang tách');
    expect(row).toHaveTextContent('Chờ duyệt');
    expect(row).toHaveTextContent('19/10/2026 15:10');
    expect(row).not.toHaveTextContent(/lượt xem/iu);
    expect(
      within(row).getByRole('link', {
        name: 'Sửa video Hội thoại đặt phòng khách sạn',
      }),
    ).toHaveAttribute('href', '/admin/videos/7');
  });

  it('shows an empty state with a link that clears the filters', () => {
    render(<VideoTable videos={[]} levels={levels} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Không có video nào khớp bộ lọc.',
    );
    expect(screen.getByRole('link', { name: 'Xoá lọc' })).toHaveAttribute(
      'href',
      '/admin/videos',
    );
  });
});

describe('VideoFilters and VideoPagination', () => {
  it('keeps the current filters and lists level and review options', () => {
    render(
      <VideoFilters
        query={parseVideoQuery({ levelId: '9', reviewState: 'approved' })}
        levels={levels}
      />,
    );
    expect(screen.getByRole('search', { name: 'Lọc video' })).toBeVisible();
    expect(screen.getByLabelText('Cấp HSK')).toHaveValue('9');
    expect(
      within(screen.getByLabelText('Cấp HSK')).getByRole('option', {
        name: 'HSK 7–9',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Trạng thái duyệt')).toHaveValue('approved');
    expect(screen.getByLabelText('Tìm theo tiêu đề hoặc kênh')).toHaveAttribute(
      'placeholder',
      'Tìm tiêu đề, kênh...',
    );
  });

  it('sends a page past the end back to the last page', () => {
    render(
      <VideoPagination
        query={parseVideoQuery({ page: '99' })}
        total={5}
        totalPages={1}
      />,
    );
    expect(screen.getByText('Hiển thị 0 đến 0 của 5 video')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Trước' })).toHaveAttribute(
      'href',
      '?page=1&limit=20',
    );
  });

  it('counts the page and links to the neighbours', () => {
    render(
      <VideoPagination
        query={parseVideoQuery({ page: '2', limit: '20' })}
        total={42}
        totalPages={3}
      />,
    );
    expect(screen.getByText('Hiển thị 21 đến 40 của 42 video')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Trước' })).toHaveAttribute(
      'href',
      '?page=1&limit=20',
    );
    expect(screen.getByRole('link', { name: 'Sau' })).toHaveAttribute(
      'href',
      '?page=3&limit=20',
    );
  });
});
