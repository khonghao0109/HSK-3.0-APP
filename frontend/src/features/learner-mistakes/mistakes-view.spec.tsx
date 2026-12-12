import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MistakesView } from './mistakes-view';
import type { MistakeItem, MistakeSummary } from './mistakes-values';

const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

function item(id: number, extra: Partial<MistakeItem> = {}): MistakeItem {
  return {
    source: 'lesson',
    id,
    type: 'fill_blank',
    skill: null,
    preview: `我昨天在＿＿买了${String(id)}。`,
    wrongCount: 3,
    lastWrongAt: '2026-10-18T08:00:00.000Z',
    fixed: false,
    levelCode: 'HSK3',
    lesson: { id: 7, title: 'Mua sắm', orderIndex: 4 },
    test: null,
    ai: { attemptId: 913, questionKey: null },
    ...extra,
  };
}

const summary: MistakeSummary = {
  total: 2,
  lessons: [{ id: 7, title: 'Mua sắm', orderIndex: 4, count: 2 }],
  levels: [{ levelCode: 'HSK3', count: 2 }],
};
const emptySummary: MistakeSummary = { total: 0, lessons: [], levels: [] };

type Reply = { status?: number; body: unknown };

function respond(routes: (url: string) => Reply) {
  const fetchMock = vi.fn((url: string) => {
    const reply = routes(url);
    return Promise.resolve(
      Response.json(reply.body, { status: reply.status ?? 200 }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function page(items: MistakeItem[], current = 1, totalPages = 1) {
  return {
    success: true,
    data: items,
    meta: { page: current, limit: 20, total: items.length, totalPages },
  };
}

describe('Sổ lỗi list (M3.6 Pha 2a)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('shows the counter, the start button, chips and rows with the mockup label', async () => {
    respond((url) =>
      url.includes('/summary')
        ? { body: { success: true, data: summary } }
        : { body: page([item(42), item(43, { wrongCount: 1 })]) },
    );
    render(<MistakesView />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải sổ lỗi');

    const row = await screen.findByRole('link', {
      name: 'Ôn câu sai: 我昨天在＿＿买了42。 Bài 4 · Mua sắm, ngày 18/10/2026, sai 3 lần',
    });
    expect(row).toHaveAttribute(
      'href',
      '/learn/review/mistakes/session?start=42',
    );
    expect(screen.getByText('Sai 1 lần')).toHaveClass('mk-badge--neutral');
    expect(screen.getByText('Sai 3 lần')).toHaveClass('mk-badge--danger');
    expect(screen.getByText('2 câu sai')).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Ôn lại câu sai' })[0],
    ).toHaveAttribute('href', '/learn/review/mistakes/session');
    const chips = screen.getByRole('group', {
      name: 'Lọc câu sai theo bài hoặc cấp',
    });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Tất cả', 'Bài 4 · Mua sắm', 'HSK 3']);
  });

  it('refetches the list for a chip and keeps the filter in the session link', async () => {
    const fetchMock = respond((url) =>
      url.includes('/summary')
        ? { body: { success: true, data: summary } }
        : { body: page([item(42)]) },
    );
    render(<MistakesView />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Bài 4 · Mua sắm' }),
    );
    await screen.findByRole('link', { name: /Ôn câu sai: / });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/mistakes?page=1&limit=20&status=open&lessonId=7',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(
      screen.getByRole('button', { name: 'Bài 4 · Mua sắm' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getAllByRole('link', { name: 'Ôn lại câu sai' })[0],
    ).toHaveAttribute('href', '/learn/review/mistakes/session?lessonId=7');
  });

  it('ignores a slower answer for a filter the learner already left', async () => {
    let releaseLesson = () => {};
    const lessonGate = new Promise<void>((resolve) => {
      releaseLesson = resolve;
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/summary')) {
        return Response.json({ success: true, data: summary });
      }
      if (url.includes('lessonId=7')) {
        await lessonGate;
        return Response.json(page([item(7001)]));
      }
      return Response.json(page([item(42)]));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MistakesView />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Bài 4 · Mua sắm' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
    await screen.findByText('我昨天在＿＿买了42。');
    releaseLesson();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText('我昨天在＿＿买了7001。')).toBeNull();
    expect(screen.getByText('我昨天在＿＿买了42。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tất cả' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows fixed items behind Đã sửa, without a session button (Q454)', async () => {
    const fetchMock = respond((url) =>
      url.includes('status=fixed')
        ? url.includes('/summary')
          ? { body: { success: true, data: { ...summary, total: 1 } } }
          : { body: page([item(50, { fixed: true })]) }
        : url.includes('/summary')
          ? { body: { success: true, data: summary } }
          : { body: page([item(42)]) },
    );
    render(<MistakesView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đã sửa' }));
    expect(await screen.findByText('1 câu đã sửa')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/mistakes/summary?status=fixed',
      expect.anything(),
    );
    expect(screen.queryByRole('link', { name: /Ôn câu sai/ })).toBeNull();
    expect(screen.getAllByText('Đã sửa')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Ôn lại câu sai' })).toBeNull();
  });

  it('offers Ôn lại câu sai only when the chosen filter has lesson mistakes (G3)', async () => {
    const both: MistakeSummary = {
      total: 3,
      lessons: [{ id: 7, title: 'Mua sắm', orderIndex: 4, count: 2 }],
      levels: [
        { levelCode: 'HSK3', count: 2 },
        { levelCode: 'HSK4', count: 1 },
      ],
    };
    const lessonOnly: MistakeSummary = {
      total: 2,
      lessons: both.lessons,
      levels: [{ levelCode: 'HSK3', count: 2 }],
    };
    const fetchMock = respond((url) =>
      url.includes('/summary')
        ? {
            body: {
              success: true,
              data: url.includes('source=lesson') ? lessonOnly : both,
            },
          }
        : { body: page([item(42)]) },
    );
    render(<MistakesView />);
    fireEvent.click(await screen.findByRole('button', { name: 'HSK 4' }));
    await screen.findByRole('link', { name: /Ôn câu sai: / });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/mistakes/summary?status=open&source=lesson',
      expect.anything(),
    );
    expect(screen.queryByRole('link', { name: 'Ôn lại câu sai' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'HSK 3' }));
    expect(
      (await screen.findAllByRole('link', { name: 'Ôn lại câu sai' }))[0],
    ).toHaveAttribute('href', '/learn/review/mistakes/session?levelCode=HSK3');
  });

  it('links an exam row to its review question', async () => {
    respond((url) =>
      url.includes('/summary')
        ? {
            body: {
              success: true,
              // Exam mistakes only: the lesson-source summary is empty (G3).
              data: url.includes('source=lesson')
                ? emptySummary
                : { ...summary, lessons: [] },
            },
          }
        : {
            body: page([
              item(55, {
                source: 'exam',
                lesson: null,
                test: { id: 3, title: 'Đề HSK 3' },
                ai: { attemptId: 81, questionKey: 'q12' },
              }),
            ]),
          },
    );
    render(<MistakesView />);
    expect(
      await screen.findByRole('link', { name: /^Xem lại câu sai: / }),
    ).toHaveAttribute('href', '/learn/exam/attempts/81/review?q=12#q-12');
    expect(screen.queryByRole('link', { name: 'Ôn lại câu sai' })).toBeNull();
  });

  it('shows the empty book with Về Ôn tập', async () => {
    respond((url) =>
      url.includes('/summary')
        ? { body: { success: true, data: emptySummary } }
        : { body: page([]) },
    );
    render(<MistakesView />);
    expect(await screen.findByText('Chưa có câu sai nào')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Ôn tập' })).toHaveAttribute(
      'href',
      '/learn/review',
    );
    expect(screen.queryByRole('link', { name: 'Ôn lại câu sai' })).toBeNull();
  });

  it('appends the next page with Xem thêm', async () => {
    const fetchMock = respond((url) =>
      url.includes('/summary')
        ? { body: { success: true, data: summary } }
        : url.includes('page=2')
          ? { body: page([item(43)], 2, 2) }
          : { body: page([item(42)], 1, 2) },
    );
    render(<MistakesView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    expect(
      await screen.findByRole('link', { name: /买了43/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /买了42/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/mistakes?page=2&limit=20&status=open',
      expect.anything(),
    );
  });

  it('shows the Q436 server error with its code and retries', async () => {
    const fetchMock = respond(() => ({
      status: 503,
      body: { success: false },
    }));
    render(<MistakesView />);
    expect(
      await screen.findByText(
        'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Mã lỗi: 503')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    // Summary, list and the lesson-source summary (G3), twice.
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('goes to sign-in on 401', async () => {
    respond(() => ({ status: 401, body: { success: false } }));
    render(<MistakesView />);
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/sign-in'),
    );
  });
});
