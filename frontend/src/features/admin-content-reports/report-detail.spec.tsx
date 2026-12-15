import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN_REPORTS_COPY as COPY,
  type AdminReportAppeal,
  type AdminReportDetail,
  type AdminReportItem,
} from './admin-reports-values';
import { ReportDetail } from './report-detail';
import { ReportQueue } from './report-queue';

const router = { refresh: vi.fn(), push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
});

const item = (data: Partial<AdminReportItem> = {}): AdminReportItem => ({
  id: 8,
  description: 'nghĩa đúng phải là "mượn"',
  contentVersion: 2,
  status: 'new',
  outcome: null,
  reply: null,
  createdAt: '2026-12-14T03:00:00.000Z',
  closedAt: null,
  handledBy: null,
  firstResponseDueAt: '2026-12-16T17:00:00.000Z',
  resolveDueAt: '2026-12-28T17:00:00.000Z',
  overdue: false,
  appeal: null,
  ...data,
});
const CLOSED = item({
  status: 'rejected',
  outcome: 'not_an_error',
  reply: 'Đúng rồi.',
  closedAt: '2026-12-15T03:00:00.000Z',
  handledBy: { id: 1, name: 'Admin A' },
});
const appeal = (data: Partial<AdminReportAppeal> = {}): AdminReportAppeal => ({
  ...item(),
  reason: 'Vẫn sai',
  sameReviewer: null,
  ...data,
});

const show = (reports: AdminReportItem[], sessionAdminId = 1) => {
  const detail: AdminReportDetail = {
    targetType: 'word',
    targetId: 7,
    targetLabel: '借',
    category: 'wrong_meaning',
    priority: 'normal',
    reporterCount: reports.length,
    reports,
  };
  return render(
    <ReportDetail
      reportId={8}
      detail={detail}
      sessionAdminId={sessionAdminId}
    />,
  );
};
const press = (name: string, at: HTMLElement = document.body) =>
  fireEvent.click(within(at).getByRole('button', { name }));
const ok = () => fetchMock.mockResolvedValueOnce(Response.json({}));

describe('ReportDetail (Q519)', () => {
  it('opens the content in the CMS and claims the row', async () => {
    ok();
    show([item()]);
    expect(screen.getByRole('link', { name: 'Mở nội dung' })).toHaveAttribute(
      'href',
      '/admin/words/7',
    );
    press('Nhận xử lý');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/content-reports/8/status',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ status: 'in_progress' }),
      }),
    );
  });

  it('a claimed row has no claim button; a closed one has no action', () => {
    const { unmount } = show([item({ status: 'in_progress' })]);
    expect(screen.queryByRole('button', { name: 'Nhận xử lý' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Giải quyết' })).toBeVisible();
    unmount();
    show([CLOSED]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a rejection needs an answer and offers only its outcomes', async () => {
    ok();
    show([item()]);
    press('Từ chối');
    const dialog = screen.getByRole('dialog', { name: 'Từ chối báo lỗi' });
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Không phải lỗi', 'Không tìm thấy lỗi']);
    const reply = within(dialog).getByLabelText(COPY.reply);
    expect(reply).toHaveAccessibleDescription(COPY.rejectHint);
    press('Từ chối', dialog);
    expect(reply).toBeInvalid();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(reply, { target: { value: 'Nghĩa này đúng.' } });
    press('Từ chối', dialog);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'rejected',
        outcome: 'not_an_error',
        reply: 'Nghĩa này đúng.',
      }),
    );
  });

  it('a failure keeps the dialog and the answer', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'CONTENT_REPORT_STATE_CONFLICT' } },
        { status: 409 },
      ),
    );
    show([item()]);
    press('Giải quyết');
    const dialog = screen.getByRole('dialog', { name: 'Giải quyết báo lỗi' });
    const reply = within(dialog).getByLabelText(/^Trả lời người học/u);
    fireEvent.change(reply, { target: { value: 'Đã sửa.' } });
    press('Giải quyết', dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      COPY.conflict,
    );
    expect(reply).toHaveValue('Đã sửa.');
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('an appeal has its own actions', async () => {
    ok();
    show([{ ...CLOSED, appeal: appeal() }], 2);
    const section = screen.getByRole('region', { name: 'Khiếu nại #8' });
    expect(section).toHaveTextContent('Vẫn sai');
    expect(section).not.toHaveTextContent(COPY.youReviewed);
    press('Nhận xử lý', section);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/admin/content-reports/8/appeal/status',
    );
  });

  it('says when the same admin reviews again', () => {
    const { unmount } = show([{ ...CLOSED, appeal: appeal() }], 1);
    expect(screen.getByText(COPY.youReviewed)).toBeInTheDocument();
    unmount();
    show(
      [
        {
          ...CLOSED,
          appeal: appeal({
            status: 'in_progress',
            handledBy: { id: 1, name: 'Admin A' },
            sameReviewer: true,
          }),
        },
      ],
      2,
    );
    expect(screen.getByText(COPY.sameReviewer)).toBeInTheDocument();
  });
});

describe('ReportQueue', () => {
  it('shows reporters, lateness and appeals', () => {
    render(
      <ReportQueue
        rows={[
          {
            kind: 'appeal',
            reportId: 8,
            targetType: 'question',
            targetId: 7,
            targetLabel: '他___学生。',
            category: 'wrong_answer',
            priority: 'high',
            status: 'new',
            reporterCount: 3,
            createdAt: '2026-12-14T03:00:00.000Z',
            dueAt: '2026-12-16T17:00:00.000Z',
            overdue: true,
          },
        ]}
      />,
    );
    const row = screen.getAllByRole('row')[1]!;
    expect(row).toHaveTextContent('Câu hỏi · Khiếu nại');
    expect(row).toHaveTextContent('Đáp án saiƯu tiên cao');
    expect(row).toHaveTextContent('MớiQuá hạn');
    expect(within(row).getByRole('cell', { name: '3' })).toBeInTheDocument();
    expect(within(row).getByRole('link')).toHaveAttribute(
      'href',
      '/admin/content-reports/8',
    );
  });

  it('says when nothing matches', () => {
    render(<ReportQueue rows={[]} />);
    expect(screen.getByText(COPY.empty)).toBeInTheDocument();
  });
});
