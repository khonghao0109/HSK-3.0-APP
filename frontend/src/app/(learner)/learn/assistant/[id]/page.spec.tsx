import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readAiAvailable,
  readAiStatus,
} from '@/features/learner-ai/ai-status-server';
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
  readAiStatus: vi.fn(),
}));

const open = (
  id: string,
  query: Record<string, string | string[] | undefined> = {},
) =>
  ConversationPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(query),
  });

/** The layout reads `readAiAvailable`, the pages `readAiStatus`. */
function access(available: boolean | null) {
  vi.mocked(readAiAvailable).mockResolvedValue(available === true);
  vi.mocked(readAiStatus).mockResolvedValue(
    available === null ? null : ({ available } as never),
  );
}

beforeEach(() => {
  vi.mocked(getServerLearnerSession).mockResolvedValue({
    state: 'learner',
    user: { id: 1, email: 'a@b.c', role: 'user' },
    token: 'learner-token',
  } as never);
  access(true);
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

  it('throws when the AI status cannot be read (Q560: error page, not 404)', async () => {
    access(null);
    await expect(open('5')).rejects.toThrow('AI status unavailable');
  });

  it.each(['5', 'new'])(
    'sends chat %s to the locked page without AI access (Q560)',
    async (id) => {
      access(false);
      await expect(open(id)).rejects.toThrow('NEXT_REDIRECT:/learn/assistant');
    },
  );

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

  it.each([
    [
      { attemptId: '8', questionKey: 'q3', n: '3' },
      'Đang hỏi về Câu 3 của bài thi.',
      '/learn/exam/attempts/8/review?q=3#q-3',
    ],
    [
      { exerciseAttemptId: '4', n: '2', lessonId: '6' },
      'Đang hỏi về Câu 2 của bài luyện tập.',
      '/learn/lessons/6/practice',
    ],
  ])('opens a new chat about %o', async (query, line, back) => {
    render(await open('new', query));
    expect(screen.getByText(line)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Quay lại' })).toHaveAttribute(
      'href',
      back,
    );
  });

  it.each([
    { attemptId: '8', questionKey: 'x3', n: '3' },
    { attemptId: '8', questionKey: 'q3' },
    { exerciseAttemptId: '4', n: '2' },
    { attemptId: '8', questionKey: 'q3', n: '3', exerciseAttemptId: '4' },
    { attemptId: ['8', '9'], questionKey: 'q3', n: '3' },
  ])('is not found for a wrong ask %o', async (query) => {
    await expect(open('new', query)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('ignores the query of a saved conversation', async () => {
    render(await open('5', { attemptId: 'x' }));
    expect(screen.queryByText(/^Đang hỏi về/u)).toBeNull();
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
