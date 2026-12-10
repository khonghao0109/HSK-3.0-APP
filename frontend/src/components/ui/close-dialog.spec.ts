import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closeDialog } from './close-dialog';

function openDialog(animations: number): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'mo-dialog';
  dialog.appendChild(document.createElement('p'));
  document.body.appendChild(dialog);
  dialog.setAttribute('open', '');
  // jsdom has no Web Animations: report what a browser would after `is-closing`.
  dialog.getAnimations = () =>
    Array.from({ length: animations }) as Animation[];
  // jsdom has no HTMLDialogElement.close(): drop `open` as a browser does.
  dialog.close = () => dialog.removeAttribute('open');
  return dialog;
}

function reducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
  }));
}

describe('closeDialog (Q423 dialog exit)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('closes at once when the viewer asks for reduced motion', () => {
    reducedMotion(true);
    const dialog = openDialog(1);
    closeDialog(dialog);
    expect(dialog.open).toBe(false);
    expect(dialog.classList.contains('is-closing')).toBe(false);
  });

  it('closes at once when the dialog has no exit animation', () => {
    reducedMotion(false);
    const dialog = openDialog(0);
    closeDialog(dialog);
    expect(dialog.open).toBe(false);
  });

  it('waits for the dialog’s own animationend, not a child’s', () => {
    reducedMotion(false);
    const dialog = openDialog(1);
    closeDialog(dialog);
    expect(dialog.open).toBe(true);
    expect(dialog.classList.contains('is-closing')).toBe(true);
    dialog.firstChild!.dispatchEvent(
      new Event('animationend', { bubbles: true }),
    );
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new Event('animationend'));
    expect(dialog.open).toBe(false);
    expect(dialog.classList.contains('is-closing')).toBe(false);
  });

  it('falls back to a 200ms timer when animationend never comes', () => {
    reducedMotion(false);
    const dialog = openDialog(1);
    const close = vi.spyOn(dialog, 'close');
    closeDialog(dialog);
    vi.advanceTimersByTime(199);
    expect(dialog.open).toBe(true);
    vi.advanceTimersByTime(1);
    expect(dialog.open).toBe(false);
    dialog.dispatchEvent(new Event('animationend'));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
