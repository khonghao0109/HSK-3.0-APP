import { describe, expect, it } from 'vitest';

import { cursorMode, stretch } from './landing-cursor';

/** Mode for the element marked `data-t`, all boxes being `width` × 44. */
function modeOf(html: string, width = 120) {
  document.body.innerHTML = html;
  for (const element of document.body.querySelectorAll('*')) {
    element.getBoundingClientRect = () => new DOMRect(0, 0, width, 44);
  }
  return cursorMode(document.querySelector('[data-t]') ?? document.body).mode;
}

describe('landing cursor', () => {
  it('stretches with speed along the way and caps at 30%', () => {
    expect(stretch(0)).toEqual({ along: 1, across: 1 });
    expect(stretch(14).along).toBeCloseTo(1.1);
    expect(stretch(14).across).toBeCloseTo(0.945);
    expect(stretch(5000)).toEqual({ along: 1.3, across: 1 - 0.55 * 0.3 });
  });

  it.each([
    ['merge', '<a class="lp2-btn"><i data-t></i></a>'],
    ['stick', '<header><a data-t></a></header>'],
    ['stick', '<button data-t></button>'],
    ['hover', '<footer><a data-t></a></footer>'],
    ['hover', '<p><a data-t></a></p>'],
    ['text', '<input data-t>'],
    ['text', '<div contenteditable="true"><b data-t></b></div>'],
    ['text', '<p data-t></p>'],
    ['base', '<p aria-hidden="true"><b data-t></b></p>'],
    ['base', '<section data-t></section>'],
  ])('is %s over %s', (mode, html) => {
    expect(modeOf(html)).toBe(mode);
  });

  it('does not frame a button wider than 360px', () => {
    expect(modeOf('<button data-t></button>', 400)).toBe('hover');
  });
});
