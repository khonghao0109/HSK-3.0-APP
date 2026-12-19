import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('matchMedia', () =>
  Object.assign(new EventTarget(), { matches: true }),
);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'dark' }) }),
}));

import ResetPasswordPage from './page';

const TOKEN = 'page-spec-token-aaaaaaaaaaaaaaaaaaaaaaaaaaa';

async function open(url: string) {
  window.history.replaceState(null, '', url);
  return render(await ResetPasswordPage());
}

describe('reset-password page — khung auth dùng chung (Q546)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('renders the form only once when the link carries a token', async () => {
    const { container } = await open(`/reset-password#token=${TOKEN}`);
    await screen.findByLabelText('Mật khẩu mới');
    expect(container.querySelectorAll('input')).toHaveLength(1);
    expect(container.querySelectorAll('input[name="password"]')).toHaveLength(
      1,
    );
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
  });

  it('keeps the mobile invalid view (no form) when the link has no token', async () => {
    const { container } = await open('/reset-password');
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(0);
    expect(container).toHaveTextContent('Liên kết không còn hiệu lực');
  });

  it('stands in the shared frame with the theme of the cookie (Q546)', async () => {
    const html = renderToString(await ResetPasswordPage());
    expect(html).toContain('class="lp2 au" data-theme="dark"');
    expect(html).toContain('Tài khoản của bạn được bảo vệ');
    expect(html).toMatch(
      /<a class="wa-back" href="\/sign-in">.*Quay lại đăng nhập/u,
    );
  });
});
