import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { loadMistakeSession } from '@/features/learner-mistakes/mistakes-session-loader';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import MistakesSessionPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-mistakes/mistakes-session-loader', () => ({
  loadMistakeSession: vi.fn(),
}));
vi.mock('@/features/learner-ai/ai-status-server', () => ({
  readAiAvailable: vi.fn(() => Promise.resolve(false)),
}));

const learner = {
  state: 'learner',
  user: { id: 1, email: 'a@b.c', role: 'user' },
  token: 'tok',
} as never;
const query = (value: Record<string, string>) => Promise.resolve(value);

describe('Ôn câu sai page (M3.6 Pha 2b)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends a visitor without a learner session to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(
      MistakesSessionPage({ searchParams: query({}) }),
    ).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });

  it('builds the queue from the parsed params', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue(learner);
    vi.mocked(loadMistakeSession).mockResolvedValue([]);
    render(
      await MistakesSessionPage({
        searchParams: query({ start: '42', lessonId: '7', levelCode: 'bad' }),
      }),
    );
    expect(loadMistakeSession).toHaveBeenCalledWith('tok', {
      start: 42,
      lessonId: 7,
      levelCode: null,
    });
    expect(
      screen.getByRole('heading', { name: 'Không có câu sai nào để ôn.' }),
    ).toBeInTheDocument();
  });

  it('shows the Q436 error with Thử lại when the queue cannot be read', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue(learner);
    vi.mocked(loadMistakeSession).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
    );
    render(await MistakesSessionPage({ searchParams: query({}) }));
    expect(screen.getByText('Mã lỗi: 503')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('goes to /consent on a consent 403', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue(learner);
    vi.mocked(loadMistakeSession).mockRejectedValue(
      new BackendRequestError({
        ...normalizeApiFailure({ status: 403 }),
        code: 'CONSENT_REQUIRED',
      }),
    );
    await expect(
      MistakesSessionPage({ searchParams: query({}) }),
    ).rejects.toThrow(
      'NEXT_REDIRECT:/consent?returnTo=%2Flearn%2Freview%2Fmistakes',
    );
  });
});
