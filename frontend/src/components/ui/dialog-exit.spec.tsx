import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { afterExit, DialogContent } from './dialog-exit';

describe('afterExit (L-F2b1)', () => {
  it('is done at once when nothing moves', () => {
    const done = vi.fn();
    const element = document.createElement('dialog');
    afterExit(element, done);
    element.getAnimations = () => [];
    afterExit(element, done);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('waits for the transitions, also one cut short by a new opening', async () => {
    const done = vi.fn();
    const element = document.createElement('dialog');
    let end = () => {};
    const first = new Promise<void>((resolve) => {
      end = resolve;
    });
    const cut = Promise.reject(new DOMException('', 'AbortError'));
    element.getAnimations = () =>
      [{ finished: first }, { finished: cut }] as never;
    afterExit(element, done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    end();
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  });
});

describe('DialogContent (L-F2b1)', () => {
  it('follows its content while open and keeps the last one while it closes', () => {
    const view = (live: boolean, text: string) => (
      <DialogContent live={live}>
        <p>{text}</p>
      </DialogContent>
    );
    const { rerender } = render(view(true, 'Nộp bài?'));
    rerender(view(true, 'Thoát bài thi?'));
    expect(screen.getByText('Thoát bài thi?')).toBeVisible();
    rerender(view(false, ''));
    expect(screen.getByText('Thoát bài thi?')).toBeVisible();
    rerender(view(true, 'Nộp bài?'));
    expect(screen.getByText('Nộp bài?')).toBeVisible();
  });
});
