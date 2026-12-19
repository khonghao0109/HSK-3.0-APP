import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { session } = vi.hoisted(() => ({ session: vi.fn() }));

vi.stubGlobal('matchMedia', () =>
  Object.assign(new EventTarget(), { matches: true }),
);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'dark' }) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: session,
}));

import VerifyEmailPage from './page';

async function renderPage() {
  session.mockResolvedValue({ state: 'unauthenticated', token: null });
  return render(await VerifyEmailPage());
}

describe('verify-email page — khung auth dùng chung (Q546)', () => {
  beforeEach(() => {
    session.mockReset();
  });

  it('has no form control: the page only ever shows the state actions', async () => {
    const { container } = await renderPage();
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(0);
  });

  it('stands in the shared frame with the theme of the cookie (Q546)', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    const html = renderToString(await VerifyEmailPage());
    expect(html).toContain('class="lp2 au" data-theme="dark"');
    expect(html).toContain('Học tiếng Trung theo lộ trình HSK 3.0');
  });
});
