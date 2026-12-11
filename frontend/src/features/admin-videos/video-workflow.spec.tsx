import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { refresh, replace } = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, replace }) }));

import { VideoWorkflow } from './video-workflow';

const revision = {
  id: 7,
  revision: 2,
  authorId: 1,
  createdAt: '2026-12-11T01:00:00.000Z',
  reviews: [] as Array<{ decision: string; createdAt: string }>,
};
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const ok = () =>
  new Response(JSON.stringify({ success: true, data: { idempotent: false } }));

describe('VideoWorkflow', () => {
  it('reviews the latest revision and blocks publishing until it is approved', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(ok());
    render(
      <VideoWorkflow
        videoId={41}
        status="draft"
        publishedAt={null}
        latestRevision={revision}
        sessionAdminId={1}
      />,
    );
    expect(screen.getByRole('button', { name: 'Xuất bản' })).toBeDisabled();
    expect(screen.getByText('Bản sửa mới nhất đang chờ duyệt.')).toBeVisible();
    expect(screen.getByRole('note')).toHaveTextContent(
      'Bạn là người viết bản sửa này.',
    );
    await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Vui lòng chọn quyết định đánh giá.',
    );
    await user.click(screen.getByRole('radio', { name: 'Yêu cầu sửa' }));
    await user.type(screen.getByLabelText('Ghi chú đánh giá'), 'Sửa dòng 2');
    await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/videos/41/revisions/7/reviews',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          decision: 'changes_requested',
          note: 'Sửa dòng 2',
        }),
      }),
    );
  });

  it('publishes an approved revision, then says it is live', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(ok());
    const approved = {
      ...revision,
      reviews: [
        { decision: 'approved', createdAt: '2026-12-11T02:00:00.000Z' },
      ],
    };
    const { rerender } = render(
      <VideoWorkflow
        videoId={41}
        status="draft"
        publishedAt={null}
        latestRevision={approved}
        sessionAdminId={2}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Xuất bản' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/videos/41/revisions/7/publish',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    rerender(
      <VideoWorkflow
        videoId={41}
        status="published"
        publishedAt="2026-12-11T03:00:00.000Z"
        latestRevision={approved}
        sessionAdminId={2}
      />,
    );
    expect(screen.getByRole('button', { name: 'Xuất bản' })).toBeDisabled();
    expect(
      screen.getByText('Bản sửa mới nhất đã được xuất bản.'),
    ).toBeVisible();
  });

  it('archives only after the inline confirmation and maps a 409 code', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, error: { code: 'CONTENT_ARCHIVED' } }),
        { status: 409 },
      ),
    );
    render(
      <VideoWorkflow
        videoId={41}
        status="draft"
        publishedAt={null}
        latestRevision={null}
        sessionAdminId={2}
      />,
    );
    expect(screen.getByText('Chưa có bản sửa nào để xuất bản.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lưu trữ' }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Video đã lưu trữ — không thể thay đổi.',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/videos/41/archive',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
