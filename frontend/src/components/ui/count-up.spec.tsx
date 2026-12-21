import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CountUp } from './count-up';

function motion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
  }));
}

describe('CountUp (Q554)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('counts up from 0 and ends on the value', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    motion(false);
    const { container } = render(<CountUp value={12} />);
    await act(async () => {
      vi.advanceTimersByTime(16);
    });
    expect(Number(container.textContent)).toBeLessThan(12);
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(container.textContent).toBe('12');
  });

  it('shows the value at once with reduced motion', () => {
    motion(true);
    const { container } = render(<CountUp value={12} />);
    expect(container.textContent).toBe('12');
  });
});
