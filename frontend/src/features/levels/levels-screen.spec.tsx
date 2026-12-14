import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LevelsScreen } from './levels-screen';
import type { AdminLevelRow } from './level-values';

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

function row(n: number, overrides: Partial<AdminLevelRow> = {}): AdminLevelRow {
  return {
    id: n,
    name: `Cấp ${n}`,
    code: `HSK${n}`,
    orderIndex: n,
    minBand: n,
    maxBand: n,
    status: 'published',
    updatedAt: `2026-12-11T09:00:0${n}.000Z`,
    counts: {
      words: 100 * n,
      wordsWithAudio: 10 * n,
      lessons: n,
      publishedLessons: 1,
      tests: 2,
      publishedTests: 1,
      stories: 1,
      publishedStories: 1,
    },
    ...overrides,
  };
}

const levels = [
  ...[1, 2, 3, 4, 5, 6].map((n) => row(n)),
  row(7, { code: 'HSK7_9', minBand: 7, maxBand: 9, status: 'draft' }),
];

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  router.refresh.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

describe('LevelsScreen (M5.4)', () => {
  it('lists the 7 levels with stats and no "Thêm cấp" action', () => {
    render(<LevelsScreen levels={levels} />);
    const table = screen.getByRole('table', { name: /Danh sách cấp độ/u });
    expect(within(table).getAllByRole('row')).toHaveLength(8);
    expect(within(table).getByText('HSK7_9')).toBeVisible();
    expect(within(table).getByText('Chưa mở')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Thêm cấp/u }),
    ).not.toBeInTheDocument();
    const overview = screen.getByLabelText('Tổng quan cấp độ');
    expect(
      within(overview).getByText('Tổng số cấp').nextSibling,
    ).toHaveTextContent('7');
    expect(
      within(overview).getByText('Đã xuất bản').nextSibling,
    ).toHaveTextContent('6');
    expect(within(overview).getByText('Chưa mở').nextSibling).toHaveTextContent(
      '1',
    );
    expect(
      within(overview).getByText('Tổng từ vựng').nextSibling,
    ).toHaveTextContent('2.800');
    expect(
      screen.getByRole('button', { name: 'Sửa cấp HSK 7–9' }),
    ).toBeVisible();
  });

  it('edits name and order with expectedUpdatedAt, then refreshes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ success: true, data: {} }));
    render(<LevelsScreen levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sửa cấp HSK 3' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa cấp HSK 3' });
    expect(within(dialog).getByText('HSK3')).toBeVisible();
    fireEvent.change(within(dialog).getByLabelText(/^Tên/u), {
      target: { value: '  Sơ trung cấp ' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Thứ tự/u), {
      target: { value: '30' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/levels/3');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({
      expectedUpdatedAt: '2026-12-11T09:00:03.000Z',
      name: 'Sơ trung cấp',
      orderIndex: 30,
    });
  });

  it('shows the Vietnamese message of a concurrent update in the dialog', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'CONTENT_CONCURRENT_UPDATE' } },
        { status: 409 },
      ),
    );
    render(<LevelsScreen levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sửa cấp HSK 2' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa cấp HSK 2' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Có người vừa cập nhật cấp này. Tải lại trang rồi thử lại.',
    );
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('archives after confirm and explains published children by type', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          success: false,
          error: {
            code: 'LEVEL_HAS_PUBLISHED_CHILDREN',
            details: {
              children: { lessons: 3, stories: 1, tests: 0, words: 4 },
            },
          },
        },
        { status: 409 },
      ),
    );
    render(<LevelsScreen levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ cấp HSK 1' }));
    const dialog = screen.getByRole('dialog', { name: 'Lưu trữ cấp HSK 1?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu trữ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể lưu trữ: cấp này còn nội dung đã xuất bản (3 bài học, 1 truyện, 4 từ vựng). Lưu trữ nội dung đó trước.',
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/levels/1/archive');
    expect(init.method).toBe('POST');
  });

  it('publishes a draft level', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { idempotent: false } }),
    );
    render(<LevelsScreen levels={levels} />);
    expect(
      screen.queryByRole('button', { name: 'Xuất bản cấp HSK 1' }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Xuất bản cấp HSK 7–9' }),
    );
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/admin/levels/7/publish');
  });
});
