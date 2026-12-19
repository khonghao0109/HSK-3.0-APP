import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OnboardingShell } from './onboarding-shell';

function renderShell(theme: 'light' | 'dark' | null) {
  const { container } = render(
    <OnboardingShell theme={theme}>
      <a href="#noi-dung">Nội dung</a>
    </OnboardingShell>,
  );
  return container.querySelector<HTMLElement>('.lp2.obn')!;
}

describe('OnboardingShell (Q548)', () => {
  beforeEach(() => {
    document.cookie = 'hanlo_theme=; Path=/; Max-Age=0';
    vi.stubGlobal('matchMedia', (query: string) =>
      Object.assign(new EventTarget(), { matches: query.includes('reduced') }),
    );
  });

  it('follows the system until a theme is chosen, then keeps it for every page', () => {
    const root = renderShell(null);
    expect(root).not.toHaveAttribute('data-theme');
    fireEvent.click(screen.getByRole('button', { name: 'Chế độ tối' }));
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(document.cookie).toContain('hanlo_theme=dark');
  });

  it('takes the theme of the cookie', () => {
    document.cookie = 'hanlo_theme=dark; Path=/';
    expect(renderShell('dark')).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('button', { name: 'Chế độ tối' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('leaves the page first in the Tab order', () => {
    const root = renderShell(null);
    expect(
      [...root.querySelectorAll('a, button')].map(
        (item) => item.getAttribute('aria-label') ?? item.textContent,
      ),
    ).toEqual(['Nội dung', 'Chế độ tối', 'Tạm dừng chuyển động']);
  });
});
