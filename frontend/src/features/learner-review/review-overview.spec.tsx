import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReviewOverviewView } from './review-overview';
import type { ReviewOverview } from './review-overview-model';
import type { ReviewCall } from './review-transport';

const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const calendar = Array.from({ length: 30 }, (_, i) => ({
  date: `2026-11-${String(i + 1).padStart(2, '0')}`,
  reviewed: i + 1 === 12 ? 15 : i + 1 === 3 ? 45 : 0,
}));

const overview: ReviewOverview = {
  timezone: 'Asia/Ho_Chi_Minh',
  dueToday: 20,
  upcoming: { days3: 4, days7: 9, days14: 15 },
  retention7d: 87,
  calendar,
  recentSessions: [
    {
      sessionId: 41,
      completedAt: '2026-11-12T08:12:00.000Z',
      reviewedCount: 20,
      retentionPercent: 85,
    },
    {
      sessionId: 40,
      completedAt: '2026-11-11T08:12:00.000Z',
      reviewedCount: 3,
      retentionPercent: null,
    },
  ],
};

function transport(result: ReviewCall<ReviewOverview>) {
  return {
    current: vi.fn(),
    create: vi.fn(),
    grade: vi.fn(),
    complete: vi.fn(),
    overview: vi.fn().mockResolvedValue(result),
  };
}

const view = (t: ReturnType<typeof transport>) =>
  render(<ReviewOverviewView transport={t as never} />);

afterEach(() => {
  router.replace.mockReset();
});

describe('ReviewOverviewView (M3.3b, Q270)', () => {
  it('shows due today with Ôn ngay links to the session', async () => {
    view(transport({ ok: true, data: overview }));
    const due = await screen.findByRole('link', {
      name: 'Đến hạn hôm nay: 20 thẻ. Bắt đầu ôn',
    });
    expect(due).toHaveAttribute('href', '/learn/review/session');
    expect(
      screen.getByRole('link', { name: /Bắt đầu ôn ngay/ }),
    ).toHaveAttribute('href', '/learn/review/session');
  });

  it('links Sổ lỗi, as the app does (M3.6)', async () => {
    view(transport({ ok: true, data: overview }));
    expect(await screen.findByRole('link', { name: 'Sổ lỗi' })).toHaveAttribute(
      'href',
      '/learn/review/mistakes',
    );
  });

  it('shows the 7-day retention, the 3/7/14-day split and no streak (Q269)', async () => {
    view(transport({ ok: true, data: overview }));
    expect(
      await screen.findByLabelText('Tỷ lệ ghi nhớ 87 phần trăm'),
    ).toBeInTheDocument();
    const split = screen
      .getByRole('heading', { name: 'Sắp đến hạn' })
      .closest('section') as HTMLElement;
    expect(within(split).getByText('3 ngày tới').nextSibling).toHaveTextContent(
      '4 thẻ',
    );
    expect(within(split).getByText('7 ngày tới').nextSibling).toHaveTextContent(
      '9 thẻ',
    );
    expect(
      within(split).getByText('14 ngày tới').nextSibling,
    ).toHaveTextContent('15 thẻ');
    expect(screen.queryByText(/Chuỗi ngày/)).not.toBeInTheDocument();
    // Unslop L7 K2: each stat says what it counts against; the month calendar
    // is the screen's chart, so no retention ring and no decorative icons.
    expect(screen.getByText('Thêm 4 thẻ trong 3 ngày tới')).toBeInTheDocument();
    expect(
      screen.getByText('Lượt nhớ đúng trong 7 ngày qua'),
    ).toBeInTheDocument();
    expect(document.querySelector('.rvo-ring, .rvo-stat__ico')).toBeNull();
  });

  it('draws the month calendar shaded by reviewed cards', async () => {
    view(transport({ ok: true, data: overview }));
    const table = await screen.findByRole('table', {
      name: 'Số thẻ đã ôn theo ngày, Tháng 11, 2026',
    });
    expect(
      within(table).getByText('12 tháng 11: ôn 11–20 thẻ'),
    ).toBeInTheDocument();
    expect(
      within(table).getByText('12 tháng 11: ôn 11–20 thẻ').closest('td'),
    ).toHaveAttribute('data-l', '2');
    expect(
      within(table).getByText('3 tháng 11: ôn trên 40 thẻ').closest('td'),
    ).toHaveAttribute('data-l', '5');
    expect(
      within(table).getByText('1 tháng 11: không ôn').closest('td'),
    ).not.toHaveAttribute('data-l');
    expect(screen.queryByRole('button', { name: 'Tháng trước' })).toBeNull();
  });

  it('lists the recent sessions without a Xem tất cả link', async () => {
    view(transport({ ok: true, data: overview }));
    const table = await screen.findByRole('table', { name: 'Lịch sử ôn tập' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('20 thẻ');
    expect(rows[0]).toHaveTextContent('85%');
    expect(rows[1]).toHaveTextContent('—');
    expect(screen.queryByText('Xem tất cả')).not.toBeInTheDocument();
  });

  it('formats session dates in the learner timezone, not the browser one (Q276)', async () => {
    // 03:00 UTC on 12/11 is still 11/11 in New York; the test browser runs in UTC+7.
    view(
      transport({
        ok: true,
        data: {
          ...overview,
          timezone: 'America/New_York',
          recentSessions: [
            {
              sessionId: 9,
              completedAt: '2026-11-12T03:00:00.000Z',
              reviewedCount: 5,
              retentionPercent: 80,
            },
          ],
        },
      }),
    );
    const table = await screen.findByRole('table', { name: 'Lịch sử ôn tập' });
    const row = within(table).getAllByRole('row')[1];
    expect(row).toHaveTextContent('11/11/2026');
    expect(row).not.toHaveTextContent('12/11/2026');
  });

  it('disables Ôn ngay and says why when nothing is due, — without retention', async () => {
    view(
      transport({
        ok: true,
        data: {
          ...overview,
          dueToday: 0,
          retention7d: null,
          recentSessions: [],
        },
      }),
    );
    expect(await screen.findAllByText('Không có thẻ đến hạn')).not.toHaveLength(
      0,
    );
    expect(
      screen.queryByRole('link', { name: /Bắt đầu ôn/ }),
    ).not.toBeInTheDocument();
    for (const button of screen.getAllByRole('button', {
      name: /Ôn ngay|Bắt đầu ôn ngay/,
    })) {
      expect(button).toBeDisabled();
    }
    expect(
      screen.getByLabelText('Tỷ lệ ghi nhớ: chưa có dữ liệu'),
    ).toHaveTextContent('—');
    expect(
      screen.getByText('Chưa có phiên ôn nào trong 30 ngày qua.'),
    ).toBeInTheDocument();
  });

  it('shows the shared loading state while the overview loads (UI-UP 2b1)', () => {
    const t = transport({ ok: true, data: overview });
    t.overview.mockReturnValue(new Promise(() => undefined));
    const { container } = view(t);
    const status = screen.getByRole('status');
    expect(status).toHaveClass('state-loading');
    expect(status).toHaveTextContent('Đang tải lịch ôn tập');
    // aria-busy would keep the status region silent (state.tsx).
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(
      container.querySelectorAll('.state-loading .skeleton'),
    ).not.toHaveLength(0);
  });

  it('shows the Q436 load error and the offline sentence (UI-UP 2b1)', async () => {
    view(transport({ ok: false, status: 503, code: null }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('state');
    expect(alert).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );

    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    view(transport({ ok: false, status: 0, code: null }));
    expect(
      await screen.findByText(
        'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
      ),
    ).toBeInTheDocument();
    online.mockRestore();
  });

  it('keeps focus in the page while Thử lại reloads it (UI-UP 2b2)', async () => {
    const t = transport({ ok: false, status: 503, code: null });
    t.overview.mockResolvedValueOnce({ ok: false, status: 503, code: null });
    t.overview.mockResolvedValueOnce({ ok: true, data: overview });
    view(t);
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    retry.focus();
    fireEvent.click(retry);
    const main = screen.getByRole('main');
    expect(document.activeElement).toBe(main);
    await screen.findByLabelText('Tỷ lệ ghi nhớ 87 phần trăm');
    expect(document.activeElement).toBe(main);
  });

  it('retries after a failure and sends an unauthorised learner to sign-in', async () => {
    const t = transport({ ok: false, status: 503, code: null });
    view(t);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(t.overview).toHaveBeenCalledTimes(2);

    view(transport({ ok: false, status: 401, code: null }));
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/sign-in'),
    );
  });
});
