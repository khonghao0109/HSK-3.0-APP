import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistantPanel } from './assistant-panel';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

const message = (id: number, extra: object = {}) => ({
  id,
  role: 'model',
  text: `Tin ${id}`,
  citations: [],
  incomplete: false,
  refused: false,
  outOfCurriculum: false,
  createdAt: '2026-12-08T03:05:00Z',
  feedbackRating: null,
  ...extra,
});
const page = (items: object[], nextCursor: number | null = null) =>
  Response.json({ success: true, data: { items, nextCursor } });
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([url]) => url);
const FIRST = '/api/learner/ai/conversations/5/messages?order=desc&limit=20';
const texts = () =>
  [...document.querySelectorAll('.ast-msg__text')].map((p) => p.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
});

describe('AssistantPanel', () => {
  it('shows only the head and the new-chat sentence without a conversation', () => {
    render(<AssistantPanel conversationId={null} />);
    expect(
      screen.getByRole('heading', { name: 'Trợ lý Hán Lộ' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.',
      ),
    ).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reads the newest page and shows it oldest first as plain text', async () => {
    const html = '<img src=x onerror=alert(1)>\nhai dòng';
    fetchMock.mockResolvedValueOnce(
      page([
        message(2, { text: html }),
        message(1, { role: 'user', text: 'Hỏi' }),
      ]),
    );
    const { container } = render(<AssistantPanel conversationId={5} />);
    const log = await screen.findByRole('log', {
      name: 'Cuộc trò chuyện với trợ lý',
    });
    await within(log).findByText('Hỏi');
    expect(urls()).toEqual([FIRST]);
    expect(texts()).toEqual(['Hỏi', html]);
    expect(container.querySelectorAll('img')).toHaveLength(2);
    expect(log.querySelector('img:not(.ast-msg__avatar)')).toBeNull();
    expect(within(log).getByText('10:05')).toHaveTextContent('10:05Đã gửi');
    expect(
      screen.getByRole('link', { name: 'Quay lại danh sách hội thoại' }),
    ).toHaveAttribute('href', '/learn/assistant');
    expect(
      screen.queryByRole('button', { name: 'Xem tin nhắn cũ hơn' }),
    ).toBeNull();
  });

  it('marks out-of-curriculum, interrupted answers and lists labelled sources', async () => {
    fetchMock.mockResolvedValueOnce(
      page([
        message(1, {
          outOfCurriculum: true,
          incomplete: true,
          citations: [
            { type: 'word', label: 'https://evil.example', wordId: 7 },
            { type: 'grammar', label: 'Câu chữ 把', code: 'G/1' },
            { type: 'lesson', label: '', lessonId: 3 },
          ],
        }),
      ]),
    );
    render(<AssistantPanel conversationId={5} />);
    expect(await screen.findByText('Ngoài giáo trình')).toBeVisible();
    expect(
      screen.getByText(
        'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.',
      ),
    ).toBeVisible();
    const sources = screen.getByRole('list', { name: 'Nguồn bài học' });
    expect(within(sources).getAllByRole('listitem')).toHaveLength(2);
    expect(within(sources).getByRole('link')).toHaveAttribute(
      'href',
      '/learn/dictionary/7',
    );
    expect(within(sources).getByText('Câu chữ 把').closest('a')).toBeNull();
  });

  it('prepends older messages once, dedupes them and keeps the scroll position', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.querySelectorAll('.ast-msg').length * 100;
      },
    });
    fetchMock.mockResolvedValueOnce(page([message(4), message(3)], 3));
    let finish: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<AssistantPanel conversationId={5} />);
    const older = await screen.findByRole('button', {
      name: 'Xem tin nhắn cũ hơn',
    });
    const log = screen.getByRole('log');
    Object.defineProperty(log, 'scrollTop', { value: 30, writable: true });
    fireEvent.click(older);
    fireEvent.click(older);
    finish(page([message(3), message(2), message(1)]));
    await screen.findByText('Tin 1');
    expect(urls()).toEqual([FIRST, `${FIRST}&cursor=3`]);
    expect(texts()).toEqual(['Tin 1', 'Tin 2', 'Tin 3', 'Tin 4']);
    expect(log.scrollTop).toBe(230);
  });

  it('keeps the messages when older ones fail and retries', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(4)], 4))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(page([message(3)]));
    render(<AssistantPanel conversationId={5} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xem tin nhắn cũ hơn' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
    );
    expect(texts()).toEqual(['Tin 4']);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Tin 3');
    expect(urls()[2]).toBe(`${FIRST}&cursor=4`);
  });

  it('starts fresh when the conversation id changes', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(1)]))
      .mockResolvedValueOnce(page([message(9)]));
    const { rerender } = render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    rerender(<AssistantPanel conversationId={6} />);
    await screen.findByText('Tin 9');
    expect(urls()[1]).toBe(
      '/api/learner/ai/conversations/6/messages?order=desc&limit=20',
    );
    expect(texts()).toEqual(['Tin 9']);
  });

  it('says the conversation is gone on a 404', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'AI_CONVERSATION_NOT_FOUND' } },
        { status: 404 },
      ),
    );
    render(<AssistantPanel conversationId={5} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cuộc trò chuyện này không còn nữa.',
    );
    expect(screen.queryByRole('log')).toBeNull();
  });
});
