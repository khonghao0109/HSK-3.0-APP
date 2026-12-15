'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

import type { AdminIconName } from './admin-icon';
import { AdminIcon } from './admin-icon';
import { ADMIN_ACTION } from './admin-labels';

/**
 * Một mảng items duy nhất cho sidebar desktop và drawer ≤900px (TL-6).
 * Mục chưa có trang (Q94): không link, không chip, `aria-disabled`, chữ nhạt
 * đạt AA trên navy-850, "Sắp có" nằm trong tên đọc màn hình và `title`.
 */
export type AdminNavItem = {
  key: string;
  label: string;
  icon: AdminIconName;
  href?: '/admin' | `/admin/${string}`;
  /** Tiền tố đường dẫn khi href có query (M5.4: Truyện). */
  match?: `/admin/${string}`;
};

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  // M5.5 (Q495).
  {
    key: 'dashboard',
    label: 'Tổng quan',
    icon: 'layout-dashboard',
    href: '/admin',
  },
  {
    key: 'content',
    label: 'Nội dung',
    icon: 'file-stack',
    href: '/admin/content',
  },
  // M5.4 (Q461): Khoá học ngay sau Nội dung.
  { key: 'courses', label: 'Khoá học', icon: 'book', href: '/admin/courses' },
  {
    key: 'exercises',
    label: 'Bài tập',
    icon: 'clipboard-check',
    href: '/admin/exercises',
  },
  // M3.8a Pha B; the sprite has no play icon, so the video entry reuses "eye".
  { key: 'videos', label: 'Video', icon: 'eye', href: '/admin/videos' },
  {
    key: 'media',
    label: 'Thư viện media',
    icon: 'image',
    href: '/admin/media',
  },
  {
    key: 'question-bank',
    label: 'Ngân hàng câu hỏi',
    icon: 'file-question',
    href: '/admin/questions',
  },
  {
    key: 'tests',
    label: 'Đề thi',
    icon: 'clipboard-list',
    href: '/admin/tests',
  },
  // M5.4: thứ tự tương đối theo levels.html (Từ vựng, Truyện, Cấp độ sau Đề thi).
  { key: 'words', label: 'Từ vựng', icon: 'languages', href: '/admin/words' },
  // M1.2a (Q460): ngay dưới Từ vựng như meaning-review.html.
  {
    key: 'meanings',
    label: 'Duyệt nghĩa',
    icon: 'check',
    href: '/admin/meanings',
  },
  {
    key: 'stories',
    label: 'Truyện',
    icon: 'book-open',
    href: '/admin/content?type=story',
    match: '/admin/content/stories',
  },
  { key: 'levels', label: 'Cấp độ', icon: 'layers', href: '/admin/levels' },
  {
    key: 'import',
    label: 'Nhập dữ liệu',
    icon: 'upload',
    href: '/admin/import',
  },
  // M5.4 (Q461): lịch hẹn giờ xuất bản ngay sau Nhập dữ liệu.
  {
    key: 'schedules',
    label: 'Lịch xuất bản',
    icon: 'clipboard-list',
    href: '/admin/schedules',
  },
  { key: 'users', label: 'Người dùng', icon: 'users', href: '/admin/users' },
  { key: 'reports', label: 'Báo cáo', icon: 'bar-chart' },
  { key: 'ai-ops', label: 'AI Ops', icon: 'cpu', href: '/admin/ai' },
  {
    key: 'feedback',
    label: 'Phản hồi AI',
    icon: 'message-circle',
    href: '/admin/ai-feedback',
  },
  // M5.6 (Q519): báo lỗi của người học, khác "Phản hồi AI" ở trên.
  {
    key: 'content-reports',
    label: 'Báo lỗi nội dung',
    icon: 'alert-triangle',
    href: '/admin/content-reports',
  },
  { key: 'settings', label: 'Cài đặt hệ thống', icon: 'settings' },
];

function isCurrent(pathname: string, href: string): boolean {
  // /admin là tiền tố của mọi trang quản trị: chỉ khớp đúng trang Tổng quan.
  return (
    pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`))
  );
}

/**
 * Mục khớp dài nhất thắng: /admin/content/stories/1 là Truyện, không phải Nội
 * dung. Href có query (/admin/content?type=story) khớp đúng trang đích khi
 * mọi tham số trùng và thắng mục cùng pathname.
 */
function currentKey(
  pathname: string,
  searchParams: URLSearchParams | null,
): string | undefined {
  for (const item of ADMIN_NAV_ITEMS) {
    const [base, query] = (item.href ?? '').split('?');
    if (
      query &&
      pathname === base &&
      [...new URLSearchParams(query)].every(
        ([key, value]) => searchParams?.get(key) === value,
      )
    ) {
      return item.key;
    }
  }
  let best: AdminNavItem | undefined;
  let bestLength = -1;
  for (const item of ADMIN_NAV_ITEMS) {
    const path = item.match ?? item.href;
    if (path && isCurrent(pathname, path) && path.length > bestLength) {
      best = item;
      bestLength = path.length;
    }
  }
  return best?.key;
}

export function AdminNavigation({
  onNavigate,
}: {
  /** Drawer ≤900px đóng khi bấm một mục có trang (desktop: no-op vô hại). */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeKey = currentKey(pathname, searchParams);
  return (
    <nav className="adm-nav">
      {ADMIN_NAV_ITEMS.map((item) => {
        if (!item.href) {
          return (
            <span
              className="adm-nav__item adm-nav__item--soon"
              aria-disabled="true"
              title={ADMIN_ACTION.comingSoon}
              key={item.key}
            >
              <AdminIcon name={item.icon} />
              <span className="adm-nav__label">
                {item.label}
                <span className="sr-only">{` (${ADMIN_ACTION.comingSoon})`}</span>
              </span>
            </span>
          );
        }
        const current = item.key === activeKey;
        return (
          <Link
            className="adm-nav__item"
            href={item.href}
            aria-current={current ? 'page' : undefined}
            onClick={onNavigate}
            key={item.key}
          >
            <AdminIcon name={item.icon} />
            <span className="adm-nav__label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
