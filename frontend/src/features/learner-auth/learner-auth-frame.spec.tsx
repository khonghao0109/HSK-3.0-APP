import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerAuthFrame } from './learner-auth-frame';

function renderFrame(
  theme: 'light' | 'dark' | null = null,
  art: 'path' | 'safe' = 'path',
) {
  const { container } = render(
    <LearnerAuthFrame theme={theme} art={art}>
      <h1>Nội dung</h1>
    </LearnerAuthFrame>,
  );
  return container.querySelector<HTMLElement>('.lp2.au')!;
}

describe('LearnerAuthFrame (Q546)', () => {
  beforeEach(() => {
    document.cookie = 'hanlo_theme=; Path=/; Max-Age=0';
    vi.stubGlobal('matchMedia', (query: string) =>
      Object.assign(new EventTarget(), { matches: query.includes('reduced') }),
    );
  });

  it('has the logo, the home link and the theme button in the header', () => {
    const header = within(renderFrame()).getByRole('banner');
    expect(
      [...header.querySelectorAll('a, button')].map(
        (item) =>
          `${item.getAttribute('aria-label') ?? item.textContent} ${item.getAttribute('href') ?? ''}`,
      ),
    ).toEqual(['汉Hán Lộ /', 'Về trang chủ /', 'Chế độ tối ']);
  });

  it('puts the page into one main, the form card before the art', () => {
    const root = renderFrame();
    const main = within(root).getByRole('main');
    expect(main).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect([...main.children].map((item) => item.classList[0])).toEqual([
      'au-card',
      'au-art',
    ]);
  });

  it('follows the system without a cookie, and keeps a choice in hanlo_theme', () => {
    const root = renderFrame();
    expect(root).not.toHaveAttribute('data-theme');
    fireEvent.click(screen.getByRole('button', { name: 'Chế độ tối' }));
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(document.cookie).toContain('hanlo_theme=dark');
  });

  it('gives the hero its stage: static 汉路, hidden from screen readers', () => {
    const root = renderFrame();
    const glyphs = root.querySelector(
      '.lp2-hero .lp2-hero__pin .lp2-stage__hanzi',
    );
    expect(glyphs).toHaveTextContent('汉路');
    expect(glyphs).toHaveAttribute('aria-hidden', 'true');
    // The flow never stops by itself, so the pause button of `/` is here too.
    expect(
      screen.getByRole('button', { name: 'Tạm dừng chuyển động' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['path', 'lộ trình HSK 3.0Bài học ngắn, học mỗi ngàyTừ vựng có pinyin'],
    ['safe', 'được bảo vệLiên kết trong email chỉ dùng được một lần và có'],
  ] as const)('keeps the words of the %s art', (art, words) => {
    expect(renderFrame(null, art)).toHaveTextContent(words);
  });
});
