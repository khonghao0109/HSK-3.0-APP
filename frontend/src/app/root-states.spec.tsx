import { fireEvent, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import LearnerError from './(learner)/error';
import MissingLearnerPage from './(learner)/[...missing]/page';
import GlobalError from './global-error';
import RootNotFound from './not-found';

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('root states outside /admin (UI-UP 3b, Q436, Q438)', () => {
  it('an unmatched URL calls notFound() in the learner group, so it gets the learner page', () => {
    expect(() => MissingLearnerPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledOnce();
  });

  it('the root fallback says the Q414 sentences, never the AI assistant or an admin page', () => {
    render(<RootNotFound />);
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
    expect(document.body).not.toHaveTextContent(/AI|trợ lý|404/iu);
  });

  it('the two pages without the learner sheet keep its --lp-* colours', () => {
    const read = (file: string) =>
      readFileSync(join(__dirname, file), 'utf8').replace(/\s+/gu, ' ');
    const root = read('styles.css');
    const shell = read('(learner)/learner-shell.css');
    for (const [state, lp] of [
      ['navy', 'ink'],
      ['jade', 'accent'],
      ['canvas', 'bg'],
      ['card', 'card'],
      ['line', 'line'],
      ['text', 'text'],
      ['glow', 'glow'],
    ]) {
      const value = new RegExp(`--lp-${lp}: (light-dark\\(.+?\\));`, 'u').exec(
        shell,
      )?.[1];
      expect(value, lp).toBeDefined();
      expect(root, state).toContain(`--state-${state}: ${value};`);
    }
  });

  function renderError(error: Error & { digest?: string }) {
    // React warns about <html> inside the test container's <div>.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const retry = vi.fn();
    const { container } = render(<GlobalError error={error} retry={retry} />);
    return { retry, container };
  }

  it('global error: Vietnamese page, Q436 server sentence with its code, retry() on the button', () => {
    const { retry } = renderError(
      Object.assign(new Error('secret'), { digest: '2b91e0' }),
    );
    expect(document.querySelector('html[lang="vi"]')).not.toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Đã có lỗi xảy ra' }),
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Mã lỗi: 2b91e0');
    expect(document.body).not.toHaveTextContent('secret');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('the learner group boundary says the same and re-fetches with retry()', () => {
    const retry = vi.fn();
    render(
      <LearnerError
        error={Object.assign(new Error('secret'), { digest: '2b91e0' })}
        retry={retry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.Mã lỗi: 2b91e0',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('global error without a digest is a load error; offline wins', () => {
    renderError(new Error('boom'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    document.body.innerHTML = '';
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderError(Object.assign(new Error('boom'), { digest: 'x' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
    );
  });
});
