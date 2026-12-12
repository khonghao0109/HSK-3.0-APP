import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { sortPages } from 'next/dist/shared/lib/router/utils/sortable-routes';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/learn/dictionary/saved',
}));
vi.mock('@/features/learner-shell/learner-web-topbar', () => ({
  LearnerWebTopbar: () => null,
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(async () => ({
    state: 'learner',
    token: 'token',
  })),
}));
vi.mock('@/features/learner-dictionary/dictionary-service', () => ({
  getSavedWords: vi.fn(),
  getWord: vi.fn(),
  getSaved: vi.fn(),
}));

import { redirect } from 'next/navigation';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import {
  getSaved,
  getSavedWords,
  getWord,
} from '@/features/learner-dictionary/dictionary-service';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import SavedWordsPage from './page';

const xuexi = {
  wordId: 12,
  hanzi: '学习',
  pinyin: 'xué xí',
  meaningVi: 'học tập',
  levelCode: 'HSK1',
  audio: { mediaId: 7, mimeType: 'audio/mpeg', duration: 2 },
  savedAt: '2026-12-10T08:30:00.000Z',
};
const guke = {
  wordId: 30,
  hanzi: '顾客',
  pinyin: 'gù kè',
  meaningVi: null,
  levelCode: null,
  audio: null,
  savedAt: '2026-12-09T08:30:00.000Z',
};

function page(
  data: (typeof xuexi | typeof guke)[],
  meta = { page: 1, limit: 20, total: data.length, totalPages: 1 },
) {
  return { success: true as const, data, meta };
}

async function renderPage(search: Record<string, string | undefined> = {}) {
  return render(
    await SavedWordsPage({ searchParams: Promise.resolve(search) }),
  );
}

beforeEach(() => {
  vi.mocked(redirect).mockClear();
  vi.mocked(getSavedWords).mockReset();
  vi.mocked(getSavedWords).mockResolvedValue(page([xuexi, guke]));
});

describe('/learn/dictionary/saved (Q481)', () => {
  it('is matched before /learn/dictionary/[id] and never reads a word', async () => {
    // Next 16 sorts routes by specificity: a static segment before a dynamic
    // one (node_modules/next/dist/shared/lib/router/utils/sortable-routes.d.ts;
    // docs/02-pages/.../07-api-routes.md "Predefined … take precedence").
    expect(
      sortPages(['/learn/dictionary/[id]', '/learn/dictionary/saved']),
    ).toEqual(['/learn/dictionary/saved', '/learn/dictionary/[id]']);
    expect(existsSync(join(__dirname, 'page.tsx'))).toBe(true);
    expect(existsSync(join(__dirname, '..', '[id]', 'page.tsx'))).toBe(true);

    await renderPage();
    expect(getWord).not.toHaveBeenCalled();
    expect(getSaved).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole('heading', { level: 1, name: 'Sổ từ' }),
    ).not.toHaveLength(0);
  });

  it('shows the count and one row per word that opens the word page from Sổ từ', async () => {
    await renderPage();
    expect(getSavedWords).toHaveBeenCalledWith('token', {
      page: 1,
      level: null,
      q: null,
    });
    // Web page head and mobile section head (mockups).
    expect(document.querySelector('.sw-headcount')).toHaveTextContent(
      /^2 từ đã lưu$/u,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: '2 từ' }),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Danh sách từ đã lưu' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const link = within(rows[0]!).getByRole('link', {
      name: '学习 xuéxí: học tập, HSK 1',
    });
    expect(link).toHaveAttribute('href', '/learn/dictionary/12?from=saved');
    expect(
      within(rows[0]!).getByRole('button', { name: 'Nghe phát âm 学习' }),
    ).toBeInTheDocument();
    // No audio, no level, no Vietnamese meaning.
    expect(
      within(rows[1]!).getByRole('link', {
        name: '顾客 gùkè: Chưa có nghĩa tiếng Việt',
      }),
    ).toHaveAttribute('href', '/learn/dictionary/30?from=saved');
    expect(within(rows[1]!).queryByRole('button')).toBeNull();
    // Q481: no unsave button in the list.
    expect(screen.queryByRole('button', { name: /bỏ lưu|xoá/iu })).toBeNull();
  });

  it('opens a word with the level, the search and the page of the list, so it can lead back there', async () => {
    vi.mocked(getSavedWords).mockResolvedValue(
      page([xuexi], { page: 2, limit: 20, total: 21, totalPages: 2 }),
    );
    await renderPage({
      level: 'HSK1',
      q: '学',
      page: '2',
      next: '//evil.test',
    });
    expect(screen.getByRole('link', { name: /^学习 / })).toHaveAttribute(
      'href',
      '/learn/dictionary/12?from=saved&level=HSK1&q=%E5%AD%A6&page=2',
    );
  });

  it('level chips are links with aria-current, keeping the search', async () => {
    await renderPage({ level: 'HSK7_9', q: 'xue' });
    expect(getSavedWords).toHaveBeenCalledWith('token', {
      page: 1,
      level: 'HSK7_9',
      q: 'xue',
    });
    const chips = screen.getByRole('group', {
      name: 'Lọc sổ từ theo cấp HSK',
    });
    const links = within(chips).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Tất cả',
      'HSK 1',
      'HSK 2',
      'HSK 3',
      'HSK 4',
      'HSK 5',
      'HSK 6',
      'HSK 7–9',
    ]);
    expect(
      within(chips).getByRole('link', { name: 'HSK 7–9' }),
    ).toHaveAttribute('aria-current', 'true');
    expect(
      within(chips).getByRole('link', { name: 'Tất cả' }),
    ).not.toHaveAttribute('aria-current');
    expect(within(chips).getByRole('link', { name: 'HSK 2' })).toHaveAttribute(
      'href',
      '/learn/dictionary/saved?level=HSK2&q=xue',
    );
  });

  it('searches on the server with a GET form that keeps the level', async () => {
    await renderPage({ level: 'HSK1', q: '  学  ' });
    expect(getSavedWords).toHaveBeenCalledWith('token', {
      page: 1,
      level: 'HSK1',
      q: '学',
    });
    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/learn/dictionary/saved');
    expect(form).toHaveAttribute('method', 'get');
    const box = within(form).getByRole('searchbox', {
      name: 'Tìm trong sổ từ',
    });
    expect(box).toHaveAttribute('name', 'q');
    expect(box).toHaveValue('学');
    expect(
      form.querySelector('input[type="hidden"][name="level"]'),
    ).toHaveValue('HSK1');
    // Mockup WB-07a: no visible button. Enter submits: a form with a single
    // text field submits implicitly (HTML "implicit submission").
    expect(within(form).queryByRole('button')).toBeNull();
    expect(form.querySelectorAll('input:not([type="hidden"])')).toHaveLength(1);
  });

  it('ignores an unknown level and an invalid page', async () => {
    await renderPage({ level: 'HSK10', page: '2.5' });
    expect(getSavedWords).toHaveBeenCalledWith('token', {
      page: 1,
      level: null,
      q: null,
    });
  });

  it('sends a page past the last one to the last page, keeping the filters', async () => {
    vi.mocked(getSavedWords).mockResolvedValue(
      page([], { page: 9, limit: 20, total: 41, totalPages: 3 }),
    );
    await expect(renderPage({ level: 'HSK1', page: '9' })).rejects.toThrow(
      'NEXT_REDIRECT:/learn/dictionary/saved?level=HSK1&page=3',
    );
  });

  it('pages with links that keep level and search', async () => {
    vi.mocked(getSavedWords).mockResolvedValue(
      page([xuexi], { page: 2, limit: 20, total: 41, totalPages: 3 }),
    );
    await renderPage({ q: 'xue', page: '2' });
    const pager = screen.getByRole('navigation', { name: 'Phân trang sổ từ' });
    expect(
      within(pager).getByRole('link', { name: /Trang trước/u }),
    ).toHaveAttribute('href', '/learn/dictionary/saved?q=xue');
    expect(
      within(pager).getByRole('link', { name: /Trang sau/u }),
    ).toHaveAttribute('href', '/learn/dictionary/saved?q=xue&page=3');
    expect(pager).toHaveTextContent(/2\/3/u);
  });

  it('an empty Sổ từ shows the mockup state with a link to Tra từ', async () => {
    vi.mocked(getSavedWords).mockResolvedValue(page([]));
    await renderPage();
    expect(screen.getByText('Sổ từ đang trống')).toBeInTheDocument();
    expect(
      screen.getByText('Lưu từ khi học hoặc tra từ để ôn lại sau.'),
    ).toBeInTheDocument();
    const empty = screen.getByText('Sổ từ đang trống').closest('.state');
    expect(empty).not.toBeNull();
    expect(
      within(empty as HTMLElement).getByRole('link', { name: 'Tra từ' }),
    ).toHaveAttribute('href', '/learn/dictionary');
    expect(
      screen.queryByRole('list', { name: 'Danh sách từ đã lưu' }),
    ).toBeNull();
  });

  it.each([{ level: 'HSK3' }, { q: 'zzz' }])(
    'a filter without matches (%o) offers to show every saved word',
    async (search) => {
      vi.mocked(getSavedWords).mockResolvedValue(page([]));
      await renderPage(search);
      expect(screen.queryByText('Sổ từ đang trống')).toBeNull();
      expect(screen.getByText('Không tìm thấy kết quả')).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'Xem tất cả từ đã lưu' }),
      ).toHaveAttribute('href', '/learn/dictionary/saved');
    },
  );

  it('a failed read shows the Q436 error with Thử lại', async () => {
    vi.mocked(getSavedWords).mockRejectedValue(new Error('down'));
    await renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Không tải được nội dung/u,
    );
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('goes to sign-in without a session or on a 401', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValueOnce({
      state: 'unauthenticated',
      token: null,
    });
    await expect(renderPage()).rejects.toThrow('NEXT_REDIRECT:/sign-in');

    vi.mocked(getSavedWords).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 401 })),
    );
    await expect(renderPage()).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });

  it('web breadcrumb "Tra từ › Sổ từ" and a mobile back link to Tra từ', async () => {
    await renderPage();
    const crumbs = screen.getByRole('navigation', { name: 'Đường dẫn' });
    expect(
      within(crumbs).getByRole('link', { name: 'Tra từ' }),
    ).toHaveAttribute('href', '/learn/dictionary');
    expect(within(crumbs).getByText('Sổ từ')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByRole('link', { name: 'Quay lại Tra từ' }),
    ).toHaveAttribute('href', '/learn/dictionary');
  });
});
