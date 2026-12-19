import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('matchMedia', () =>
  Object.assign(new EventTarget(), { matches: true }),
);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'dark' }) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

import ForgotPasswordPage from './page';

describe('forgot-password page — khung auth dùng chung (Q546)', () => {
  it('renders the form only once: 1 email input and 1 submit button', async () => {
    const { container } = render(await ForgotPasswordPage());
    expect(container.querySelectorAll('input')).toHaveLength(1);
    expect(container.querySelectorAll('input[name="email"]')).toHaveLength(1);
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
  });

  it('stands in the shared frame with the theme of the cookie (Q546)', async () => {
    const html = renderToString(await ForgotPasswordPage());
    expect(html).toContain('class="lp2 au" data-theme="dark"');
    expect(html).toContain('Tài khoản của bạn được bảo vệ');
    expect(html).toMatch(
      /<a class="wa-back" href="\/sign-in">.*Quay lại đăng nhập/u,
    );
  });
});
