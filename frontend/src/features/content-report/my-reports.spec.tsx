import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { MyReports } from './my-reports';
import { MY_REPORTS_COPY, type MyReport, REPORT_COPY } from './report-values';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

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

const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status }),
  );
const report = (id: number, data: Partial<MyReport> = {}): MyReport => ({
  id,
  targetLabel: `Nội dung ${id}`,
  category: 'wrong_meaning',
  description: null,
  status: 'new',
  reply: null,
  createdAt: '2026-12-01T03:30:00.000Z',
  closedAt: null,
  updatedAt: '2026-12-02T03:30:00.000Z',
  canAppeal: false,
  appeal: null,
  ...data,
});
const CLOSED = report(5, {
  status: 'rejected',
  reply: 'Nghĩa này đúng.',
  closedAt: '2026-12-02T03:30:00.000Z',
  canAppeal: true,
});
const APPEALED: MyReport = {
  ...CLOSED,
  canAppeal: false,
  appeal: {
    reason: 'Từ điển khác ghi khác',
    status: 'new',
    reply: null,
    createdAt: '2026-12-03T03:30:00.000Z',
    closedAt: null,
  },
};
const show = (items: MyReport[], total = items.length) =>
  render(
    <LearnerToastProvider>
      <MyReports initial={{ items, total }} />
    </LearnerToastProvider>,
  );

describe('MyReports (Q519)', () => {
  it('says when nothing was sent', () => {
    show([]);
    expect(screen.getByText(MY_REPORTS_COPY.empty)).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it.each([
    ['new', 'Đã nhận'],
    ['in_progress', 'Đang xử lý'],
    ['resolved', 'Đã giải quyết'],
    ['rejected', 'Không phải lỗi'],
  ] as const)('%s reads "%s"', (status, label) => {
    show([report(1, { status })]);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('shows the answer and, while it is open, the appeal', () => {
    show([CLOSED, report(4)]);
    const [closed, open] = screen.getAllByRole('listitem');
    expect(closed).toHaveTextContent('Báo lỗi nội dung - Nội dung 5');
    expect(closed).toHaveTextContent('#5 · Sai nghĩa / dịch sai');
    expect(closed).toHaveTextContent('Cập nhật: 02/12/2026 10:30');
    expect(closed).toHaveTextContent('Trả lời: Nghĩa này đúng.');
    expect(
      within(closed!).getByRole('button', { name: 'Gửi khiếu nại #5' }),
    ).toBeInTheDocument();
    expect(within(open!).queryByRole('button')).toBeNull();
  });

  it('past 30 days says so instead of the button', () => {
    show([{ ...CLOSED, canAppeal: false }]);
    expect(screen.getByText(MY_REPORTS_COPY.expired)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('the status of an appealed report is the one of its appeal', () => {
    show([
      {
        ...APPEALED,
        appeal: {
          ...APPEALED.appeal!,
          status: 'resolved',
          reply: 'Bạn đúng, đã sửa.',
          closedAt: '2026-12-04T03:30:00.000Z',
        },
      },
    ]);
    expect(screen.getByText('Đã giải quyết')).toBeInTheDocument();
    expect(
      screen.getByText(/Trả lời khiếu nại/u).parentElement,
    ).toHaveTextContent('Trả lời khiếu nại: Bạn đúng, đã sửa.');
    expect(screen.queryByText(MY_REPORTS_COPY.expired)).toBeNull();
  });

  it('sends an appeal with its reason', async () => {
    answer(201, { success: true, data: APPEALED });
    show([CLOSED]);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại #5' }));
    const dialog = screen.getByRole('dialog', { name: 'Gửi khiếu nại' });
    const send = within(dialog).getByRole('button', { name: 'Gửi khiếu nại' });
    fireEvent.click(send);
    const reason = screen.getByLabelText('Lý do khiếu nại');
    expect(reason).toBeInvalid();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(reason, { target: { value: 'Từ điển khác ghi khác' } });
    fireEvent.click(send);
    await screen.findByText(MY_REPORTS_COPY.appealSent);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/content-reports/5/appeal',
      expect.objectContaining({
        body: JSON.stringify({ reason: 'Từ điển khác ghi khác' }),
      }),
    );
    // The dialog closes in an effect after the notice shows; on a busy
    // machine that effect may not have run yet, so wait for it.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Đã nhận')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('list')).toHaveFocus();
  });

  it.each([
    [409, 'CONTENT_REPORT_APPEAL_EXPIRED', MY_REPORTS_COPY.expired],
    [409, 'CONTENT_REPORT_ALREADY_APPEALED', MY_REPORTS_COPY.alreadyAppealed],
    [503, undefined, REPORT_COPY.failed],
  ])('%i %s keeps the reason and explains', async (status, code, text) => {
    answer(status, { error: { code } });
    show([CLOSED]);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại #5' }));
    const reason = screen.getByLabelText('Lý do khiếu nại');
    fireEvent.change(reason, { target: { value: 'lý do' } });
    fireEvent.submit(reason.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(reason).toHaveValue('lý do');
  });

  it('an appeal cancelled on the way keeps the one opened after it', async () => {
    let finish: (response: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    show([CLOSED, { ...CLOSED, id: 4 }]);
    const write = (text: string) =>
      fireEvent.change(screen.getByLabelText('Lý do khiếu nại'), {
        target: { value: text },
      });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại #5' }));
    write('lý do 5');
    fireEvent.submit(screen.getByLabelText('Lý do khiếu nại').closest('form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại #4' }));
    write('lý do 4');
    finish(Response.json({ data: APPEALED }));
    expect(
      await screen.findByText(MY_REPORTS_COPY.appealSent),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Lý do khiếu nại')).toHaveValue('lý do 4');
    expect(
      screen.queryByRole('button', { name: 'Gửi khiếu nại #5' }),
    ).toBeNull();
  });

  it('reaches the last page when a new report moved the pages', async () => {
    show(
      Array.from({ length: 10 }, (_, index) => report(20 - index)),
      20,
    );
    const page = (...ids: number[]) =>
      answer(200, { data: { items: ids.map((id) => report(id)), total: 21 } });
    const more = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }));
    // Report 21 was sent elsewhere: page 2 now starts with a row on screen.
    page(11, 10, 9, 8, 7, 6, 5, 4, 3, 2);
    more();
    await screen.findByText(/Nội dung 2$/u);
    page(1);
    more();
    await screen.findByText(/Nội dung 1$/u);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/content-reports?page=3',
      { cache: 'no-store' },
    );
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
  });

  it('loads the next page, keeps the rows on failure and drops repeats', async () => {
    const first = Array.from({ length: 10 }, (_, index) => report(20 - index));
    show(first, 12);
    const more = screen.getByRole('button', { name: 'Xem thêm' });
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    fireEvent.click(more);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      MY_REPORTS_COPY.moreFailed,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(10);

    answer(200, {
      success: true,
      data: { items: [report(11), report(10), report(9)], total: 12 },
    });
    fireEvent.click(more);
    expect(await screen.findByText(/Nội dung 9$/u)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/content-reports?page=2',
      { cache: 'no-store' },
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
  });
});
