import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiFeedbackItem, AiFeedbackPage } from './admin-ai-values';
import { AiFeedbackList } from './ai-feedback-list';

const router = { push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const BASE = '/api/admin/ai/feedback';

function item(id: number, patch: Partial<AiFeedbackItem> = {}): AiFeedbackItem {
  return {
    id,
    rating: 'report',
    reason: `lý do ${id}`,
    note: `ghi chú ${id}`,
    questionText: `câu hỏi ${id}`,
    answerText: `câu trả lời ${id}`,
    createdAt: '2026-12-09T03:00:00.000Z',
    ...patch,
  };
}
function ok(page: AiFeedbackPage) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: page }),
  };
}
function fail(status: number) {
  return {
    ok: false,
    status,
    json: async () => ({ success: false, error: {} }),
  };
}
function deferred() {
  let resolve: (value: unknown) => void = () => undefined;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const fetchMock = vi.fn();
const urls = () => fetchMock.mock.calls.map((call) => call[0] as string);
const table = () =>
  screen.getByRole('table', { name: 'Danh sách phản hồi AI' });
/** Body rows of the wide table, as the text of their first and fourth cells. */
function questions(): string[] {
  return within(table())
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[3]?.textContent ?? '');
}
const filter = (name: string) =>
  within(
    screen.getByRole('group', { name: 'Lọc theo loại phản hồi' }),
  ).getByRole('button', { name });

beforeEach(() => {
  router.push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AiFeedbackList — filter', () => {
  it('opens on "Báo cáo": requests rating=report and shows the skeleton first', async () => {
    const first = deferred();
    fetchMock.mockReturnValueOnce(first.promise);
    render(<AiFeedbackList />);

    expect(urls()).toEqual([`${BASE}?rating=report`]);
    expect(filter('Báo cáo')).toHaveAttribute('aria-pressed', 'true');
    expect(filter('Tất cả')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Đang tải nội dung')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();

    first.resolve(ok({ items: [item(5), item(4)], nextCursor: null }));
    await waitFor(() =>
      expect(questions()).toEqual(['câu hỏi 5', 'câu hỏi 4']),
    );
    expect(screen.queryByText('Đang tải nội dung')).toBeNull();
  });

  it('shows the six columns, the rating label, the time and "—" for empty cells', async () => {
    fetchMock.mockResolvedValue(
      ok({ items: [item(5, { reason: null, note: null })], nextCursor: null }),
    );
    render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 5']));
    expect(
      within(table())
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Loại',
      'Lý do',
      'Ghi chú',
      'Câu hỏi',
      'Câu trả lời',
      'Thời gian',
    ]);
    const cells = within(within(table()).getAllByRole('row')[1] as HTMLElement)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual([
      'Báo cáo',
      '—',
      '—',
      'câu hỏi 5',
      'câu trả lời 5',
      '09/12/2026 10:00',
    ]);
  });

  it('changing the filter requests it; "Tất cả" sends no rating', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5)], nextCursor: null }))
      .mockResolvedValueOnce(
        ok({ items: [item(8, { rating: 'helpful' })], nextCursor: null }),
      )
      .mockResolvedValueOnce(
        ok({ items: [item(9, { rating: 'unclear' })], nextCursor: null }),
      )
      .mockResolvedValueOnce(
        ok({ items: [item(9), item(8)], nextCursor: null }),
      );
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 5']));

    await user.click(filter('Hữu ích'));
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 8']));
    expect(filter('Hữu ích')).toHaveAttribute('aria-pressed', 'true');
    expect(filter('Báo cáo')).toHaveAttribute('aria-pressed', 'false');
    expect(within(table()).getByText('Hữu ích')).toBeInTheDocument();

    await user.click(filter('Chưa rõ'));
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 9']));

    await user.click(filter('Tất cả'));
    await waitFor(() =>
      expect(questions()).toEqual(['câu hỏi 9', 'câu hỏi 8']),
    );
    expect(urls()).toEqual([
      `${BASE}?rating=report`,
      `${BASE}?rating=helpful`,
      `${BASE}?rating=unclear`,
      BASE,
    ]);
  });

  it('ignores the stale answer when the filter changes while a page is loading', async () => {
    const slow = deferred();
    fetchMock
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(
        ok({ items: [item(8, { rating: 'helpful' })], nextCursor: null }),
      );
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await user.click(filter('Hữu ích'));
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 8']));

    slow.resolve(ok({ items: [item(5), item(4)], nextCursor: 4 }));
    await new Promise((done) => setTimeout(done, 0));
    expect(questions()).toEqual(['câu hỏi 8']);
    expect(screen.queryByRole('button', { name: 'Tải thêm' })).toBeNull();
  });
});

describe('AiFeedbackList — "Tải thêm"', () => {
  it('appends the next page by keyboard, announces it and stops at nextCursor null', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5), item(4)], nextCursor: 4 }))
      .mockResolvedValueOnce(ok({ items: [item(3), item(2)], nextCursor: 2 }))
      .mockResolvedValueOnce(ok({ items: [item(1)], nextCursor: null }));
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toHaveLength(2));

    screen.getByRole('button', { name: 'Tải thêm' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(questions()).toHaveLength(4));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã tải thêm 2 phản hồi.',
    );

    await user.keyboard('{Enter}');
    await waitFor(() => expect(questions()).toHaveLength(5));
    expect(questions()).toEqual([
      'câu hỏi 5',
      'câu hỏi 4',
      'câu hỏi 3',
      'câu hỏi 2',
      'câu hỏi 1',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã tải thêm 1 phản hồi.',
    );
    expect(screen.queryByRole('button', { name: 'Tải thêm' })).toBeNull();
    expect(urls()).toEqual([
      `${BASE}?rating=report`,
      `${BASE}?rating=report&cursor=4`,
      `${BASE}?rating=report&cursor=2`,
    ]);
  });

  it('shows "Đang tải…" on the disabled button while the page loads', async () => {
    const slow = deferred();
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5)], nextCursor: 5 }))
      .mockReturnValueOnce(slow.promise);
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await user.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    expect(screen.getByRole('button', { name: 'Đang tải…' })).toBeDisabled();
    expect(questions()).toEqual(['câu hỏi 5']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('two clicks on "Tải thêm" send one request for that cursor', async () => {
    const slow = deferred();
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5)], nextCursor: 5 }))
      .mockReturnValueOnce(slow.promise);
    render(<AiFeedbackList />);
    const more = await screen.findByRole('button', { name: 'Tải thêm' });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(urls()).toEqual([
      `${BASE}?rating=report`,
      `${BASE}?rating=report&cursor=5`,
    ]);
  });

  it('never shows a row twice when a page repeats one', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5), item(4)], nextCursor: 4 }))
      .mockResolvedValueOnce(
        ok({ items: [item(4), item(3)], nextCursor: null }),
      );
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await user.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    await waitFor(() =>
      expect(questions()).toEqual(['câu hỏi 5', 'câu hỏi 4', 'câu hỏi 3']),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã tải thêm 1 phản hồi.',
    );
  });

  it('a filter change during "Tải thêm" drops the late page', async () => {
    const slow = deferred();
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5)], nextCursor: 5 }))
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(
        ok({ items: [item(8, { rating: 'helpful' })], nextCursor: null }),
      );
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await user.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    await user.click(filter('Hữu ích'));
    await waitFor(() => expect(questions()).toEqual(['câu hỏi 8']));
    slow.resolve(ok({ items: [item(4)], nextCursor: 4 }));
    await new Promise((done) => setTimeout(done, 0));
    expect(questions()).toEqual(['câu hỏi 8']);
    expect(screen.queryByRole('button', { name: 'Tải thêm' })).toBeNull();
  });

  it('a failed "Tải thêm" keeps the rows; "Thử lại" asks for the same cursor', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ items: [item(5)], nextCursor: 5 }))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(ok({ items: [item(4)], nextCursor: null }));
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await user.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    expect(
      await screen.findByText('Không tải được phản hồi. Thử lại sau.'),
    ).toBeInTheDocument();
    expect(questions()).toEqual(['câu hỏi 5']);
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() =>
      expect(questions()).toEqual(['câu hỏi 5', 'câu hỏi 4']),
    );
    expect(urls()[2]).toBe(`${BASE}?rating=report&cursor=5`);
  });
});

describe('AiFeedbackList — learner and model text', () => {
  it('renders markup in a question as literal text and creates no element', async () => {
    const xss = '<img src=x onerror=alert(1)>';
    fetchMock.mockResolvedValue(
      ok({
        items: [
          item(5, {
            questionText: xss,
            answerText: '<b>đậm</b>',
            note: '<script>x</script>',
          }),
        ],
        nextCursor: null,
      }),
    );
    const { container } = render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toEqual([xss]));
    expect(within(table()).getByText('<b>đậm</b>')).toBeInTheDocument();
    expect(within(table()).getByText('<script>x</script>')).toBeInTheDocument();
    expect(container.querySelector('img, b, script')).toBeNull();
  });

  it('collapses a long text; "Xem thêm" / "Thu gọn" work by keyboard', async () => {
    const long = `${'长'.repeat(160)}${'尾'.repeat(40)}`;
    fetchMock.mockResolvedValue(
      ok({ items: [item(5, { questionText: long })], nextCursor: null }),
    );
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toHaveLength(1));
    const cell = within(
      within(table()).getAllByRole('row')[1] as HTMLElement,
    ).getAllByRole('cell')[3] as HTMLElement;
    const more = within(cell).getByRole('button', { name: 'Xem thêm' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(cell).toHaveTextContent(`${'长'.repeat(160)}…`);
    expect(cell).not.toHaveTextContent('尾');
    // Short texts of the same row have no button.
    expect(within(table()).getAllByRole('button')).toHaveLength(1);

    more.focus();
    await user.keyboard('{Enter}');
    const less = within(cell).getByRole('button', { name: 'Thu gọn' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    expect(less).toHaveFocus();
    expect(cell).toHaveTextContent(long);

    await user.keyboard(' ');
    expect(
      within(cell).getByRole('button', { name: 'Xem thêm' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(cell).not.toHaveTextContent('尾');
  });

  it('cuts a long text on a character, never inside a surrogate pair', async () => {
    const head = `${'甲'.repeat(159)}😀`;
    fetchMock.mockResolvedValue(
      ok({
        items: [item(5, { questionText: `${head}${'尾'.repeat(10)}` })],
        nextCursor: null,
      }),
    );
    render(<AiFeedbackList />);
    await waitFor(() => expect(questions()).toHaveLength(1));
    expect(questions()[0]).toBe(`${head}… Xem thêm`);
  });
});

describe('AiFeedbackList — empty and error states', () => {
  it('empty under a filter, then empty under "Tất cả"', async () => {
    fetchMock.mockResolvedValue(ok({ items: [], nextCursor: null }));
    const user = userEvent.setup();
    render(<AiFeedbackList />);
    expect(
      await screen.findByText('Không có phản hồi nào khớp bộ lọc.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await user.click(filter('Tất cả'));
    expect(
      await screen.findByText('Chưa có phản hồi nào.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Không có phản hồi nào khớp bộ lọc.')).toBeNull();
  });

  it.each([500, 403, 0])(
    'first page failing with %i: error, no rows, "Thử lại" reloads',
    async (status) => {
      if (status === 0)
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      else fetchMock.mockResolvedValueOnce(fail(status));
      fetchMock.mockResolvedValueOnce(
        ok({ items: [item(5)], nextCursor: null }),
      );
      const user = userEvent.setup();
      render(<AiFeedbackList />);
      expect(
        await screen.findByText('Không tải được phản hồi. Thử lại sau.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('table')).toBeNull();
      expect(
        screen.queryByText('Không có phản hồi nào khớp bộ lọc.'),
      ).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Thử lại' }));
      await waitFor(() => expect(questions()).toEqual(['câu hỏi 5']));
      expect(urls()).toEqual([
        `${BASE}?rating=report`,
        `${BASE}?rating=report`,
      ]);
      expect(
        screen.queryByText('Không tải được phản hồi. Thử lại sau.'),
      ).toBeNull();
    },
  );

  it('401: goes to the login page', async () => {
    fetchMock.mockResolvedValue(fail(401));
    render(<AiFeedbackList />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/login'));
  });
});
