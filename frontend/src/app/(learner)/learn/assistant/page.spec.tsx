import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import AssistantLayout, { generateMetadata } from './layout';
import AssistantPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/learn/assistant',
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-ai/ai-status-server', () => ({
  readAiAvailable: vi.fn(),
}));

const learner = {
  state: 'learner',
  user: { id: 1, email: 'a@b.c', role: 'user' },
  token: 'learner-token',
} as const;

beforeEach(() => {
  vi.mocked(getServerLearnerSession).mockResolvedValue(learner as never);
  vi.mocked(readAiAvailable).mockResolvedValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

describe('/learn/assistant', () => {
  it('sends a visitor without a session to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(AssistantPage()).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });

  it('is not found when the chat is not available', async () => {
    vi.mocked(readAiAvailable).mockResolvedValue(false);
    await expect(AssistantPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the head, the list and the idle panel without a composer', async () => {
    const page = await AssistantPage();
    render(
      <LearnerToastProvider>
        {await AssistantLayout({ children: page })}
      </LearnerToastProvider>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Trợ lý AI' }),
    ).toBeVisible();
    expect(
      screen.getByText('Hỏi về từ vựng, ngữ pháp trong bài học.'),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Hội thoại của bạn' }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Trợ lý Hán Lộ' }),
    ).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      '/api/learner/ai/conversations?limit=20',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(
      screen.queryByRole('textbox', { name: 'Câu hỏi cho trợ lý' }),
    ).toBeNull();
    // Narrow (no matchMedia match): no hidden chat, so no status read.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await generateMetadata()).toEqual({ title: 'Trợ lý AI' });
  });

  it('renders nothing of the chat when it is not available', async () => {
    vi.mocked(readAiAvailable).mockResolvedValue(false);
    const { container } = render(
      await AssistantLayout({ children: <p>khác</p> }),
    );
    expect(container).toHaveTextContent(/^khác$/u);
    expect(fetch).not.toHaveBeenCalled();
    expect(await generateMetadata()).toEqual({});
  });
});
