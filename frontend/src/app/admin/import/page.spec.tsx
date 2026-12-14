import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadDataSources } from '@/features/exercise-import/exercise-import-service';

import ImportPage from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/exercise-import/exercise-import-service', () => ({
  loadDataSources: vi.fn(),
}));
vi.mock('@/features/auth/session-redirect', () => ({
  redirectToSessionLogin: vi.fn(),
}));
vi.mock('../admin-import.css', () => ({}));

function pageFor(type?: string) {
  return ImportPage({
    searchParams: Promise.resolve(type ? { type } : {}),
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ImportPage — loại dữ liệu theo URL (M5.4)', () => {
  it('đổi ?type cùng route thì màn đổi loại theo URL (không giữ state cũ)', async () => {
    vi.mocked(loadDataSources).mockResolvedValue({ data: [] } as never);

    const { rerender } = render(await pageFor('question'));
    expect(screen.getByLabelText('Loại dữ liệu')).toHaveValue('question');

    // Điều hướng mềm về /admin/import (mục sidebar): RSC render lại, client giữ cây.
    rerender(await pageFor());
    expect(screen.getByLabelText('Loại dữ liệu')).toHaveValue('exercise');

    rerender(await pageFor('question'));
    expect(screen.getByLabelText('Loại dữ liệu')).toHaveValue('question');
  });
});
