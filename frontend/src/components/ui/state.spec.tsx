import { fireEvent, render, screen } from '@testing-library/react';
import Link from 'next/link';
import { describe, expect, it, vi } from 'vitest';

import { EmptyState, ErrorState, LoadingState, loadErrorKind } from './state';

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

describe('EmptyState heading (UI-UP 2b1)', () => {
  it('renders the title as the heading level a page asks for', () => {
    render(
      <EmptyState icon="layers" title="Không có thẻ đến hạn" heading="h2" />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Không có thẻ đến hạn' }),
    ).toHaveClass('state__title');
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

describe('ErrorState retry link (UI-UP 2b2)', () => {
  it('retries with a link when a server page re-reads on navigation', () => {
    render(<ErrorState kind="server" retryHref="/learn/exam?page=2" />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.getByRole('link', { name: 'Thử lại' })).toHaveAttribute(
      'href',
      '/learn/exam?page=2',
    );
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

describe('LoadingState', () => {
  it('announces its label as text inside the status region, with skeleton lines hidden', () => {
    const { container } = render(
      <LoadingState label="Đang tải chi tiết bài học" />,
    );
    const region = screen.getByRole('status');
    // A screen reader reads the live region's text, not its aria-label.
    expect(region).toHaveTextContent('Đang tải chi tiết bài học');
    // aria-busy="true" that never turns false keeps the region silent.
    expect(region).not.toHaveAttribute('aria-busy');
    const lines = container.querySelectorAll('.skeleton');
    expect(lines.length).toBe(3);
    for (const line of lines)
      expect(line).toHaveAttribute('aria-hidden', 'true');
  });

  it('defaults the text to Đang tải nội dung', () => {
    render(<LoadingState />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải nội dung');
  });
});

describe('loadErrorKind (Q436, UI-UP 2b1)', () => {
  it('is offline when the browser is offline, a load error otherwise', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get');
    online.mockReturnValue(false);
    expect(loadErrorKind()).toBe('offline');
    online.mockReturnValue(true);
    expect(loadErrorKind()).toBe('load');
    online.mockRestore();
  });
});
