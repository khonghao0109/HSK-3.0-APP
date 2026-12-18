import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { cookieValue, redirect, session } = vi.hoisted(() => ({
  cookieValue: vi.fn<() => string | undefined>(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  session: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect }));
vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = name === 'hanlo_theme' ? cookieValue() : undefined;
        return value === undefined ? undefined : { value };
      },
    }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: session,
}));

import LearnerWelcomePage, { metadata } from './page';

async function html(): Promise<string> {
  return renderToString(await LearnerWelcomePage());
}

describe('learner home page `/` (Q540)', () => {
  beforeEach(() => {
    session.mockReset();
    session.mockResolvedValue({ state: 'unauthenticated', token: null });
    cookieValue.mockReset();
    redirect.mockClear();
  });

  it('redirects a signed-in learner to /learn', async () => {
    session.mockResolvedValue({
      state: 'learner',
      user: { id: 1 },
      token: 'token',
    });
    await expect(LearnerWelcomePage()).rejects.toThrow('redirect:/learn');
    expect(redirect).toHaveBeenCalledWith('/learn');
  });

  it('keeps the public title the a11y spec asserts', () => {
    expect(metadata.title).toEqual({
      absolute: 'Hán Lộ — Con đường chinh phục tiếng Trung',
    });
  });

  it('renders the chosen theme on the server, so the first paint has it', async () => {
    cookieValue.mockReturnValue('dark');
    expect(await html()).toMatch(/<div class="lp2" data-theme="dark"/u);
    cookieValue.mockReturnValue('purple');
    expect(await html()).not.toContain('data-theme');
    cookieValue.mockReturnValue(undefined);
    expect(await html()).not.toContain('data-theme');
  });

  it('is one complete tree without JavaScript: one main, one h1, the static 汉路', async () => {
    const host = document.createElement('div');
    host.innerHTML = await html();
    expect(host.querySelectorAll('main')).toHaveLength(1);
    expect(host.querySelectorAll('h1')).toHaveLength(1);
    expect(host.querySelectorAll('footer')).toHaveLength(1);
    expect(host.querySelector('.lp2-stage__hanzi')).toHaveTextContent('汉路');
    expect(host.querySelectorAll('.m-only, .is-wait')).toHaveLength(0);
    expect(host.querySelector('.lp2-hero__cta')).toHaveTextContent(
      'Bắt đầu học',
    );
  });
});
