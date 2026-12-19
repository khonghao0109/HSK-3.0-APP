import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { redirect, session, legalDocuments } = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  session: vi.fn(),
  legalDocuments: vi.fn(),
}));

vi.stubGlobal('matchMedia', () =>
  Object.assign(new EventTarget(), { matches: true }),
);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'dark' }) }),
}));
vi.mock('next/navigation', () => ({
  redirect,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: session,
}));
vi.mock('@/features/legal/legal-documents-service', () => ({
  getCurrentLegalDocuments: legalDocuments,
}));

import LearnerSignUpPage from './page';

async function renderPage() {
  session.mockResolvedValue({ state: 'unauthenticated', token: null });
  legalDocuments.mockResolvedValue([]);
  return render(await LearnerSignUpPage({ searchParams: Promise.resolve({}) }));
}

describe('sign-up page — khung auth dùng chung (Q546)', () => {
  beforeEach(() => {
    redirect.mockClear();
    session.mockReset();
    legalDocuments.mockReset();
  });

  it('renders the form only once: 2 inputs (email, password) and 1 submit button', async () => {
    const { container } = await renderPage();
    // Q188 adds the one mandatory legal checkbox.
    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(
      1,
    );
    expect(container.querySelectorAll('input[name="email"]')).toHaveLength(1);
    expect(container.querySelectorAll('input[name="password"]')).toHaveLength(
      1,
    );
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
  });

  it('stands in the shared frame with the theme of the cookie (Q546)', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    legalDocuments.mockResolvedValue([]);
    const html = renderToString(
      await LearnerSignUpPage({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('class="lp2 au" data-theme="dark"');
    expect(html).toContain('Học tiếng Trung theo lộ trình HSK 3.0');
  });

  it('adds the web-only switch link to sign-in in DOM order before the legal links (mẫu .wa-switch)', async () => {
    const { container } = await renderPage();
    const switchLine = container.querySelector('p.wa-switch');
    expect(switchLine).toHaveClass('w-only');
    expect(switchLine).toHaveTextContent('Đã có tài khoản?');
    expect(switchLine?.querySelector('a')?.getAttribute('href')).toBe(
      '/sign-in',
    );

    const social = container.querySelector('.auth__social')!;
    const terms = container.querySelector('.auth__terms')!;
    const children = [
      ...container.querySelector('main')!.querySelectorAll('*'),
    ];
    // Q439: the mandatory checkbox comes first, above the submit button.
    expect(children.indexOf(terms)).toBeLessThan(children.indexOf(social));
    expect(children.indexOf(social)).toBeLessThan(
      children.indexOf(switchLine as Element),
    );
  });
  it('reads the current legal versions on the server (M1.7b2)', async () => {
    await renderPage();
    expect(legalDocuments).toHaveBeenCalledTimes(1);
  });

  it('still renders the unticked mandatory checkbox when the read fails', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    legalDocuments.mockRejectedValue(new Error('backend down'));
    const { container } = render(
      await LearnerSignUpPage({ searchParams: Promise.resolve({}) }),
    );
    const checkbox =
      container.querySelector<HTMLInputElement>('input#accept-legal');
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(false);
    expect(checkbox?.required).toBe(true);
  });

  it('does not start Google/Facebook sign-up with documents it could not read (R3)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    legalDocuments.mockRejectedValue(new Error('backend down'));
    render(await LearnerSignUpPage({ searchParams: Promise.resolve({}) }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Tiếp tục với Google' }),
    );
    expect(
      await screen.findByText(
        'Không mở được trang đăng nhập. Vui lòng thử lại.',
      ),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('logs a failed legal read on the server without the error text (M1.7b2 B2a)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    legalDocuments.mockRejectedValue(
      Object.assign(new Error('secret@example.test'), { status: 503 }),
    );
    render(await LearnerSignUpPage({ searchParams: Promise.resolve({}) }));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      '[sign-up] current legal versions read failed',
      { status: 503 },
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret@');
    log.mockRestore();
  });

  it('passes a ?oauth= code from a failed Google/Facebook sign-up to the form (M2.1e)', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    legalDocuments.mockResolvedValue([]);
    render(
      await LearnerSignUpPage({
        searchParams: Promise.resolve({ oauth: 'OAUTH_EMAIL_REQUIRED' }),
      }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Facebook chưa cho Hán Lộ xem email của bạn.',
    );
  });
});
