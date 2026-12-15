import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AdminShell } from './admin-shell';

const location = vi.hoisted(() => ({
  pathname: '/admin/exercises',
  search: '',
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

const admin = {
  id: 1,
  email: 'admin.frontend@example.test',
  name: 'Content Administrator',
  role: 'admin' as const,
};

function renderShell() {
  return render(
    <AdminShell user={admin}>
      <h1>Bài tập</h1>
    </AdminShell>,
  );
}

describe('AdminShell (M5.0 — khung "Hán Lộ Admin")', () => {
  it('renders brand, sprite icon và khối người dùng tiếng Việt', () => {
    const { container } = renderShell();

    expect(screen.getByRole('link', { name: 'Hán Lộ Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
    // Sprite mount một lần trong shell; icon brand tham chiếu #i-leaf.
    expect(container.querySelector('symbol#i-leaf')).not.toBeNull();
    expect(
      container.querySelector('.adm-brand use')?.getAttribute('href'),
    ).toBe('#i-leaf');

    expect(screen.getByText('Content Administrator')).toBeInTheDocument();
    expect(screen.getByText('Quản trị viên')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Đăng xuất' }),
    ).toBeInTheDocument();
  });

  it('liệt kê đủ 20 mục sidebar theo thứ tự TL-6, mục đang chọn có aria-current', () => {
    renderShell();

    const sidebar = screen.getByRole('complementary', {
      name: 'Điều hướng quản trị',
    });
    const items = Array.from(sidebar.querySelectorAll('.adm-nav__item')).map(
      (item) => item.textContent,
    );
    expect(items).toEqual([
      // M5.5 (Q495): "Tổng quan" là trang /admin.
      'Tổng quan',
      // M5.1a: "Nội dung" đã có trang /admin/content.
      'Nội dung',
      // M5.4 (Q461): "Khoá học" ngay sau "Nội dung".
      'Khoá học',
      'Bài tập',
      // M3.8a Pha B: "Video" trước "Thư viện media" như mẫu admin.
      'Video',
      'Thư viện media',
      'Ngân hàng câu hỏi',
      // M4.1b (TL-106): "Đề thi" đứng ngay sau Ngân hàng câu hỏi.
      'Đề thi',
      // M5.4: "Từ vựng", "Truyện", "Cấp độ" theo thứ tự levels.html.
      'Từ vựng',
      // M1.2a (Q460): "Duyệt nghĩa" ngay dưới "Từ vựng" như meaning-review.html.
      'Duyệt nghĩa',
      'Truyện',
      'Cấp độ',
      'Nhập dữ liệu',
      // M5.4 (Q461): "Lịch xuất bản" ngay sau "Nhập dữ liệu".
      'Lịch xuất bản',
      'Người dùng',
      'Báo cáo (Sắp có)',
      // M7.4d1: "AI Ops" và "Phản hồi AI" đã có trang.
      'AI Ops',
      'Phản hồi AI',
      // M5.6 (Q519).
      'Báo lỗi nội dung',
      'Cài đặt hệ thống (Sắp có)',
    ]);

    // TL-106: mục "Đề thi" là link thật tới /admin/tests, ngay sau
    // "Ngân hàng câu hỏi" (không phải mục "Sắp có").
    expect(screen.getByRole('link', { name: 'Đề thi' })).toHaveAttribute(
      'href',
      '/admin/tests',
    );
    const questionBankIndex = items.indexOf('Ngân hàng câu hỏi');
    expect(items[questionBankIndex + 1]).toBe('Đề thi');

    expect(screen.getByRole('link', { name: 'Bài tập' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByRole('link', { name: 'Thư viện media' }),
    ).not.toHaveAttribute('aria-current');
  });

  it('mục chưa có trang: không link, không chip, aria-disabled, tên đọc có "Sắp có" (Q94)', () => {
    renderShell();

    const soonItems = Array.from(
      document.querySelectorAll('.adm-nav__item--soon'),
    );
    // M5.1a: "Nội dung" có trang; M5.1b2: "Nhập dữ liệu" có trang;
    // M5.3: "Người dùng" có trang; M4.1a: "Ngân hàng câu hỏi" có trang;
    // M4.1b: "Đề thi" có trang; M7.4d1: "AI Ops" và "Phản hồi AI" có trang
    // M5.5: "Tổng quan" có trang → còn 2 mục "Sắp có".
    expect(soonItems).toHaveLength(2);
    // Q94: bỏ chip "Sắp có" khỏi sidebar.
    expect(document.querySelectorAll('.adm-nav__soon')).toHaveLength(0);

    const visibleLabels = ['Báo cáo', 'Cài đặt hệ thống'];
    soonItems.forEach((item, index) => {
      expect(item.tagName).not.toBe('A');
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).toHaveAttribute('title', 'Sắp có');
      // Tên đọc màn hình: "<Nhãn> (Sắp có)"; chữ hiện chỉ có nhãn.
      expect(item.textContent).toBe(`${visibleLabels[index]} (Sắp có)`);
      const label = item.querySelector('.adm-nav__label');
      expect(label?.firstChild?.textContent).toBe(visibleLabels[index]);
      expect(label?.querySelector('.sr-only')?.textContent).toContain('Sắp có');
    });
    // M5.1b2 (TL-33): "Nhập dữ liệu" đã thành link /admin/import.
    expect(screen.getByRole('link', { name: 'Nhập dữ liệu' })).toHaveAttribute(
      'href',
      '/admin/import',
    );
    // M4.1a (TL-89): "Ngân hàng câu hỏi" đã thành link /admin/questions.
    expect(
      screen.getByRole('link', { name: 'Ngân hàng câu hỏi' }),
    ).toHaveAttribute('href', '/admin/questions');
    expect(screen.getByRole('link', { name: 'Người dùng' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    // M5.5: /admin là tiền tố của mọi trang nhưng không giành aria-current.
    const dashboard = screen.getByRole('link', { name: 'Tổng quan' });
    expect(dashboard).toHaveAttribute('href', '/admin');
    expect(dashboard).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['/admin/ai', 'AI Ops', 'Phản hồi AI'],
    ['/admin/ai-feedback', 'Phản hồi AI', 'AI Ops'],
    ['/admin/content-reports', 'Báo lỗi nội dung', 'Phản hồi AI'],
  ])(
    'M7.4d1: trên %s chỉ mục "%s" có aria-current',
    (pathname, current, other) => {
      location.pathname = pathname;
      try {
        renderShell();
      } finally {
        location.pathname = '/admin/exercises';
      }
      const link = screen.getByRole('link', { name: current });
      expect(link).toHaveAttribute('href', pathname);
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: other })).not.toHaveAttribute(
        'aria-current',
      );
      expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(
        1,
      );
    },
  );

  it.each([
    ['/admin', '', 'Tổng quan', '/admin'],
    ['/admin/content/stories/7', '', 'Truyện', '/admin/content?type=story'],
    ['/admin/content', 'type=story', 'Truyện', '/admin/content?type=story'],
    ['/admin/content', 'type=topic', 'Nội dung', '/admin/content'],
    ['/admin/levels', '', 'Cấp độ', '/admin/levels'],
    ['/admin/words', '', 'Từ vựng', '/admin/words'],
    ['/admin/words/12', '', 'Từ vựng', '/admin/words'],
    ['/admin/meanings', '', 'Duyệt nghĩa', '/admin/meanings'],
    ['/admin/meanings/7', '', 'Duyệt nghĩa', '/admin/meanings'],
    ['/admin/content/lessons/3', '', 'Nội dung', '/admin/content'],
    ['/admin/content', 'courseUnitId=4', 'Nội dung', '/admin/content'],
    ['/admin/courses', '', 'Khoá học', '/admin/courses'],
    ['/admin/courses/5', '', 'Khoá học', '/admin/courses'],
  ])(
    'M5.4: trên %s?%s chỉ mục "%s" có aria-current',
    (pathname, search, current, href) => {
      location.pathname = pathname;
      location.search = search;
      try {
        renderShell();
      } finally {
        location.pathname = '/admin/exercises';
        location.search = '';
      }
      const link = screen.getByRole('link', { name: current });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(
        1,
      );
    },
  );

  it('thanh trên không có ô tìm kiếm, chuông hay badge phản hồi (TL-7)', () => {
    renderShell();

    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByLabelText(/thông báo/i)).toBeNull();
    expect(screen.queryByText(/phản hồi mới/i)).toBeNull();
  });

  it('nút "Thu gọn" thu sidebar về trạng thái collapsed và lật aria-expanded', async () => {
    const { container } = renderShell();
    const user = userEvent.setup();

    const toggle = screen.getByRole('button', { name: 'Thu gọn' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.adm-shell--collapsed')).toBeNull();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('.adm-shell--collapsed')).not.toBeNull();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.adm-shell--collapsed')).toBeNull();
  });

  it('nút menu mở drawer, Esc đóng và trả focus về nút menu', async () => {
    const { container } = renderShell();
    const user = userEvent.setup();

    const menu = screen.getByRole('button', { name: 'Mở hoặc thu gọn menu' });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(menu).toHaveAttribute('aria-controls', 'adm-sidebar');

    await user.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.adm-shell--drawer-open')).not.toBeNull();

    await user.keyboard('{Escape}');
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('.adm-shell--drawer-open')).toBeNull();
    expect(menu).toHaveFocus();
  });

  it('backdrop đóng drawer khi bấm', async () => {
    const { container } = renderShell();
    const user = userEvent.setup();

    await user.click(
      screen.getByRole('button', { name: 'Mở hoặc thu gọn menu' }),
    );
    expect(container.querySelector('.adm-shell--drawer-open')).not.toBeNull();

    await user.click(
      screen.getByRole('button', { name: 'Đóng menu điều hướng' }),
    );
    expect(container.querySelector('.adm-shell--drawer-open')).toBeNull();
  });

  it('có skip link tới nội dung chính và không vẽ hành động chưa hỗ trợ', () => {
    renderShell();

    const skip = screen.getByRole('link', { name: 'Đến nội dung chính' });
    expect(skip).toHaveAttribute('href', '#admin-content');
    expect(document.getElementById('admin-content')).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: /tạo|xuất bản|nhập dữ liệu/i }),
    ).toBeNull();
  });

  it('hiện email khi tài khoản không có tên', () => {
    render(
      <AdminShell user={{ ...admin, name: null }}>
        <h1>Bài tập</h1>
      </AdminShell>,
    );
    expect(screen.getByText('admin.frontend@example.test')).toBeInTheDocument();
  });
});
