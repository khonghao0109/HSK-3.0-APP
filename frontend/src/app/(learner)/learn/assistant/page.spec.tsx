import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readAiAvailable,
  readAiStatus,
} from '@/features/learner-ai/ai-status-server';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import AssistantLayout, { metadata } from './layout';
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
  readAiStatus: vi.fn(),
}));

const learner = {
  state: 'learner',
  user: { id: 1, email: 'a@b.c', role: 'user' },
  token: 'learner-token',
} as const;

/** The layout reads `readAiAvailable`, the pages `readAiStatus`. */
function access(available: boolean | null) {
  vi.mocked(readAiAvailable).mockResolvedValue(available === true);
  vi.mocked(readAiStatus).mockResolvedValue(
    available === null ? null : ({ available } as never),
  );
}

beforeEach(() => {
  vi.mocked(getServerLearnerSession).mockResolvedValue(learner as never);
  access(true);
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
    expect(metadata).toEqual({ title: 'Trợ lý AI' });
  });

  it('throws when the AI status cannot be read (Q560: error page, not 404)', async () => {
    access(null);
    await expect(AssistantPage()).rejects.toThrow('AI status unavailable');
  });

  it('shows the locked page without AI access (Q560)', async () => {
    access(false);
    const page = await AssistantPage();
    render(
      <LearnerToastProvider>
        {await AssistantLayout({ children: page })}
      </LearnerToastProvider>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: /^Trợ lý AI/u }),
    ).toHaveTextContent('Trợ lý AI Đang thử nghiệm');
    expect(
      screen.getByText('Hỏi về từ vựng, ngữ pháp trong bài học.'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.',
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('heading', { name: 'Hội thoại của bạn' }),
    ).toBeNull();
    // No list, no chat: nothing is read or created.
    expect(fetch).not.toHaveBeenCalled();
  });
});
