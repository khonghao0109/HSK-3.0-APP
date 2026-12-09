import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

import ConversationPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/learn/assistant/new',
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-ai/ai-status-server', () => ({
  readAiAvailable: vi.fn(),
}));

const open = (id: string) =>
  ConversationPage({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(getServerLearnerSession).mockResolvedValue({
    state: 'learner',
    user: { id: 1, email: 'a@b.c', role: 'user' },
    token: 'learner-token',
  } as never);
  vi.mocked(readAiAvailable).mockResolvedValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

describe('/learn/assistant/[id]', () => {
  it.each([
    '0',
    '-1',
    '1.5',
    'abc',
    'New',
    'new1',
    '01',
    '1234567890',
    '12345678901',
  ])('is not found for id %s', async (id) => {
    await expect(open(id)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is not found when the chat is not available', async () => {
    vi.mocked(readAiAvailable).mockResolvedValue(false);
    await expect(open('5')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('sends a visitor without a session to sign-in', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(open('5')).rejects.toThrow('NEXT_REDIRECT:/sign-in');
  });

  it('opens a new chat for new, without a history read', async () => {
    render(await open('new'));
    expect(
      screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' }),
    ).toBeVisible();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes('/messages')),
    ).toEqual([]);
  });

  it('reads the conversation history', async () => {
    render(await open('5'));
    expect(
      screen.getByRole('heading', { name: 'Trợ lý Hán Lộ' }),
    ).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      '/api/learner/ai/conversations/5/messages?order=desc&limit=20',
      expect.anything(),
    );
  });
});
