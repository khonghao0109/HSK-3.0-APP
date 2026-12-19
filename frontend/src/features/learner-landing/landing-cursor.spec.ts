import { describe, expect, it } from 'vitest';

import { cursorMode, ringRadius, stretch } from './landing-cursor';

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
    expect(stretch(16).along).toBeCloseTo(1.2);
    expect(stretch(16).across).toBeCloseTo(0.88);
    expect(stretch(5000)).toEqual({ along: 1.5, across: 1 - 0.6 * 0.5 });
  });

  it.each([
    ['merge', '<a class="lp2-btn"><i data-t></i></a>'],
    ['stick', '<header><a data-t></a></header>'],
    ['stick', '<button data-t></button>'],
    ['hover', '<footer><a data-t></a></footer>'],
    ['hover', '<p><a data-t></a></p>'],
    ['text', '<input data-t>'],
    ['text', '<div contenteditable="true"><b data-t></b></div>'],
    ['base', '<p data-t></p>'],
    ['base', '<section data-t></section>'],
  ])('is %s over %s', (mode, html) => {
    expect(modeOf(html)).toBe(mode);
  });

  it('does not frame a button wider than 360px', () => {
    expect(modeOf('<button data-t></button>', 400)).toBe('hover');
  });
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
