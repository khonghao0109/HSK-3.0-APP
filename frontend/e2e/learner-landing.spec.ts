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

    // Only `/` is themed in this phase.
    await themeButton(page).click();
    await page.goto('/sign-in');
    await expect(page.locator('[data-theme]')).toHaveCount(0);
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

  // `@web`: the mobile and tablet projects have no mouse and leave it out.
  test('a mouse tilts a card and gets a ring; the pointer itself stays @web', async ({
    page,
  }) => {
    await page.goto('/');
    await revealAll(page);
    const card = page.locator('.lp2-level').first();
    await card.hover({ position: { x: 12, y: 12 } });
    await expect(page.locator('.lp2-cursor')).toHaveClass(/is-on/u);
    const angle = await card.evaluate((element) =>
      parseFloat(element.style.getPropertyValue('--ry')),
    );
    expect(Math.abs(angle)).toBeGreaterThan(0);
    expect(Math.abs(angle)).toBeLessThanOrEqual(4);
    await expect(page.locator('.lp2')).not.toHaveCSS('cursor', 'none');
  });
});
