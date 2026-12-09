import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AI_CREATED } from './ai-values';
import { AssistantList } from './assistant-list';

const replace = vi.fn();
let pathname = '/learn/assistant';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace }),
}));

const now = new Date().toISOString();
const row = (id: number, extra: object = {}) => ({
  id,
  kind: 'assistant',
  createdAt: now,
  title: `Hỏi ${id}`,
  preview: `Đáp ${id}`,
  ...extra,
});
const page = (items: object[], nextCursor: number | null = null) =>
  Response.json({ success: true, data: { items, nextCursor } });
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([url]) => url);

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
  pathname = '/learn/assistant';
  vi.stubGlobal('fetch', fetchMock);
});

describe('AssistantList', () => {
  it('shows rows as plain text with fallbacks, kind chips and the current row', async () => {
    const html = '<img src=x onerror=alert(1)>';
    pathname = '/learn/assistant/2';
    fetchMock.mockResolvedValueOnce(
      page([
        row(1, { title: html, preview: html, kind: 'roleplay' }),
        row(2, { title: null, preview: null, kind: 'coach' }),
        row(3, { kind: 'explain' }),
      ]),
    );
    const { container } = render(<AssistantList />);
    const list = await screen.findByRole('list');
    expect(urls()).toEqual(['/api/learner/ai/conversations?limit=20']);
    expect(
      screen.getByRole('heading', { name: 'Hội thoại của bạn' }),
    ).toBeVisible();
    expect(screen.getByText('Hôm nay')).toBeVisible();
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/learn/assistant/1',
      '/learn/assistant/2',
      '/learn/assistant/3',
    ]);
    expect(links[0]).toHaveTextContent(`${html}Nhập vai`);
    expect(container.querySelector('img')).toBeNull();
    expect(links[1]).toHaveTextContent(
      /^Cuộc trò chuyện mớiNhận xét\d\d:\d\d$/u,
    );
    expect(links[1]).toHaveAttribute('aria-current', 'true');
    expect(links[2]).toHaveTextContent('Hỏi AI');
    expect(links.filter((a) => a.hasAttribute('aria-current'))).toHaveLength(1);
    expect(
      screen.getByRole('link', { name: 'Cuộc trò chuyện mới' }),
    ).toHaveAttribute('href', '/learn/assistant/new');
  });

  it('loads the next page by cursor once on a double click and drops repeated ids', async () => {
    fetchMock.mockResolvedValueOnce(page([row(9), row(8)], 8));
    let finish: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<AssistantList />);
    const more = await screen.findByRole('button', {
      name: 'Xem thêm cuộc trò chuyện',
    });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(more).toBeDisabled();
    finish(page([row(8), row(7)]));
    await screen.findByText('Hỏi 7');
    expect(urls()).toEqual([
      '/api/learner/ai/conversations?limit=20',
      '/api/learner/ai/conversations?limit=20&cursor=8',
    ]);
    expect(
      within(screen.getByRole('list'))
        .getAllByRole('link')
        .map((a) => a.textContent?.slice(0, 5)),
    ).toEqual(['Hỏi 9', 'Hỏi 8', 'Hỏi 7']);
    expect(
      screen.queryByRole('button', { name: 'Xem thêm cuộc trò chuyện' }),
    ).toBeNull();
  });

  it('keeps the rows when the next page fails and retries it', async () => {
    fetchMock
      .mockResolvedValueOnce(page([row(9)], 9))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(page([row(5)]));
    render(<AssistantList />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xem thêm cuộc trò chuyện' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
    );
    expect(screen.getByText('Hỏi 9')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Hỏi 5');
    expect(urls()[2]).toBe('/api/learner/ai/conversations?limit=20&cursor=9');
  });

  it('shows the empty state with a first-question link', async () => {
    fetchMock.mockResolvedValueOnce(page([]));
    render(<AssistantList />);
    expect(
      await screen.findByText('Chưa có cuộc trò chuyện nào'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Đặt câu hỏi đầu tiên' }),
    ).toHaveAttribute('href', '/learn/assistant/new');
  });

  it('does not read the list again when a conversation beyond page 1 is opened', async () => {
    fetchMock.mockResolvedValueOnce(page([row(2)], 2));
    pathname = '/learn/assistant/2';
    const { rerender } = render(<AssistantList />);
    await screen.findByText('Hỏi 2');
    pathname = '/learn/assistant/1';
    rerender(<AssistantList />);
    await act(async () => undefined);
    expect(urls()).toHaveLength(1);
  });

  it('puts a conversation created here on top and keeps the rows read with Xem thêm', async () => {
    fetchMock
      .mockResolvedValueOnce(page([row(2)], 2))
      .mockResolvedValueOnce(page([row(1)]))
      .mockResolvedValueOnce(page([row(41), row(2)], 2));
    render(<AssistantList />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xem thêm cuộc trò chuyện' }),
    );
    await screen.findByText('Hỏi 1');
    act(() => {
      window.dispatchEvent(new CustomEvent(AI_CREATED, { detail: 41 }));
    });
    await screen.findByText('Hỏi 41');
    expect(urls()[2]).toBe('/api/learner/ai/conversations?limit=20');
    expect(
      within(screen.getByRole('list'))
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      '/learn/assistant/41',
      '/learn/assistant/2',
      '/learn/assistant/1',
    ]);
  });

  it('shows the load error for a failed first read and reads again on Thử lại', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ success: false }, { status: 503 }))
      .mockResolvedValueOnce(page([row(4)]));
    render(<AssistantList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Hỏi 4')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends a 401 to sign-in', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 401 }));
    render(<AssistantList />);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
