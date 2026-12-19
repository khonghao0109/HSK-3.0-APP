import { beforeEach, describe, expect, it } from 'vitest';

import { placeIndicator } from './nav-indicator';

/** Three 44px rows, 46px apart; `current` is the row with `aria-current`. */
function nav(current: number | null, width = 220) {
  document.body.innerHTML = '<nav><a></a><a></a><a></a></nav>';
  const element = document.querySelector('nav')!;
  Array.from(element.children).forEach((row, index) => {
    Object.defineProperties(row, {
      offsetLeft: { value: 12 },
      offsetTop: { value: 100 + index * 46 },
      offsetWidth: { value: width },
      offsetHeight: { value: 44 },
    });
    if (index === current) row.setAttribute('aria-current', 'page');
  });
  return element;
}

const box = (element: HTMLElement) =>
  ['--ix', '--iy', '--iw', '--ih'].map((name) =>
    element.style.getPropertyValue(name),
  );

describe('placeIndicator (Q545)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('covers the current item, still the first time and sliding after', () => {
    const element = nav(1);
    placeIndicator(element, 'slide');
    expect(box(element)).toEqual(['12px', '146px', '220px', '44px']);
    expect(element.dataset.ind).toBe('still');

    element.children[1]?.removeAttribute('aria-current');
    element.children[2]?.setAttribute('aria-current', 'page');
    placeIndicator(element, 'slide');
    expect(box(element)[1]).toBe('192px');
    expect(element.dataset.ind).toBe('slide');

    placeIndicator(element, 'still');
    expect(element.dataset.ind).toBe('still');
  });

  it('goes away without a current item and in a hidden frame', () => {
    const element = nav(0);
    placeIndicator(element, 'still');
    element.children[0]?.removeAttribute('aria-current');
    placeIndicator(element, 'slide');
    expect(element.dataset.ind).toBeUndefined();

    const hidden = nav(0, 0);
    placeIndicator(hidden, 'still');
    expect(hidden.dataset.ind).toBeUndefined();
  });
});
