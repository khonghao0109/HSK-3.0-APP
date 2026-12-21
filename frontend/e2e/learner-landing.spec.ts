import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  readCspViolations,
  registerReadyLearner,
  watchCsp,
} from './support/learner-fixtures';

// Q540: the home page `/` is one tree from 360px. It reads no data, so only the
// redirect test needs the backend.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const WIDTHS = [320, 360, 390, 768, 1024, 1440];

const FOOTER_GROUPS: readonly (readonly [string, string[]])[] = [
  ['Giới thiệu', ['/#levels', '/#features', '/#faq']],
  ['Tài khoản', ['/sign-in', '/sign-up']],
  ['Pháp lý', ['/terms', '/privacy']],
];

const themeButton = (page: Page) =>
  page.getByRole('button', { name: 'Chế độ tối' });
const pauseButton = (page: Page) =>
  page.getByRole('button', { name: 'Tạm dừng chuyển động' });

const staticGlyph = (page: Page) =>
  page.locator('.lp2-stage__hanzi > span').first();

/** What the particles draw in a part of the canvas, given in shares of it. */
const inked = (
  page: Page,
  [x0, y0, x1, y1]: [number, number, number, number],
) =>
  page.locator('.lp2-canvas').evaluate(
    (canvas: HTMLCanvasElement, [left = 0, top = 0, right = 1, bottom = 1]) => {
      const x = Math.round(canvas.width * left);
      const width = Math.round(canvas.width * right) - x;
      const y = Math.round(canvas.height * top);
      const height = Math.round(canvas.height * bottom) - y;
      const image = canvas.getContext('2d')?.getImageData(x, y, width, height);
      const places = [...(image?.data ?? [])].flatMap((value, i) =>
        i % 4 === 3 && value > 0 ? [(i - 3) / 4] : [],
      );
      const sum = places.reduce((total, place) => total + (place % width), 0);
      return {
        count: places.length,
        /** Mean place from the left, in CSS px. */
        middle: ((x + sum / places.length) / canvas.width) * canvas.clientWidth,
        places: places.join(),
      };
    },
    [x0, y0, x1, y1],
  );

/** Background the visitor sees, as [r, g, b]. */
function background(page: Page): Promise<number[]> {
  return page
    .locator('.lp2')
    .evaluate((element) =>
      (getComputedStyle(element).backgroundColor.match(/\d+/gu) ?? []).map(
        Number,
      ),
    );
}
const isDark = (rgb: number[]) => rgb.length >= 3 && Math.max(...rgb) < 80;

const runningAnimations = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((item) => item.playState === 'running')
        .length,
  );

/** Walks the page so that every block has risen in. */
async function revealAll(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo(0, 0);
  });
  await expect(page.locator('.is-wait')).toHaveCount(0);
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (item) =>
          item.effect?.getComputedTiming().iterations === Infinity ||
          item.playState !== 'running',
      ),
  );
}

async function axe(page: Page, label: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  expect
    .soft(
      violations.map(
        ({ id, nodes }) =>
          `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
      ),
      `axe ${label}`,
    )
    .toEqual([]);
}

test.describe('Landing page (Q540)', () => {
  test.describe.configure({ timeout: 90_000 });

  test('one main, one h1 and no sideways scroll at every width', async ({
    page,
  }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.lp2-stage__hanzi')).toBeVisible();
      await revealAll(page);
      const footer = page.locator('footer');
      for (const [group, hrefs] of FOOTER_GROUPS) {
        const nav = footer.getByRole('navigation', { name: group });
        await expect(nav, `${group} at ${width}`).toBeVisible();
        expect(
          await nav
            .getByRole('link')
            .evaluateAll((links) =>
              links.map((link) => link.getAttribute('href')),
            ),
        ).toEqual(hrefs);
      }
      await expect(footer).toContainText('© 2026 Hán Lộ');
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect.soft(overflow, `overflow at ${width}`).toBeLessThanOrEqual(0);
      const small = await page
        .locator('.lp2 :is(a, button, summary)')
        .evaluateAll((elements) =>
          elements
            .filter((element) => element.checkVisibility())
            .filter((element) => {
              const { width: w, height: h } = element.getBoundingClientRect();
              return w < 44 || h < 44;
            })
            .map((element) => element.textContent),
        );
      expect.soft(small, `targets under 44px at ${width}`).toEqual([]);
    }
  });

  test('the calls to action open sign-up and sign-in', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('.lp2-hero__cta');
    await hero.getByRole('link', { name: 'Bắt đầu học' }).click();
    await expect(page).toHaveURL(/\/sign-up$/u);
    await page.goto('/');
    await hero.getByRole('link', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/sign-in$/u);
    await page.goto('/');
    await page.locator('.lp2-final a').click();
    await expect(page).toHaveURL(/\/sign-up$/u);
  });

  test('a signed-in learner goes to /learn', async ({ page, baseURL }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/');
    await expect(page).toHaveURL(/\/learn$/u);
  });

  test('the theme follows the system, then the choice survives a reload', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect.poll(async () => isDark(await background(page))).toBe(true);
    await expect(themeButton(page)).toHaveAttribute('aria-pressed', 'true');

    await themeButton(page).click();
    await expect(themeButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => isDark(await background(page))).toBe(false);

    // The server sends the choice, so the first paint already has it.
    const html = await (await page.reload())?.text();
    expect(html).toContain('data-theme="light"');
    expect(isDark(await background(page))).toBe(false);

    // Q546: the sign-in pages share the choice. L-Z: the legal pages follow it
    // too, through the learner root; they have no landing frame of their own.
    await themeButton(page).click();
    await page.goto('/sign-in');
    await expect(page.locator('.lp2')).toHaveAttribute('data-theme', 'dark');
    await page.goto('/terms');
    await expect(page.locator('.lp2')).toHaveCount(0);
    await expect(page.locator('.learner-app')).toHaveAttribute(
      'data-theme',
      'dark',
    );
  });

  test('back from another page keeps the theme chosen before leaving', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await themeButton(page).click();
    await page.locator('.lp2-hero__cta a').last().click();
    await expect(page).toHaveURL(/\/sign-in$/u);
    await page.goBack();
    await expect(page.locator('.lp2')).toHaveAttribute('data-theme', 'dark');
    // The logo in the footer: a navy character on a white tile.
    await expect(page.locator('.w-footer .w-brand__mark')).toHaveCSS(
      'color',
      'rgb(11, 28, 70)',
    );
  });

  test('the pause button stops every animation and the demo word', async ({
    page,
  }) => {
    await page.goto('/');
    await expect.poll(() => runningAnimations(page)).toBeGreaterThan(0);
    await pauseButton(page).click();
    await expect(pauseButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => runningAnimations(page)).toBe(0);
    // Nothing is left hidden, and the demo shows a whole word and stays on it.
    await expect(page.locator('.is-wait')).toHaveCount(0);
    const demo = page.locator('.lp2-demo__card');
    await demo.scrollIntoViewIfNeeded();
    await expect(demo).toHaveAttribute('data-step', '3');
    const word = await demo.textContent();
    await page.waitForTimeout(4000); // Longer than one hold of the demo.
    expect(await demo.textContent()).toBe(word);
    expect(await runningAnimations(page)).toBe(0);

    await pauseButton(page).click();
    await expect(demo).not.toHaveAttribute('data-step', '3', {
      timeout: 6000,
    });
  });

  test('reduced motion: no animation, no cursor ring, everything shown', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.mouse.move(200, 300);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(page.locator('.lp2-cursor, .is-wait')).toHaveCount(0);
    await expect(pauseButton(page)).toBeHidden();
    await page.locator('.lp2-demo__card').scrollIntoViewIfNeeded();
    await expect(page.locator('.lp2-demo__example')).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  test('the page is complete without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.lp2-stage__hanzi')).toHaveText('汉路');
    const hidden = await page
      .locator('[data-reveal]')
      .evaluateAll(
        (items) =>
          items.filter((item) => getComputedStyle(item).opacity !== '1').length,
      );
    expect(hidden).toBe(0);
    // The nav needs no script to stay readable, and no dead button is shown.
    await expect(page.locator('.lp2-nav__bar')).not.toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    );
    await expect(themeButton(page)).toBeHidden();
    await expect(pauseButton(page)).toBeHidden();
    const chip = page.locator('.lp2-chips li').first();
    await expect(chip).toHaveCSS('animation-name', 'none');
    await context.close();
  });

  test('loads, scrolls and hovers without a CSP violation', async ({
    page,
  }) => {
    await watchCsp(page);
    await page.goto('/');
    await revealAll(page);
    await page.locator('.lp2-level').first().hover();
    await themeButton(page).click();
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('keyboard: nav, content, footer, then the pause button', async ({
    page,
  }) => {
    await page.goto('/');
    const order: string[] = [];
    for (let i = 0; i < 60 && order.at(-1) !== 'pause'; i += 1) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(() => {
          const element = document.activeElement;
          if (!element || getComputedStyle(element).outlineStyle === 'none') {
            return 'no focus ring';
          }
          if (element.closest('.lp2-nav')) return 'nav';
          if (element.closest('main')) return 'main';
          if (element.closest('footer')) return 'footer';
          return element.matches('.lp2-pause') ? 'pause' : 'other';
        }),
      );
    }
    expect(order.filter((place, index) => place !== order[index - 1])).toEqual([
      'nav',
      'main',
      'footer',
      'pause',
    ]);

    const details = page.locator('#faq details').first();
    await details.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(details).toHaveAttribute('open', '');
  });

  test('the chips rest while the hero is off screen', async ({ page }) => {
    await page.goto('/');
    const chip = page.locator('.lp2-chips li').first();
    await expect(chip).toHaveCSS('animation-play-state', 'running');
    await page.locator('#faq').scrollIntoViewIfNeeded();
    await expect(chip).toHaveCSS('animation-play-state', 'paused');
  });

  test('nav links stop their section below the sticky nav', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    for (const anchor of ['#levels', '#features', '#faq']) {
      await page.locator(`.lp2-nav nav a[href="${anchor}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${anchor}$`, 'u'));
      await expect
        .poll(() =>
          page
            .locator(anchor)
            .evaluate((element) =>
              Math.round(element.getBoundingClientRect().top),
            ),
        )
        .toBe(88); // scroll-margin-top, under the 72px nav
      await expect(page.locator(`${anchor} h2`)).toBeInViewport();
    }
  });

  test('axe WCAG 2.1 AA is clean in light and dark with every FAQ open', async ({
    page,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await revealAll(page);
      for (const summary of await page.locator('#faq summary').all()) {
        await summary.click();
      }
      await axe(page, colorScheme);
    }
  });

  test('particles gather into 汉路 and a flow runs out; the loop stops off screen', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        const { dataset } = document.documentElement;
        dataset.frames = String(Number(dataset.frames ?? 0) + 1);
        return original(callback);
      };
    });
    await page.goto('/');
    await expect(staticGlyph(page)).toHaveCSS('visibility', 'hidden');
    // Q544: no caption and no grid behind the characters.
    await expect(page.locator('.lp2-stage')).not.toContainText('Hàn lù');
    await expect(page.locator('.lp2-stage .lp2-cell')).toHaveCount(0);
    // Every particle is in the characters: the top of the hero is empty.
    await expect
      .poll(async () => (await inked(page, [0, 0, 1, 0.1])).count)
      .toBe(0);
    expect((await inked(page, [0, 0, 1, 1])).count).toBeGreaterThan(500);
    // Between 路 and the right edge there is only the flow, and it moves.
    const flow = () => inked(page, [0.94, 0.1, 1, 1]);
    await expect.poll(async () => (await flow()).count).toBeGreaterThan(10);
    const before = await flow();
    await page.waitForTimeout(300);
    expect((await flow()).places).not.toBe(before.places);

    await page.locator('#faq').scrollIntoViewIfNeeded();
    const frames = () => page.locator('html').getAttribute('data-frames');
    await expect
      .poll(async () => {
        const start = await frames();
        await page.waitForTimeout(500);
        return (await frames()) === start;
      })
      .toBe(true);

    await page.locator('.lp2-canvas').dispatchEvent('contextlost');
    await expect(page.locator('.lp2-canvas')).toHaveCount(0);
    await expect(staticGlyph(page)).toHaveCSS('visibility', 'visible');
  });

  test('the particles run navy, jade, mint across 汉路 and follow the theme', async ({
    page,
  }) => {
    /** Mean colour of the solid particles in the left and right character. */
    const colours = async () => {
      const box = await page.locator('.lp2-stage__hanzi').boundingBox();
      return page
        .locator('.lp2-canvas')
        .evaluate((canvas: HTMLCanvasElement, area) => {
          const scale = canvas.width / canvas.clientWidth;
          const width = Math.round(((area?.width ?? 0) / 2) * scale);
          return [0, 1].map((half) => {
            const { data } = canvas
              .getContext('2d')
              ?.getImageData(
                Math.round((area?.x ?? 0) * scale) + half * width,
                0,
                width,
                canvas.height,
              ) ?? { data: [] };
            const sum = [0, 0, 0, 0];
            for (let i = 0; i < data.length; i += 4) {
              if ((data[i + 3] ?? 0) < 200) continue;
              sum.forEach((value, c) => {
                sum[c] = value + (c < 3 ? (data[i + c] ?? 0) : 1);
              });
            }
            const [r = 0, g = 0, b = 0, n = 1] = sum;
            return { r: r / n, g: g / n, b: b / n };
          });
        }, box);
    };
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('.lp2-canvas')).toHaveCount(1);
    await page.waitForTimeout(1500);
    const [navy, mint] = await colours();
    expect(mint?.g ?? 0).toBeGreaterThan((navy?.g ?? 255) + 30);
    expect(navy?.r ?? 255).toBeLessThan(40);
    await themeButton(page).click();
    await expect
      .poll(async () => (await colours())[0]?.r ?? 0)
      .toBeGreaterThan(120); // pale mint first
    const [pale, jade] = await colours();
    expect(jade?.r ?? 255).toBeLessThan((pale?.r ?? 0) - 30);
  });

  test('the characters turn towards the mouse and part under it @web', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('.lp2-canvas')).toHaveCount(1);
    const box = await page.locator('.lp2-stage__hanzi').boundingBox();
    if (!box) throw new Error('no characters');
    const x = box.x + box.width / 4; // the middle of 汉
    const y = box.y + box.height / 2;
    // The top strokes of 路, above the flow.
    const top = () =>
      inked(page, [
        (box.x + box.width / 2) / 1440,
        box.y / 900,
        (box.x + box.width) / 1440,
        (y - 60) / 900,
      ]);
    await page.mouse.move(40, 860);
    await page.waitForTimeout(3500);
    const facingLeft = (await top()).middle;
    await page.mouse.move(1400, 860);
    await page.waitForTimeout(2000);
    // 路 turns back and away, so it moves in; the sway alone moves it out.
    expect((await top()).middle).toBeLessThan(facingLeft - 3);

    const around = () =>
      inked(page, [
        (x - 25) / 1440,
        (y - 25) / 900,
        (x + 25) / 1440,
        (y + 25) / 900,
      ]);
    expect((await around()).count).toBeGreaterThan(50);
    await page.mouse.move(x, y);
    await expect.poll(async () => (await around()).count).toBeLessThan(10);
  });

  test('the static 汉路 stays when motion is reduced, paused or has no canvas', async ({
    page,
  }) => {
    const isStatic = async () => {
      await expect(page.locator('.lp2-canvas')).toHaveCount(0);
      await expect(staticGlyph(page)).toHaveCSS('visibility', 'visible');
      await expect(staticGlyph(page)).toHaveCSS('opacity', '1');
      // The glyphs are only their gradient: without it nothing is painted.
      await expect(staticGlyph(page)).toHaveCSS(
        'background-image',
        /linear-gradient/u,
      );
    };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await isStatic();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.lp2-canvas')).toHaveCount(1);
    await pauseButton(page).click();
    await isStatic();
    await page.emulateMedia({ media: 'print' });
    await expect(staticGlyph(page)).toHaveCSS('background-image', 'none');
    await expect(staticGlyph(page)).not.toHaveCSS(
      '-webkit-text-fill-color',
      'rgba(0, 0, 0, 0)',
    );
    await page.emulateMedia({ media: 'screen' });
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await isStatic();
  });

  test('wide: the pinned hero scrolls into its closing line; narrow: no pin', async ({
    page,
  }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    const pin = page.locator('.lp2-hero__pin');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(pin).toHaveCSS('position', 'relative');
    await page.setViewportSize({ width: 759, height: 1000 });
    await expect(pin).toHaveCSS('position', 'relative');
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(800);
    expect((await inked(page, [0, 0, 1, 0.1])).count).toBe(0); // no lanes
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(pin).toHaveCSS('position', 'sticky');
    const closing = page.locator('.lp2-closing');
    await expect(closing).toHaveCSS('opacity', '0');
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect(closing).toHaveCSS('opacity', '1');
    await expect(page.locator('.lp2-hero__grid')).toHaveCSS('opacity', '0');
    // Twelve running lanes, six above and six below; none behind the line.
    const rows = (from: number, to: number) => inked(page, [0, from, 1, to]);
    await expect.poll(async () => (await rows(0.31, 0.68)).count).toBe(0);
    for (const top of [0.11, 0.69]) {
      for (let lane = 0; lane < 6; lane += 1) {
        const y = top + lane * 0.038;
        expect((await rows(y - 0.006, y + 0.006)).count).toBeGreaterThan(200);
        expect((await rows(y + 0.013, y + 0.025)).count).toBe(0);
      }
    }
    const before = await rows(0.1, 0.12);
    await page.waitForTimeout(300);
    expect((await rows(0.1, 0.12)).places).not.toBe(before.places);

    // Tab back to a faded link: the hero returns.
    await page.locator('#levels').evaluate((section) => {
      section.setAttribute('tabindex', '-1');
      section.focus({ preventScroll: true });
    });
    await page.keyboard.press('Shift+Tab');
    const link = page.locator('.lp2-hero__cta a').last();
    await expect(link).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await link.click();
    await expect(page).toHaveURL(/\/sign-in$/u);
    expect(errors).toEqual([]);
  });

  test('pausing and resuming keep the reader in place', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('#faq').scrollIntoViewIfNeeded();
    const top = () =>
      page
        .locator('#faq')
        .evaluate((element) => element.getBoundingClientRect().top);
    const before = await top();
    for (let press = 0; press < 2; press += 1) {
      await pauseButton(page).click();
      await page.waitForTimeout(200);
      expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
    }
  });

  // `@web`: the mobile and tablet projects have no mouse and leave these out.
  test('a mouse tilts a card by a few degrees @web', async ({ page }) => {
    await page.goto('/');
    await revealAll(page);
    const card = page.locator('.lp2-level').first();
    await card.hover({ position: { x: 12, y: 12 } });
    const angle = await card.evaluate((element) =>
      parseFloat(element.style.getPropertyValue('--ry')),
    );
    expect(Math.abs(angle)).toBeGreaterThan(0);
    expect(Math.abs(angle)).toBeLessThanOrEqual(4);
  });

  test('Q543: the custom cursor takes each shape and lets clicks through @web', async ({
    page,
  }) => {
    await page.goto('/');
    const cursor = page.locator('.lp2-cursor');
    const ring = page.locator('.lp2-ring');
    await revealAll(page); // Nothing may still be moving under the mouse.
    await page.locator('.lp2-stage__hanzi').hover();
    await expect(cursor).toHaveClass(/is-on/u);
    await expect(cursor).toHaveAttribute('aria-hidden', 'true');
    for (const hidden of ['.lp2', '.lp2-hero__cta a', '.lp2-nav button']) {
      await expect(page.locator(hidden).first()).toHaveCSS('cursor', 'none');
    }
    // Framed, in a colour that shows around the button, 6px outside it.
    await page.locator('.lp2-nav .btn--primary').hover();
    await expect(cursor).toHaveAttribute('data-on', '');
    const left = async (selector: string) =>
      (await page.locator(selector).boundingBox())?.x ?? 0;
    const gap = async () =>
      (await left('.lp2-nav :is(a, button):hover')) - (await left('.lp2-ring'));
    await expect.poll(async () => Math.round(await gap())).toBe(6);
    // The header narrows under a still mouse: the frame goes along.
    await themeButton(page).hover();
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect(page.locator('.lp2')).toHaveAttribute('data-scrolled', '');
    await page.waitForTimeout(1200);
    expect(Math.round(await gap())).toBe(6);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.lp2-hero__cta a').first().hover();
    await expect(ring).toHaveCSS('opacity', '0');
    await page.mouse.down();
    await expect(page.locator('.lp2-ripple')).toHaveCount(1);
    await expect(page.locator('.lp2-ripple')).toHaveCount(0);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/sign-up$/u);
  });

  test('Q543: the system cursor is back wherever the custom one must not be @web', async ({
    page,
  }) => {
    const root = page.locator('.lp2');
    const system = () => expect(root).not.toHaveCSS('cursor', 'none');
    const custom = async () => {
      await page.mouse.move(5, 300);
      await page.locator('.lp2-stage__hanzi').hover();
      await expect(root).toHaveCSS('cursor', 'none');
    };
    await page.goto('/');
    await system(); // No mouse yet.
    await custom();
    // Q543: running text keeps the custom cursor; only fields do not.
    await page.locator('.lp2-hero__lead').hover();
    await expect(page.locator('.lp2-hero__lead')).toHaveCSS('cursor', 'none');
    await expect(page.locator('.lp2-cursor')).toHaveClass(/is-on/u);
    // `/` has no field today; one is put in to prove the rule.
    await page.locator('.lp2-chips').evaluate((element) => {
      element.after(document.createElement('textarea'));
    });
    await custom();
    await page.locator('textarea').hover();
    await system();

    await custom();
    await page.emulateMedia({ forcedColors: 'active' });
    await system();
    await page.locator('.lp2-stats').hover();
    await system();
    await page.emulateMedia({ forcedColors: 'none' });
    await custom();
    await pauseButton(page).click();
    await system();
    await pauseButton(page).click();
    await custom();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await system();
    await expect(page.locator('.lp2-cursor')).toHaveCount(0);
  });
});
