import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import { ReadonlyURLSearchParams, useSearchParams } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import CompleteError from './complete/error';
import GrammarError from './grammar/error';
import PracticeError from './practice/error';
import VocabularyError from './vocabulary/error';

// UI-UP 2a2 Phần 0.2: a failing player screen keeps the `.w-focus` frame
// (root `.ex`: no sidebar on the web, no tab bar on mobile, learner-web.css
// and learner.css `:has(.app > .ex)`), with the Q436 sentences.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  // The top bar search (Q563) holds a router.
  useRouter: () => ({ push: vi.fn() }),
  usePathname: vi.fn(() => '/learn/lessons/7/practice'),
  useSearchParams: vi.fn(),
}));

// As in learn/layout.tsx: the boundary renders inside `.app`.
const inShell = (node: React.ReactNode) =>
  render(
    <LearnerToastProvider>
      <div className="app">{node}</div>
    </LearnerToastProvider>,
  );

const online = (value: boolean) =>
  vi.stubGlobal('navigator', { ...navigator, onLine: value });

describe('player error boundaries (lessons/[id]/…)', () => {
  beforeEach(() => {
    vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('practice, complete and the unit pages have their own error.tsx', () => {
    for (const dir of ['practice', 'complete', 'vocabulary', 'grammar'])
      expect(existsSync(join(__dirname, dir, 'error.tsx')), dir).toBe(true);
  });

  it.each([
    ['practice', PracticeError],
    ['complete', CompleteError],
  ])(
    '%s: focus frame, no top bar, Q436 server sentence, a way home',
    (_, Boundary) => {
      online(true);
      const error = Object.assign(new Error('hidden'), { digest: '42' });
      const { container } = inShell(<Boundary error={error} retry={vi.fn()} />);
      const main = screen.getByRole('main');
      expect(main).toHaveClass('ex');
      // The `:has(.app > .ex)` rules hide the sidebar and the tab bar.
      expect(container.querySelector('.app > .ex')).toBe(main);
      expect(screen.queryByRole('search')).toBeNull();
      expect(
        screen.getByRole('heading', { level: 1, name: 'Đã có lỗi xảy ra' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
      );
      expect(screen.getByText('Mã lỗi: 42')).toBeVisible();
      // The focus frame has no sidebar or tab bar: every error offers home.
      expect(
        screen.getByRole('link', { name: 'Về trang chủ' }),
      ).toHaveAttribute('href', '/learn');
    },
  );

  it('offline in the player still offers home next to Thử lại', () => {
    online(false);
    inShell(<PracticeError error={new Error('x')} retry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
    );
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toBeVisible();
  });

  it.each([
    ['vocabulary', VocabularyError],
    ['grammar', GrammarError],
  ])(
    '%s: a unit flow (?unit=) fails in the focus frame, the topic list in the web frame',
    (_, Boundary) => {
      online(true);
      vi.mocked(useSearchParams).mockReturnValueOnce(
        new ReadonlyURLSearchParams('unit=3'),
      );
      const { unmount } = inShell(<Boundary error="boom" retry={vi.fn()} />);
      expect(screen.getByRole('main')).toHaveClass('ex');
      expect(screen.queryByRole('search')).toBeNull();
      unmount();

      inShell(<Boundary error="boom" retry={vi.fn()} />);
      expect(screen.getByRole('main')).not.toHaveClass('ex');
      expect(screen.getByRole('search')).toBeInTheDocument();
    },
  );
});
