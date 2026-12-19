import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usePathname } from 'next/navigation';

import { LearnerSidebar, LearnerSidebarSection } from './learner-sidebar';
import { LearnerToastProvider } from './learner-toast';
import { TOAST_COMING_SOON } from './learner-toast-messages';
import type { ShellLearner } from './shell-learner';

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
}));

const MINH = { name: 'Minh Anh', target: 'HSK 2' };

function renderAt(
  pathname: string,
  ai = false,
  learner: ShellLearner | null = MINH,
) {
  vi.mocked(usePathname).mockReturnValue(pathname);
  return render(
    <LearnerToastProvider>
      <LearnerSidebar ai={ai} learner={learner} />
    </LearnerToastProvider>,
  );
}

function mainNav() {
  return screen.getByRole('navigation', { name: 'Điều hướng chính' });
}

describe('LearnerSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the main items in order and marks Trang chủ on /learn', () => {
    renderAt('/learn');
    const nav = mainNav();
    expect(Array.from(nav.children).map((item) => item.textContent)).toEqual([
      'Trang chủ',
      'Lộ trình học',
      'Khoá học',
      'Tra từ',
      'Ôn tập',
    ]);
    const home = within(nav).getByRole('link', { name: 'Trang chủ' });
    expect(home).toHaveAttribute('href', '/learn');
    expect(home).toHaveAttribute('aria-current', 'page');
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it.each([
    ['/learn/path', 'Lộ trình học', '/learn/path'],
    ['/learn/dictionary', 'Tra từ', '/learn/dictionary'],
    ['/learn/dictionary/42', 'Tra từ', '/learn/dictionary'],
    // M2.10b: lesson screens keep the sidebar and belong to Lộ trình học.
    ['/learn/lessons/7', 'Lộ trình học', '/learn/path'],
    // M3.3b (Q271): the review page and its session.
    ['/learn/review', 'Ôn tập', '/learn/review'],
    ['/learn/review/session', 'Ôn tập', '/learn/review'],
    // C3b-UI (PO 24/11): the course list and every course detail.
    ['/learn/courses', 'Khoá học', '/learn/courses'],
    ['/learn/courses/HSK3_TOPIC', 'Khoá học', '/learn/courses'],
  ])('marks the current item on %s', (pathname, name, href) => {
    renderAt(pathname);
    const nav = mainNav();
    const link = within(nav).getByRole('link', { name });
    expect(link).toHaveAttribute('href', href);
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('heads the card with the learner and the target level (Q545)', () => {
    renderAt('/learn');
    const cell = screen.getByRole('link', {
      name: 'Hồ sơ: Minh Anh Mục tiêu HSK 2',
    });
    expect(cell).toHaveAttribute('href', '/learn/profile');
    expect(cell).not.toHaveAttribute('aria-current');
    expect(cell.querySelector('[aria-hidden]')).toHaveTextContent('M');
    // First in the card, right after the brand.
    expect(screen.getAllByRole('link').indexOf(cell)).toBe(1);
  });

  it('leaves out what could not be read about the learner', () => {
    const { unmount } = renderAt('/learn', false, {
      name: 'ánh.nguyen',
      target: null,
    });
    const cell = screen.getByRole('link', { name: 'Hồ sơ: ánh.nguyen' });
    expect(cell.querySelector('[aria-hidden]')).toHaveTextContent('Á');
    unmount();

    renderAt('/learn', false, null);
    expect(screen.getByRole('link', { name: 'Hồ sơ' })).toHaveAttribute(
      'href',
      '/learn/profile',
    );
  });

  it('marks the profile cell, not a nav item, on /learn/profile', () => {
    renderAt('/learn/profile');
    expect(mainNav().querySelectorAll('[aria-current]')).toHaveLength(0);
    const cell = screen.getByRole('link', { name: /^Hồ sơ/u });
    expect(cell).toHaveAttribute('href', '/learn/profile');
    expect(cell).toHaveAttribute('aria-current', 'page');
  });

  it.each([['/learn/exam'], ['/learn/exam/12'], ['/learn/exam/attempts/7']])(
    'marks "Thi thử HSK" active under %s (M4.5 B1)',
    (pathname) => {
      renderAt(pathname);
      const nav = screen.getByRole('navigation', { name: 'Luyện thêm' });
      const link = within(nav).getByRole('link', { name: 'Thi thử HSK' });
      expect(link).toHaveAttribute('href', '/learn/exam');
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
    },
  );

  it.each([['/learn/videos'], ['/learn/videos/12']])(
    'marks "Video" in "Luyện thêm" active under %s (M3.8b, Q473)',
    (pathname) => {
      renderAt(pathname);
      const nav = screen.getByRole('navigation', { name: 'Luyện thêm' });
      const link = within(nav).getByRole('link', { name: 'Video' });
      expect(link).toHaveAttribute('href', '/learn/videos');
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
    },
  );

  it('renders on the player screens too; CSS frames them (M2.10d F5)', () => {
    // URL-based hiding could not tell a real player page from the not-found
    // page of the same /practice URL, so the frame switch lives in
    // learner-web.css (`:has(.app > .ex)` / `:has(.app > .done-main)`): the
    // sidebar is rendered everywhere and the player screens hide it.
    for (const pathname of [
      '/learn/lessons/7/practice',
      '/learn/lessons/7/complete',
      '/learn/lessons/7',
      '/learn/path',
    ]) {
      const { container, unmount } = renderAt(pathname);
      expect(container.querySelector('.w-side')).not.toBeNull();
      unmount();
    }
  });

  it('toasts from the one coming-soon item', () => {
    renderAt('/learn');
    fireEvent.click(screen.getByRole('button', { name: 'Đọc hiểu Sắp có' }));
    expect(screen.getAllByText(TOAST_COMING_SOON)).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('links "Hỗ trợ" to the support requests in Hồ sơ (Q530)', () => {
    renderAt('/learn');
    expect(screen.getByRole('link', { name: 'Hỗ trợ' })).toHaveAttribute(
      'href',
      '/learn/profile#yeu-cau-ho-tro',
    );
  });

  it('opens the dictionary from "Phát âm"; only Tra từ is current there (Q530)', () => {
    renderAt('/learn/dictionary');
    const link = screen.getByRole('link', { name: 'Phát âm' });
    expect(link).toHaveAttribute('href', '/learn/dictionary?from=phat-am');
    expect(link).not.toHaveAttribute('aria-current');
    expect(link).not.toHaveTextContent('Sắp có');
    expect(
      within(mainNav()).getByRole('link', { name: 'Tra từ' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it.each([
    ['/learn/assistant', 'page'],
    ['/learn/assistant/new', 'page'],
    ['/learn/assistant/12', 'page'],
    ['/learn/exam', null],
  ])(
    'links "Trợ lý AI" when the chat is available, on %s',
    (pathname, current) => {
      renderAt(pathname, true);
      const nav = within(
        screen.getByRole('navigation', { name: 'Luyện thêm' }),
      );
      const link = nav.getByRole('link', { name: 'Trợ lý AI' });
      expect(link).toHaveAttribute('href', '/learn/assistant');
      expect(link.getAttribute('aria-current')).toBe(current);
      expect(link.querySelector('.w-tag')).toBeNull();
      expect(nav.queryByRole('button', { name: /Trợ lý AI/u })).toBeNull();
    },
  );

  it('has no "Trợ lý AI" item at all when the chat is unavailable (§1.3)', () => {
    renderAt('/learn/assistant');
    expect(screen.queryByText(/Trợ lý AI/u)).toBeNull();
  });

  it('has no sign-out (Q82) and distinct navigation names', () => {
    renderAt('/learn');
    expect(screen.queryByRole('button', { name: /Đăng xuất/u })).toBeNull();
    expect(
      screen
        .getAllByRole('navigation')
        .map(
          (nav) =>
            nav.getAttribute('aria-label') ??
            nav.getAttribute('aria-labelledby'),
        ),
    ).toEqual(['Điều hướng chính', 'w-side-more', 'Khác']);
    expect(screen.getByRole('complementary')).toHaveClass('w-only');
  });

  it('marks Khoá học on a course lesson without a Level (C3b-UI2)', () => {
    // Every row is 220px wide; the highlight reads where the current one is.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(220);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.getAttribute('href') === '/learn/courses' ? 92 : 0;
      },
    );
    vi.mocked(usePathname).mockReturnValue('/learn/lessons/31');
    const view = render(
      <LearnerToastProvider>
        <LearnerSidebar ai={false} learner={null} />
        <LearnerSidebarSection section="courses" />
      </LearnerToastProvider>,
    );
    const nav = mainNav();
    expect(within(nav).getByRole('link', { name: 'Khoá học' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);

    const card = view.container.querySelector<HTMLElement>('.w-side__card');
    expect(card?.style.getPropertyValue('--iy')).toBe('92px');

    // Leaving the lesson gives the item back to the pathname rule.
    view.rerender(
      <LearnerToastProvider>
        <LearnerSidebar ai={false} learner={null} />
      </LearnerToastProvider>,
    );
    expect(
      within(mainNav()).getByRole('link', { name: 'Lộ trình học' }),
    ).toHaveAttribute('aria-current', 'page');
  });
});
