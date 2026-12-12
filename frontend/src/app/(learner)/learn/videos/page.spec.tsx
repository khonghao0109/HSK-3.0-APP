import { render, screen, within } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/learn/videos',
}));
// A client navigation would mark the anchor: the player page must load in full.
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => createElement('a', { href, 'data-next-link': '', ...rest }, children),
}));
vi.mock('@/features/learner-shell/learner-web-topbar', () => ({
  LearnerWebTopbar: () => null,
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: async () => ({ state: 'learner', token: 'token' }),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getPublicLevels: vi.fn(async () => [
    {
      id: 1,
      code: 'HSK1',
      name: 'HSK 1',
      orderIndex: 1,
      minBand: 1,
      maxBand: 1,
    },
  ]),
}));
vi.mock('@/features/learner-videos/video-service', () => ({
  getLearnerVideos: vi.fn(async () => ({
    success: true,
    data: [
      {
        id: 7,
        title: 'Chào hỏi cơ bản',
        channel: 'Hán Lộ Daily',
        description: null,
        youtubeVideoId: 'dQw4w9WgXcQ',
        level: { id: 1, code: 'HSK1', name: 'HSK 1' },
        subtitleDurationMs: 402_000,
        lineCount: 3,
      },
    ],
    meta: { page: 1, limit: 24, total: 1, totalPages: 1 },
  })),
}));

import { redirect } from 'next/navigation';

import { getLearnerVideos } from '@/features/learner-videos/video-service';
import { getPublicLevels } from '@/features/onboarding/onboarding-service';

import LearnerVideosPage from './page';

describe('/learn/videos', () => {
  it('opens a player with a full page load, so its own CSP (frame-src) applies', async () => {
    render(await LearnerVideosPage({ searchParams: Promise.resolve({}) }));
    const card = screen.getByRole('link', {
      name: 'Chào hỏi cơ bản, HSK 1, thời lượng 06:42, Hán Lộ Daily',
    });
    expect(card).toHaveAttribute('href', '/learn/videos/7');
    expect(card).not.toHaveAttribute('data-next-link');
    expect(within(card).getByText('06:42')).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/lượt xem/u);
    expect(card.querySelector('img')).toBeNull();
  });

  it('shows every public level as a chip, with "Tất cả" current by default', async () => {
    render(await LearnerVideosPage({ searchParams: Promise.resolve({}) }));
    const chips = screen.getByRole('group', { name: 'Lọc video theo cấp HSK' });
    expect(within(chips).getByRole('link', { name: 'Tất cả' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(chips).getByRole('link', { name: 'HSK 1' })).toHaveAttribute(
      'href',
      '/learn/videos?level=HSK1',
    );
  });

  it('reads /levels once per render, also with a level filter', async () => {
    vi.mocked(getPublicLevels).mockClear();
    render(
      await LearnerVideosPage({
        searchParams: Promise.resolve({ level: 'HSK1', page: '1' }),
      }),
    );
    expect(getPublicLevels).toHaveBeenCalledTimes(1);
  });

  it.each(['2.5', '0', '-3', 'abc', '1e3'])(
    'reads ?page=%s as page 1 (whole numbers from 1 only)',
    async (page) => {
      vi.mocked(getLearnerVideos).mockClear();
      await LearnerVideosPage({ searchParams: Promise.resolve({ page }) });
      expect(getLearnerVideos).toHaveBeenCalledWith('token', {
        levelId: null,
        page: 1,
      });
    },
  );

  it('sends a page past the last one to the last page', async () => {
    vi.mocked(redirect).mockClear();
    await LearnerVideosPage({
      searchParams: Promise.resolve({ level: 'HSK1', page: '99' }),
    });
    expect(redirect).toHaveBeenCalledWith('/learn/videos?level=HSK1');
  });
});
