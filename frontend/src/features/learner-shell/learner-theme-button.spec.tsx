import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LearnerThemeButton } from './learner-theme-button';

function frame(theme?: 'light' | 'dark') {
  return render(
    <div className="learner-app" data-theme={theme}>
      <LearnerThemeButton />
    </div>,
  );
}

describe('LearnerThemeButton (L-Z)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = 'hanlo_theme=; Max-Age=0; Path=/';
  });

  it('follows the system until chosen, then sets the cookie and the root', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { container } = frame();
    const button = screen.getByRole('button', { name: 'Chế độ tối' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(document.cookie).toContain('hanlo_theme=light');
    expect(container.querySelector('.learner-app')).toHaveAttribute(
      'data-theme',
      'light',
    );
  });

  it('starts from the choice the server put on the root', () => {
    frame('dark');
    expect(screen.getByRole('button', { name: 'Chế độ tối' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
