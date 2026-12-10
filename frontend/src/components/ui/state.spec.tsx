import { fireEvent, render, screen } from '@testing-library/react';
import Link from 'next/link';
import { describe, expect, it, vi } from 'vitest';

import { EmptyState, ErrorState, LoadingState } from './state';

// Mockups docs/ui_reference/web/state-{empty,loading,offline}.html; câu lỗi Q436.
describe('EmptyState', () => {
  it('shows icon, title, text and the action of an empty list', () => {
    const { container } = render(
      <EmptyState
        icon="heart"
        title="Chưa có từ nào được lưu"
        text="Lưu từ khi học hoặc tra từ để ôn lại sau."
      >
        <Link href="/learn/dictionary">Tra từ</Link>
      </EmptyState>,
    );
    expect(screen.getByText('Chưa có từ nào được lưu')).toHaveClass(
      'state__title',
    );
    expect(
      screen.getByText('Lưu từ khi học hoặc tra từ để ôn lại sau.'),
    ).toHaveClass('state__text');
    expect(
      screen.getByRole('link', { name: 'Tra từ' }).parentElement,
    ).toHaveClass('state__actions');
    expect(container.querySelector('.state__icon use')).toHaveAttribute(
      'href',
      '#i-heart',
    );
  });
});

describe('ErrorState (Q436)', () => {
  it.each([
    [
      'offline',
      'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
      'wifi-off',
    ],
    ['load', 'Không tải được nội dung. Vui lòng thử lại.', 'alert-triangle'],
    [
      'server',
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
      'alert-triangle',
    ],
  ] as const)(
    '%s: one alert with the Q436 sentence and Thử lại',
    (kind, sentence, icon) => {
      const retry = vi.fn();
      const { container } = render(<ErrorState kind={kind} onRetry={retry} />);
      expect(screen.getByRole('alert')).toHaveTextContent(sentence);
      expect(container.querySelector('.state__icon use')).toHaveAttribute(
        'href',
        `#i-${icon}`,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
      expect(retry).toHaveBeenCalledTimes(1);
    },
  );

  it('server shows the error code when there is one', () => {
    render(
      <ErrorState kind="server" code="500-1d7c90" onRetry={() => undefined} />,
    );
    expect(screen.getByText('Mã lỗi: 500-1d7c90')).toBeInTheDocument();
  });

  it('load offers Về trang chủ only when given a home link', () => {
    const { rerender } = render(
      <ErrorState kind="load" onRetry={() => undefined} />,
    );
    expect(screen.queryByRole('link', { name: 'Về trang chủ' })).toBeNull();
    rerender(
      <ErrorState kind="load" homeHref="/learn" onRetry={() => undefined} />,
    );
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute(
      'href',
      '/learn',
    );
  });
});

describe('LoadingState', () => {
  it('is one busy status region named for screen readers, with skeleton lines hidden from them', () => {
    const { container } = render(
      <LoadingState label="Đang tải chi tiết bài học" />,
    );
    const region = screen.getByRole('status', {
      name: 'Đang tải chi tiết bài học',
    });
    expect(region).toHaveAttribute('aria-busy', 'true');
    const lines = container.querySelectorAll('.skeleton');
    expect(lines.length).toBe(3);
    for (const line of lines)
      expect(line).toHaveAttribute('aria-hidden', 'true');
  });

  it('defaults the name to Đang tải nội dung', () => {
    render(<LoadingState />);
    expect(
      screen.getByRole('status', { name: 'Đang tải nội dung' }),
    ).toBeInTheDocument();
  });
});
