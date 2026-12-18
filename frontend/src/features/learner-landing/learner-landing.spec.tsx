import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerPublicFooter } from '@/features/learner-shell/learner-public-footer';

import { LearnerLanding } from './learner-landing';
import { LANDING_HERO } from './learner-landing-content';
import { LearnerLandingNav } from './learner-landing-nav';
import { LandingShell } from './landing-shell';
import { parseLandingTheme, type LandingTheme } from './landing-theme';

const media = vi.hoisted(() => ({ matches: [] as string[] }));

function renderLanding(theme: LandingTheme | null = null) {
  const view = render(
    <LandingShell initialTheme={theme}>
      <LearnerLandingNav />
      <main>
        <LearnerLanding />
      </main>
      <LearnerPublicFooter />
    </LandingShell>,
  );
  const root = view.container.querySelector<HTMLElement>('.lp2');
  if (!root) throw new Error('landing root missing');
  return { ...view, root };
}

beforeEach(() => {
  // Reduced motion by default, so no test leaves an animation loop behind.
  media.matches = ['(prefers-reduced-motion: reduce)'];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: media.matches.includes(query),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  document.cookie = 'hanlo_theme=; Path=/; Max-Age=0';
});

describe('landing theme', () => {
  it('accepts only the two known cookie values', () => {
    expect(parseLandingTheme('dark')).toBe('dark');
    expect(parseLandingTheme('light')).toBe('light');
    expect(parseLandingTheme('"><script>')).toBeNull();
    expect(parseLandingTheme(undefined)).toBeNull();
  });

  it('leaves the theme to the system until the visitor chooses', () => {
    media.matches.push('(prefers-color-scheme: dark)');
    const { root } = renderLanding();
    expect(root).not.toHaveAttribute('data-theme');
    expect(screen.getByRole('button', { name: 'Chế độ tối' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('switches the theme, reports it and stores it in the cookie', () => {
    const { root } = renderLanding('light');
    const button = screen.getByRole('button', { name: 'Chế độ tối' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(document.cookie).toContain('hanlo_theme=dark');
    fireEvent.click(button);
    expect(root).toHaveAttribute('data-theme', 'light');
    expect(document.cookie).toContain('hanlo_theme=light');
  });

  it('prefers the cookie over a stale cached page (client navigation back)', () => {
    document.cookie = 'hanlo_theme=dark; Path=/';
    const { root } = renderLanding('light');
    expect(root).toHaveAttribute('data-theme', 'dark');
  });
});

describe('landing motion', () => {
  it('pauses and resumes from the fixed button', () => {
    media.matches = [];
    const { root } = renderLanding();
    const button = screen.getByRole('button', { name: 'Tạm dừng chuyển động' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(root).toHaveAttribute('data-motion', 'paused');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(root).toHaveAttribute('data-motion', 'resumed');
  });

  it('shows every layer of the demo word when motion is reduced', () => {
    const { container } = renderLanding();
    const demo = container.querySelector('.lp2-demo__card');
    expect(demo).toHaveAttribute('data-step', '3');
    expect(demo).toHaveTextContent('xuéxí');
    expect(demo).toHaveTextContent('học, học tập');
  });
});

describe('landing content', () => {
  it('points the three nav anchors at sections that exist once', () => {
    const { container } = renderLanding();
    const nav = screen.getByRole('navigation', { name: 'Trên trang này' });
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href') ?? '');
    expect(hrefs).toEqual(['#levels', '#features', '#faq']);
    for (const href of hrefs) {
      expect(container.querySelectorAll(`section${href}`)).toHaveLength(1);
    }
  });

  it('keeps one h1 that reads as a whole sentence, and no skipped heading', () => {
    renderLanding();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      LANDING_HERO.title,
    );
    const levels = screen
      .getAllByRole('heading')
      .map((heading) => Number(heading.tagName[1]));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) =>
      expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1),
    );
  });

  it('sends every call to action to sign-up and sign-in', () => {
    const { container } = renderLanding();
    const start = screen.getAllByRole('link', { name: 'Bắt đầu học' });
    expect(start.map((link) => link.getAttribute('href'))).toEqual([
      '/sign-up',
      '/sign-up',
      '/sign-up',
    ]);
    expect(
      Array.from(container.querySelectorAll('.lp2-hero__cta a')).map((link) =>
        link.getAttribute('href'),
      ),
    ).toEqual(['/sign-up', '/sign-in']);
  });

  it('lists seven levels, HSK 7–9 as one path (Q3/Q5)', () => {
    const { container } = renderLanding();
    const levels = container.querySelectorAll('#levels .lp2-level');
    expect(levels).toHaveLength(7);
    expect(levels[0]).toHaveTextContent('HSK 1');
    expect(levels[0]).toHaveTextContent('~ 500 từ vựng');
    expect(levels[6]).toHaveTextContent('HSK 7–9');
    expect(levels[6]).toHaveTextContent('~ 11.092 từ vựng');
  });

  it('lists the shipped features and does not sell the AI assistant as open (Q393)', () => {
    const { container } = renderLanding();
    expect(
      Array.from(container.querySelectorAll('#features h3')).map(
        (title) => title.textContent,
      ),
    ).toEqual([
      'Lộ trình theo mục tiêu',
      'Bài học',
      'Từ điển',
      'Luyện tập',
      'Ôn tập',
      'Phát âm',
      'Thi thử HSK',
      'Trợ lý AI',
    ]);
    expect(container.querySelector('.lp2-trial')).toHaveTextContent(
      'chỉ mở cho tài khoản được cấp quyền',
    );
    expect(container).not.toHaveTextContent('Sắp có');
    expect(
      screen.getByText('Tôi có dùng được Trợ lý AI không?'),
    ).toBeInTheDocument();
  });

  it('claims only what every visitor gets: no count of learning paths (Q503)', () => {
    const { container } = renderLanding();
    const stats = container.querySelectorAll('.lp2-stats li');
    expect(stats).toHaveLength(3);
    for (const stat of stats) expect(stat).not.toHaveTextContent('lộ trình');
  });

  it('keeps four steps and a FAQ of native details', () => {
    const { container } = renderLanding();
    expect(container.querySelectorAll('.lp2-step')).toHaveLength(4);
    const details = container.querySelectorAll('#faq details');
    expect(details).toHaveLength(5);
    for (const item of details) {
      expect(item.querySelector('summary')).not.toHaveAttribute('tabindex');
      expect(item).not.toHaveAttribute('open');
    }
  });

  it('writes no style attribute in the markup (CSP style-src)', () => {
    const { container } = renderLanding();
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });
});
