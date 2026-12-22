import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePathname } from 'next/navigation';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import LearnError from './error';

// UI-UP Pha 2a1 (W-10): a failing /learn/* page stays inside the web frame,
// after docs/ui_reference/web/state-offline.html; Q436 sentences. W-09 has no
// loading.tsx (TL 11/12/2026): it would stream every /learn/* page with 200.
vi.mock('next/navigation', () => ({
  // The top bar search (Q563) holds a router.
  useRouter: () => ({ push: vi.fn() }),
  usePathname: vi.fn(() => '/learn/path'),
}));

const inShell = (node: React.ReactNode) =>
  render(<LearnerToastProvider>{node}</LearnerToastProvider>);

describe('/learn boundaries', () => {
  it('error.tsx sits next to learn/layout.tsx, so the sidebar stays; no loading.tsx', () => {
    // Next wraps a segment's page (not its layout) in its error boundary.
    expect(existsSync(join(__dirname, 'layout.tsx'))).toBe(true);
    expect(existsSync(join(__dirname, 'error.tsx'))).toBe(true);
    // A route-level loading fallback starts streaming: redirect() and
    // notFound() of every /learn/* page would answer 200 (Next 16 loading.md).
    expect(existsSync(join(__dirname, 'loading.tsx'))).toBe(false);
  });
});

describe('/learn error.tsx', () => {
  afterEach(() => vi.unstubAllGlobals());

  const online = (value: boolean) =>
    vi.stubGlobal('navigator', { ...navigator, onLine: value });

  it('offline: keeps the top bar, says the Q436 network sentence and retries the segment', () => {
    online(false);
    const retry = vi.fn();
    inShell(<LearnError error={new Error('fetch failed')} retry={retry} />);
    expect(screen.getByRole('search')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Đã có lỗi xảy ra' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('alert'),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('a server error shows the Q436 server sentence with its digest as Mã lỗi', () => {
    online(true);
    const error = Object.assign(new Error('hidden'), { digest: '2918471' });
    inShell(<LearnError error={error} retry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.getByText('Mã lỗi: 2918471')).toBeVisible();
    expect(screen.getByRole('alert')).not.toHaveTextContent('hidden');
  });

  it('a server render (navigator without onLine) is not taken for offline', () => {
    vi.stubGlobal('navigator', { userAgent: 'Node.js/24' });
    inShell(<LearnError error="boom" retry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
  });

  it('a client error without digest is a load error with Về trang chủ', () => {
    online(true);
    inShell(<LearnError error="boom" retry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(screen.queryByText(/Mã lỗi/u)).toBeNull();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute(
      'href',
      '/learn',
    );
  });

  it('a load error on /learn itself offers no Về trang chủ (it would reload the same page)', () => {
    online(true);
    vi.mocked(usePathname).mockReturnValueOnce('/learn');
    inShell(<LearnError error="boom" retry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(screen.queryByRole('link', { name: 'Về trang chủ' })).toBeNull();
  });
});
