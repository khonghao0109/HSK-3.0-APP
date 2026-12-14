import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScheduleTable } from './schedule-table';
import type { ScheduleRow } from './schedule-values';

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
  router.refresh.mockClear();
  router.replace.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

const base: ScheduleRow = {
  id: 5,
  entityType: 'story',
  entityId: 4,
  revisionId: 9,
  publishAt: '2026-12-12T03:05:00.000Z',
  status: 'pending',
  requestedById: 7,
  lastError: null,
  attempts: 0,
  updatedAt: '2026-12-11T03:00:00.000Z',
};

describe('ScheduleTable (M5.4)', () => {
  it('renders type, linked id, VN time, status, requester, error; cancel only when pending', () => {
    render(
      <ScheduleTable
        sessionAdminId={7}
        rows={[
          base,
          {
            ...base,
            id: 6,
            entityType: 'word',
            entityId: 12,
            status: 'failed',
            requestedById: 9,
            lastError: {
              status: 409,
              code: 'REVISION_NOT_LATEST',
              message: '',
            },
          },
          { ...base, id: 7, entityType: 'test', entityId: 3, status: 'done' },
          { ...base, id: 8, entityType: 'lesson', status: 'cancelled' },
        ]}
      />,
    );
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    const first = within(rows[0]!);
    expect(first.getByText('Truyện')).toBeInTheDocument();
    expect(first.getByRole('link', { name: 'Truyện #4' })).toHaveAttribute(
      'href',
      '/admin/content/stories/4',
    );
    expect(first.getByText('12/12/2026 10:05')).toBeInTheDocument();
    expect(first.getByText('Chờ')).toBeInTheDocument();
    expect(first.getByText('Bạn')).toBeInTheDocument();
    expect(
      first.getByRole('button', { name: 'Huỷ hẹn giờ Truyện #4' }),
    ).toBeInTheDocument();

    const failed = within(rows[1]!);
    expect(failed.getByRole('link', { name: 'Từ vựng #12' })).toHaveAttribute(
      'href',
      '/admin/words/12',
    );
    expect(failed.getByText('Lỗi')).toBeInTheDocument();
    expect(failed.getByText('Quản trị viên #9')).toBeInTheDocument();
    expect(
      failed.getByText('Nội dung đã có bản sửa mới hơn sau khi hẹn giờ.'),
    ).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Đã xuất bản')).toBeInTheDocument();
    expect(within(rows[2]!).getByRole('link')).toHaveAttribute(
      'href',
      '/admin/tests/3',
    );
    expect(within(rows[3]!).getByText('Đã huỷ')).toBeInTheDocument();
    for (const row of rows.slice(1)) {
      expect(within(row).queryByRole('button')).toBeNull();
    }
  });

  it('cancels a pending row after confirmation and refreshes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        success: true,
        data: { ...base, status: 'cancelled' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<ScheduleTable sessionAdminId={7} rows={[base]} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Huỷ hẹn giờ Truyện #4' }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận huỷ' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/schedules/5/cancel',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('redirects to sign-in on 401 and shows the 409 sentence', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { success: false, error: { code: 'SCHEDULE_NOT_PENDING' } },
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({ success: false }, { status: 401 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    render(<ScheduleTable sessionAdminId={7} rows={[base]} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Huỷ hẹn giờ Truyện #4' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận huỷ' }));
    expect(
      await screen.findByText(
        'Lịch này không còn ở trạng thái chờ. Hãy tải lại trang.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận huỷ' }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/login?reason=session'),
    );
  });

  it('shows the empty sentence when there are no schedules', () => {
    render(<ScheduleTable sessionAdminId={7} rows={[]} />);
    expect(screen.getByText('Chưa có lịch xuất bản nào.')).toBeInTheDocument();
  });
});
