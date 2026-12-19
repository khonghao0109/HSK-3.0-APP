import { render, screen } from '@testing-library/react';
import { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerSidebar } from './learner-sidebar';
import { LearnerTabBar } from './learner-tab-bar';
import { LearnerToastProvider } from './learner-toast';

// W-09 (TL 11/12/2026): no learn/loading.tsx, which would stream every
// /learn/* page with status 200; a link waiting for its page shows a bar.
vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/learn') }));
vi.mock('next/link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/link')>()),
  useLinkStatus: vi.fn(() => ({ pending: false })),
}));

function renderNav() {
  render(
    <LearnerToastProvider>
      <LearnerSidebar ai={false} learner={null} />
      <LearnerTabBar />
    </LearnerToastProvider>,
  );
  return screen.getAllByRole('navigation', { name: 'Điều hướng chính' });
}

describe('NavPending in the sidebar and the tab bar', () => {
  beforeEach(() => {
    vi.mocked(usePathname).mockReturnValue('/learn');
    vi.mocked(useLinkStatus).mockReturnValue({ pending: false });
  });

  it('every main navigation link carries a hidden bar, idle while no page is loading', () => {
    for (const nav of renderNav()) {
      const links = nav.querySelectorAll('a');
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        const bar = link.querySelector('.nav-pending');
        expect(bar, link.textContent ?? '').not.toBeNull();
        expect(bar).toHaveAttribute('aria-hidden', 'true');
        expect(bar).not.toHaveClass('is-pending');
      }
    }
  });

  it('a link whose page is loading shows its bar, without changing its name', () => {
    vi.mocked(useLinkStatus).mockReturnValue({ pending: true });
    const [sidebar] = renderNav();
    const link = screen.getAllByRole('link', { name: 'Lộ trình học' })[0];
    expect(sidebar).toContainElement(link ?? null);
    expect(link?.querySelector('.nav-pending')).toHaveClass('is-pending');
  });
});
