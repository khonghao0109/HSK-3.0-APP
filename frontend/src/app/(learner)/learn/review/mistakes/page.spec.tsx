import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import MistakesPage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/learn/review/mistakes',
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));

describe('Sổ lỗi page (M3.6 Pha 2a)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
  });

  it('is titled Sổ lỗi', () => {
    expect(metadata.title).toBe('Sổ lỗi');
  });

  it('sends a visitor without a learner session to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(MistakesPage()).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });

  it('reads the summary and the first page through the BFF', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'a@b.c', role: 'user' },
      token: 'learner-token',
    } as never);
    render(<LearnerToastProvider>{await MistakesPage()}</LearnerToastProvider>);
    expect(screen.getByText('Đang tải sổ lỗi')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/learner/mistakes/summary?status=open',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/learner/mistakes?page=1&limit=20&status=open',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });
});
