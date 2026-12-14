import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SectionLoadError } from './section-load-error';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  router.refresh.mockClear();
  render(
    <section aria-label="Khối" tabIndex={-1}>
      <SectionLoadError />
    </section>,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function retry() {
  const button = screen.getByRole('button', { name: 'Thử lại' });
  button.focus();
  fireEvent.click(button);
}

describe('SectionLoadError (UI-UP 2b3, Q436)', () => {
  it('"Thử lại" re-reads on the server and parks focus on the section, which outlives the error', () => {
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    retry();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('region', { name: 'Khối' })).toHaveFocus();
    // Failed again: a new alert, so it is read again.
    expect(screen.getByRole('alert')).not.toBe(alert);
  });

  it('offline it says so and keeps the page: router.refresh() would leave it for the browser error page', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    retry();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
    );
    expect(screen.getByRole('region', { name: 'Khối' })).toHaveFocus();
  });
});
