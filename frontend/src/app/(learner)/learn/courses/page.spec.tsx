import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { getCourses } from '@/features/learner-course/course-service';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import LearnerCoursesPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-course/course-service', () => ({
  getCourses: vi.fn(),
  getCourse: vi.fn(),
}));

async function renderPage() {
  const element = await LearnerCoursesPage();
  return render(<LearnerToastProvider>{element}</LearnerToastProvider>);
}

describe('LearnerCoursesPage load error (UI-UP 2b2)', () => {
  beforeEach(() => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
  });

  it.each([
    [
      'a backend 5xx',
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
    ],
    [
      'a failed request',
      new TypeError('fetch failed'),
      'Không tải được nội dung. Vui lòng thử lại.',
    ],
  ])(
    'shows the shared error state for %s, Thử lại re-reads the page',
    async (_why, error, text) => {
      vi.mocked(getCourses).mockRejectedValue(error);
      await renderPage();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(text);
      expect(alert).toHaveClass('state');
      expect(screen.getByRole('link', { name: 'Thử lại' })).toHaveAttribute(
        'href',
        '/learn/courses',
      );
      expect(screen.queryByRole('list')).toBeNull();
    },
  );
});
