import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { redirect, session } = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  session: vi.fn(),
}));

vi.stubGlobal('matchMedia', () =>
  Object.assign(new EventTarget(), { matches: true }),
);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'dark' }) }),
}));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: session,
}));
// The real form is covered by learner-login-form.spec.tsx; this mock only
// needs to pass the new `switchLink` slot through (M2.10c).
vi.mock('@/features/learner-auth/learner-login-form', () => ({
  LearnerLoginForm: ({
    nextPath,
    switchLink,
  }: {
    nextPath?: string;
    switchLink?: ReactNode;
  }) => (
    <>
      <p data-testid="next">{nextPath ?? 'none'}</p>
      {switchLink}
    </>
  ),
}));

import LearnerSignInPage from './page';

const page = (next?: string | string[], anchor?: string | string[]) =>
  LearnerSignInPage({ searchParams: Promise.resolve({ next, anchor }) });

describe('sign-in page next parameter (Q73)', () => {
  beforeEach(() => {
    redirect.mockClear();
    session.mockReset();
  });

  it('passes /verify-email to the form only for next=verify-email', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page('verify-email'));
    expect(screen.getByTestId('next')).toHaveTextContent('/verify-email');
  });

  it('passes /learn/profile to the form only for the exact next=/learn/profile (F3, Q468)', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page('/learn/profile'));
    expect(screen.getByTestId('next')).toHaveTextContent('/learn/profile');
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    'https://evil.example/learn/profile',
    '//evil.example/learn/profile',
    '/learn/profile/../admin',
    '/learn/profile?x=1',
    '/learn/profile#nhac-hoc',
    'learn/profile',
    '/learn',
    'verify-email/../admin',
    '/verify-email',
    'VERIFY-EMAIL',
    undefined,
  ])('ignores next=%s', async (next) => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page(next));
    expect(screen.getByTestId('next')).toHaveTextContent('none');
  });

  it('keeps the reminder section anchor only for anchor=nhac-hoc on /learn/profile (R7)', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page('/learn/profile', 'nhac-hoc'));
    expect(screen.getByTestId('next')).toHaveTextContent(
      '/learn/profile#nhac-hoc',
    );
  });

  it.each([
    ['/learn/profile', 'NHAC-HOC', '/learn/profile'],
    ['/learn/profile', 'nhac-hoc#x', '/learn/profile'],
    ['/learn/profile', '#nhac-hoc', '/learn/profile'],
    ['/learn/profile', 'evil', '/learn/profile'],
    ['/learn/profile', ['nhac-hoc', 'nhac-hoc'], '/learn/profile'],
    ['verify-email', 'nhac-hoc', '/verify-email'],
    ['//evil.example', 'nhac-hoc', 'none'],
    ['/%2F%2Fevil.example', 'nhac-hoc', 'none'],
    ['/\\evil.example', 'nhac-hoc', 'none'],
    ['\\\\evil.example', undefined, 'none'],
    ['%2Flearn%2Fprofile', 'nhac-hoc', 'none'],
  ])('next=%s anchor=%s gives %s (R7)', async (next, anchorParam, shown) => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page(next, anchorParam));
    expect(screen.getByTestId('next')).toHaveTextContent(shown);
  });

  it('sends a signed-in learner straight to the reminder section (R7)', async () => {
    session.mockResolvedValue({
      state: 'learner',
      user: { id: 2, email: 'l@x.test', role: 'user' },
      token: 't',
    });
    await expect(page('/learn/profile', 'nhac-hoc')).rejects.toThrow(
      'redirect:/learn/profile#nhac-hoc',
    );
  });

  it('ignores a repeated next parameter', async () => {
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    render(await page(['verify-email', 'verify-email']));
    expect(screen.getByTestId('next')).toHaveTextContent('none');
  });

  it('sends a signed-in learner to /verify-email for next=verify-email', async () => {
    session.mockResolvedValue({
      state: 'learner',
      user: { id: 2, email: 'l@x.test', role: 'user' },
      token: 't',
    });
    await expect(page('verify-email')).rejects.toThrow(
      'redirect:/verify-email',
    );
  });

  it('sends a signed-in learner to /learn/profile for next=/learn/profile (F3)', async () => {
    session.mockResolvedValue({
      state: 'learner',
      user: { id: 2, email: 'l@x.test', role: 'user' },
      token: 't',
    });
    await expect(page('/learn/profile')).rejects.toThrow(
      'redirect:/learn/profile',
    );
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '//evil.example/learn/profile',
    '/learn/profile/../admin',
  ])('sends a signed-in learner to /learn for next=%s', async (next) => {
    session.mockResolvedValue({
      state: 'learner',
      user: { id: 2, email: 'l@x.test', role: 'user' },
      token: 't',
    });
    await expect(page(next)).rejects.toThrow('redirect:/learn');
    expect(redirect).toHaveBeenCalledWith('/learn');
  });
});

describe('sign-in page — khung auth dùng chung (Q546)', () => {
  beforeEach(() => {
    redirect.mockClear();
    session.mockReset();
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
  });

  it('stands in the shared frame with the theme of the cookie (Q546)', async () => {
    const html = renderToString(await page());
    expect(html).toContain('class="lp2 au" data-theme="dark"');
    expect(html).toContain('Học tiếng Trung theo lộ trình HSK 3.0');
  });

  it('adds the web-only switch link to sign-up (mẫu .wa-switch)', async () => {
    const { container } = render(await page());
    const switchLine = container.querySelector('p.wa-switch');
    expect(switchLine).toHaveClass('w-only');
    expect(switchLine).toHaveTextContent('Chưa có tài khoản?');
    expect(switchLine?.querySelector('a')?.getAttribute('href')).toBe(
      '/sign-up',
    );
  });
});
