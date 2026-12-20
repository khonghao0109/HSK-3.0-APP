import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as landingMotion from '@/features/learner-landing/landing-motion';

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

  /* A screen to concentrate on (placement test, ui-sync-waves §1.5). */
  describe('calm', () => {
    it('never starts the cursor and the effects that the other steps have', async () => {
      vi.stubGlobal('matchMedia', (query: string) =>
        Object.assign(new EventTarget(), {
          matches: query.includes('pointer: fine'),
        }),
      );
      const start = vi
        .spyOn(landingMotion, 'startLandingMotion')
        .mockReturnValue(() => undefined);
      const { unmount } = render(
        <OnboardingShell theme="dark">
          <p>Bước</p>
        </OnboardingShell>,
      );
      await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
      unmount();
      render(
        <OnboardingShell theme="dark" calm>
          <p>Câu hỏi</p>
        </OnboardingShell>,
      );
      // The module is loaded by now: a start would come within this wait.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(start).toHaveBeenCalledTimes(1);
      start.mockRestore();
    });

    it('keeps the theme button, and has nothing to pause', () => {
      document.cookie = 'hanlo_theme=dark; Path=/';
      const { container } = render(
        <OnboardingShell theme="dark" calm>
          <p>Câu hỏi</p>
        </OnboardingShell>,
      );
      const root = container.querySelector('.lp2.obn.obn-calm');
      expect(root).toHaveAttribute('data-theme', 'dark');
      fireEvent.click(screen.getByRole('button', { name: 'Chế độ tối' }));
      expect(root).toHaveAttribute('data-theme', 'light');
      expect(
        screen.queryByRole('button', { name: 'Tạm dừng chuyển động' }),
      ).toBeNull();
    });
  });
});
