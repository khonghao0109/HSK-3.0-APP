import { expect, type Page } from '@playwright/test';

/**
 * Hồ sơ: every block stays inside the page padding (and, from 1024px, the grid
 * tracks fit the content box, which also covers the `::before` hero card). A
 * card that eats the right gutter causes no scrollbar, so the sideways-scroll
 * check alone does not see it.
 */
export async function expectProfileInsideGutters(page: Page) {
  const layout = await page.locator('main.profile').evaluate((main) => {
    const style = getComputedStyle(main);
    const frame = main.getBoundingClientRect();
    const left = frame.left + parseFloat(style.paddingLeft);
    const right = frame.right - parseFloat(style.paddingRight);
    const outside = [...main.children].flatMap((child) => {
      const box = child.getBoundingClientRect();
      const placed = getComputedStyle(child).position;
      if (box.width === 0 || placed === 'absolute' || placed === 'fixed') {
        return [];
      }
      return box.left < left - 0.5 || box.right > right + 0.5
        ? [
            `${child.className}: ${Math.round(box.left)}–${Math.round(box.right)}`,
          ]
        : [];
    });
    const tracks =
      style.display === 'grid'
        ? style.gridTemplateColumns
            .split(' ')
            .reduce((sum, track) => sum + parseFloat(track), 0)
        : 0;
    return {
      outside,
      tracksOver: Math.max(0, Math.round(tracks - (right - left))),
      sideways:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });
  expect(layout).toEqual({ outside: [], tracksOver: 0, sideways: 0 });
}
