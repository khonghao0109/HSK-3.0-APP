import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import MissingLearnPage from './learn/[...missing]/page';
import LearnNotFound from './learn/not-found';
import LearnerNotFound from './not-found';

vi.mock('next/navigation', () => ({
  // The top bar search (Q563) holds a router.
  useRouter: () => ({ push: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

describe('learner not-found (Q414)', () => {
  it.each([
    ['(learner)', LearnerNotFound],
    ['(learner)/learn', LearnNotFound],
  ])('%s/not-found shows the Q414 page with a link to /learn', (_, Page) => {
    render(
      <LearnerToastProvider>
        <Page />
      </LearnerToastProvider>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
    ).toBeVisible();
    expect(
      screen.getByText('Trang bạn mở không tồn tại hoặc đã bị gỡ.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Về Trang chủ' })).toHaveAttribute(
      'href',
      '/learn',
    );
    expect(document.body).not.toHaveTextContent(/AI|trợ lý/iu);
  });

  it('an unmatched /learn/... URL calls notFound()', () => {
    expect(() => MissingLearnPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
