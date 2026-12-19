import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usePathname } from 'next/navigation';

import { startCursor } from '@/features/motion/cursor';

import { LearnerFrame } from './learner-frame';

vi.mock('next/navigation', () => ({ usePathname: vi.fn() }));

const stop = vi.fn();
vi.mock('@/features/motion/cursor', () => ({ startCursor: vi.fn() }));

let allowed = true;
let notify: () => void = () => undefined;

function at(pathname: string) {
  vi.mocked(usePathname).mockReturnValue(pathname);
  return <LearnerFrame>trang</LearnerFrame>;
}

describe('LearnerFrame cursor (Q545)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(startCursor).mockReturnValue(stop);
    allowed = true;
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        expect(query).toContain('(pointer: fine)');
        expect(query).toContain('(prefers-reduced-motion: no-preference)');
        return allowed;
      },
      addEventListener: (_: string, listener: () => void) => {
        notify = listener;
      },
      removeEventListener: () => undefined,
    }));
  });

  it('runs one cursor across pages and stops it on a focus screen', async () => {
    const view = render(at('/learn'));
    await waitFor(() => expect(startCursor).toHaveBeenCalledTimes(1));
    const [root, merge] = vi.mocked(startCursor).mock.calls[0] ?? [];
    expect(root).toHaveClass('w-app');
    expect(merge).toContain('.btn--primary');

    view.rerender(at('/learn/path'));
    expect(stop).not.toHaveBeenCalled();

    view.rerender(at('/learn/lessons/7/practice'));
    expect(stop).toHaveBeenCalledTimes(1);

    view.rerender(at('/learn/lessons/7'));
    await waitFor(() => expect(startCursor).toHaveBeenCalledTimes(2));
    view.unmount();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('does not start a cursor the learner already left', async () => {
    const view = render(at('/learn'));
    view.unmount();
    await import('@/features/motion/cursor');
    await Promise.resolve();
    expect(startCursor).not.toHaveBeenCalled();
  });

  it('follows the motion setting while the page is open', async () => {
    allowed = false;
    render(at('/learn'));
    await import('@/features/motion/cursor');
    expect(startCursor).not.toHaveBeenCalled();

    allowed = true;
    act(() => notify());
    await waitFor(() => expect(startCursor).toHaveBeenCalledTimes(1));

    allowed = false;
    act(() => notify());
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
