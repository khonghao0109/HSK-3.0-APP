import { describe, expect, it, vi } from 'vitest';

import { cursorMode, ringRadius, startCursor, stretch } from './cursor';

/** Mode for the element marked `data-t`, all boxes being `width` × 44. */
function modeOf(html: string, width = 120, merge = '.lp2-btn') {
  document.body.innerHTML = html;
  for (const element of document.body.querySelectorAll('*')) {
    element.getBoundingClientRect = () => new DOMRect(0, 0, width, 44);
  }
  const target = document.querySelector('[data-t]') ?? document.body;
  return cursorMode(target, merge).mode;
}

describe('custom cursor', () => {
  it('stretches with speed along the way and caps at 50%', () => {
    expect(stretch(0)).toEqual({ along: 1, across: 1 });
    expect(stretch(16).along).toBeCloseTo(1.2);
    expect(stretch(16).across).toBeCloseTo(0.88);
    expect(stretch(5000)).toEqual({ along: 1.5, across: 1 - 0.6 * 0.5 });
  });

  it.each([
    ['merge', '<a class="lp2-btn"><i data-t></i></a>'],
    ['stick', '<header><a data-t></a></header>'],
    ['stick', '<aside data-stick><nav><a data-t></a></nav></aside>'],
    ['stick', '<button data-t></button>'],
    ['hover', '<footer><a data-t></a></footer>'],
    ['hover', '<p><a data-t></a></p>'],
    ['text', '<input data-t>'],
    ['text', '<div contenteditable="true"><b data-t></b></div>'],
    // The system cursor comes back where this one cannot be drawn on top.
    ['text', '<dialog open><button data-t></button></dialog>'],
    ['text', '<iframe data-t></iframe>'],
    ['base', '<p data-t></p>'],
    ['base', '<section data-t></section>'],
    ['base', '<button disabled data-t></button>'],
  ])('is %s over %s', (mode, html) => {
    expect(modeOf(html)).toBe(mode);
  });

  it('does not frame a button wider than 360px', () => {
    expect(modeOf('<button data-t></button>', 400)).toBe('hover');
  });

  it('gives way to the calls to action its page names', () => {
    const cta = '<a class="btn btn--primary" data-t></a>';
    expect(modeOf(cta, 120, '.btn--primary')).toBe('merge');
    expect(modeOf(cta)).toBe('hover');
  });

  it('lets go of a control that leaves under a still mouse, and stops clean', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
    }));
    document.body.innerHTML = '<main><p></p><a class="cta">Học</a></main>';
    const root = document.querySelector('main')!;
    const cta = document.querySelector('a')!;
    document.elementFromPoint = () => document.querySelector('p');
    const move = () =>
      cta.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerType: 'mouse',
        }),
      );

    const stop = startCursor(root, '.cta');
    const cursor = document.querySelector<HTMLElement>('.lp2-cursor');
    move();
    expect(cursor?.dataset.mode).toBe('merge');
    expect(root).toHaveAttribute('data-cursor');
    cta.remove();
    await vi.waitFor(() => expect(cursor?.dataset.mode).toBe('base'));

    root.append(cta);
    stop();
    move();
    expect(root).not.toHaveAttribute('data-cursor');
    expect(document.querySelector('.lp2-cursor')).toBeNull();
    vi.unstubAllGlobals();
  });

  it.each(['btn btn--primary', 'btn w-btn w-btn--primary', 'lesson-cta'])(
    'keeps the dot light on the filled call to action %s',
    (className) => {
      vi.stubGlobal('matchMedia', () => ({
        matches: true,
        addEventListener: () => undefined,
      }));
      document.body.innerHTML = `<main><a class="${className}">Học</a></main>`;
      const stop = startCursor(
        document.querySelector('main')!,
        '.btn--primary, .w-btn--primary, .lesson-cta',
      );
      document.querySelector('a')!.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerType: 'mouse',
        }),
      );
      expect(
        document.querySelector<HTMLElement>('.lp2-cursor')?.dataset.on,
      ).toBe('primary');
      stop();
      vi.unstubAllGlobals();
    },
  );
});

describe('ringRadius', () => {
  it.each([
    ['0px', '12px'],
    ['10px', '16px'],
    ['9999px', '10005px'],
    ['10px 10px 0px 0px', '16px'],
    ['50%', '50%'],
    ['', '12px'],
  ])('%s becomes %s', (input, output) => {
    expect(ringRadius(input)).toBe(output);
  });
});
