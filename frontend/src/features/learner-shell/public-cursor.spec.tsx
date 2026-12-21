import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { startCursor } from '@/features/motion/cursor';

import { PublicCursor } from './public-cursor';

const stop = vi.fn();
vi.mock('@/features/motion/cursor', () => ({ startCursor: vi.fn() }));

let allowed = true;

function page() {
  return render(
    <div className="learner-app">
      <main>Điều khoản</main>
      <PublicCursor />
    </div>,
  );
}

describe('PublicCursor (L-F2c, Q543)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(startCursor).mockReturnValue(stop);
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        expect(query).toContain('(prefers-reduced-motion: no-preference)');
        return allowed;
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  it('runs the cursor on the learner root, and stops it on leaving', async () => {
    allowed = true;
    const { container, unmount } = page();
    await waitFor(() => expect(startCursor).toHaveBeenCalledOnce());
    expect(vi.mocked(startCursor).mock.calls[0]?.[0]).toBe(
      container.querySelector('.learner-app'),
    );
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('stays off without a mouse or with reduced motion', async () => {
    allowed = false;
    page();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(startCursor).not.toHaveBeenCalled();
  });
});
