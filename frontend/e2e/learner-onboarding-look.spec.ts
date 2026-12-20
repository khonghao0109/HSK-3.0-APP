import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { PASSWORD } from './support/learner-fixtures';

// Q548 Pha A: look of the course, goal and plan steps at every width. The
// flows are in learner-onboarding, the layout in learner-web-onboarding.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const ROUTES = [
  '/onboarding/course',
  '/onboarding/goal',
  '/onboarding/plan?purpose=hsk_exam&band=1',
];

const root = (page: Page) => page.locator('.lp2.obn');
const themeButton = (page: Page) =>
  page.getByRole('button', { name: 'Chế độ tối' });
const next = (page: Page) => page.locator('.ob__footer .btn--primary');
const pageColour = (page: Page) =>
  root(page).evaluate((item) => getComputedStyle(item).backgroundColor);

const DARK = 'rgb(10, 26, 28)';
const LIGHT = 'rgb(247, 252, 250)';

/** The entrance is over (the loop of the cursor never is). */
const settled = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (item) =>
          item.playState !== 'running' ||
          item.effect?.getComputedTiming().iterations === Infinity,
      ),
  );

test.describe('Onboarding look (Q548)', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    const response = await page.request.post('/api/learner/session/register', {
      headers: {
        origin: new URL(baseURL!).origin,
        'content-type': 'application/json',
      },
      data: {
        email: `learner.look.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.test`,
        password: PASSWORD,
      },
    });
    expect(response.status()).toBe(201);
  });

  test('the theme of the home page is in the first HTML, and the button changes it for every step', async ({
    page,
    baseURL,
    context,
  }) => {
    await context.addCookies([
      { name: 'hanlo_theme', value: 'dark', url: baseURL! },
    ]);
    for (const route of ROUTES) {
      const html = await (await page.goto(route))!.text();
      expect(html, route).toMatch(/class="lp2 obn" data-theme="dark"/u);
      expect(await pageColour(page), route).toBe(DARK);
    }
    // Paper is light, text and cards included, whatever the theme.
    await page.emulateMedia({ media: 'print' });
    expect(await pageColour(page)).toBe(LIGHT);
    await expect(page.locator('h1:visible')).toHaveCSS(
      'color',
      'rgb(11, 28, 70)',
    );
    await page.emulateMedia({ media: 'screen' });
    expect(await pageColour(page)).toBe(DARK);
    await themeButton(page).click();
    await expect(root(page)).toHaveAttribute('data-theme', 'light');
    expect(await pageColour(page)).toBe(LIGHT);
    await page.goto('/onboarding/goal');
    expect(await pageColour(page)).toBe(LIGHT);
    // Signed out, so `/` is the home page and not a redirect back here.
    const theme = (await context.cookies()).filter(
      (cookie) => cookie.name === 'hanlo_theme',
    );
    await context.clearCookies();
    await context.addCookies(theme);
    await page.goto('/');
    await expect(page).toHaveURL(new URL('/', baseURL!).href);
    await expect(page.locator('.lp2')).toHaveAttribute('data-theme', 'light');
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`axe and 44px targets, ${theme}`, async ({
      page,
      baseURL,
      context,
    }) => {
      test.setTimeout(60_000);
      await context.addCookies([
        { name: 'hanlo_theme', value: theme, url: baseURL! },
      ]);
      await page.route('**/onboarding/complete', (route) =>
        route.fulfill({ status: 500, body: '{}' }),
      );
      for (const route of ROUTES) {
        await page.goto(route);
        if (route.includes('plan')) {
          await page.getByRole('radio', { name: /30/u }).click();
          await next(page).click();
          await expect(page.locator('main [role="alert"]')).toBeVisible();
        }
        await settled(page);
        const { violations } = await new AxeBuilder({ page })
          .withTags(AXE_TAGS)
          .analyze();
        expect
          .soft(
            violations.map(
              ({ id, nodes }) =>
                `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
            ),
            route,
          )
          .toEqual([]);
        const targets = page.locator(
          ':is(a, button, select, .switch):visible:not(nextjs-portal *)',
        );
        for (const target of await targets.all()) {
          const box = (await target.boundingBox())!;
          expect
            .soft(
              Math.min(box.width, box.height),
              `${route} ${await target.innerText()}`,
            )
            .toBeGreaterThanOrEqual(43.9);
        }
        const shared = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        expect.soft(shared, `${route} overflow`).toBeLessThanOrEqual(0);
      }
    });
  }

  test('marks the current step, once for the width on screen', async ({
    page,
  }) => {
    for (const [index, route] of ROUTES.entries()) {
      await page.goto(route);
      const current = page.locator('[aria-current="step"]:visible');
      await expect(current).toHaveCount(1);
      await expect(current).toContainText(`${index + 1}/5`);
    }
  });

  test('the keyboard focus shows on every control, not under the footer of a short phone', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [page.viewportSize()!, { width: 390, height: 664 }]) {
      await page.setViewportSize(size);
      for (const [index, route] of ROUTES.entries()) {
        await page.goto(route);
        await expect(page.locator('.ob__title')).toBeVisible();
        const rings: string[] = [];
        for (let i = 0; i < 12; i += 1) {
          await page.keyboard.press('Tab');
          const ring = await page.evaluate(() => {
            const item = document.activeElement;
            if (!item?.closest('.lp2')) return null;
            // The switch is drawn by the track beside the input.
            const drawn = item.matches('.switch input')
              ? item.nextElementSibling!
              : item;
            const { left, top, width, height } = drawn.getBoundingClientRect();
            const footer = document
              .elementFromPoint(left + width / 2, top + height / 2)
              ?.closest('.ob__footer');
            if (footer && !footer.contains(item)) return 'covered';
            const { outlineStyle, outlineColor, boxShadow } =
              getComputedStyle(drawn);
            return `${outlineStyle === 'solid' ? outlineColor : ''} ${boxShadow}`;
          });
          if (!ring) break;
          rings.push(ring);
          expect(ring, `${route} #${rings.length}`).toContain(
            'rgb(6, 122, 96)',
          );
        }
        // Choices, button and theme; back from the second step on.
        expect(rings.length, route).toBeGreaterThanOrEqual([3, 5, 6][index]!);
      }
    }
  });

  test('a choice works while the page is still coming in', async ({ page }) => {
    // The entrance stands still at its first frame, where all is transparent.
    await page.addInitScript(() => {
      const hold = () => {
        for (const item of document.getAnimations()) item.pause();
        requestAnimationFrame(hold);
      };
      hold();
    });
    await page.goto('/onboarding/goal');
    await expect(page.locator('.goal-grid')).toHaveCSS(
      'opacity',
      /^0(\.\d+)?$/u,
    );
    const study = page.getByRole('radio', { name: 'Du học' });
    await page.getByRole('radio', { name: 'Giao tiếp' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(study).toHaveAttribute('aria-checked', 'true');
    await expect(study).toBeFocused();
  });

  test('sending shows on the button; with reduced motion nothing moves', async ({
    page,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/onboarding/complete', async (route) => {
      await held;
      await route.fulfill({ status: 500, body: '{}' });
    });
    const band = () =>
      next(page).evaluate(
        (item) => getComputedStyle(item, '::before').animationName,
      );
    await page.goto(ROUTES[2]!);
    await settled(page);
    await next(page).click();
    await expect(next(page)).toHaveAttribute('aria-busy', 'true');
    expect(await band()).toBe('obn-band');
    await expect(next(page)).toHaveCSS('opacity', '1');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await band()).toBe('none');
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((item) => item.playState === 'running').length,
      ),
    ).toBe(0);
    release();
    await expect(page.locator('main [role="alert"]')).toBeVisible();
    await expect(next(page)).not.toHaveAttribute('aria-busy', /.*/u);
  });

  test('a chosen card differs in forced colours by its edge', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/onboarding/goal');
    const edge = (name: string) =>
      page
        .getByRole('radio', { name })
        .evaluate((item) => getComputedStyle(item).borderTopColor);
    // The colours may still be fading in (250ms).
    await expect(async () => {
      expect(await edge('Giao tiếp')).not.toBe(await edge('Du học'));
    }).toPass({ timeout: 2_000 });
    // The chosen level is drawn in system colours at every width.
    const level = page.locator('.levels [aria-checked="true"]');
    await expect(async () => {
      const fill = await level.evaluate((item) => {
        const probe = document.createElement('i');
        probe.style.backgroundColor = 'Highlight';
        item.after(probe);
        const colours = [item, probe].map(
          (one) => getComputedStyle(one).backgroundColor,
        );
        probe.remove();
        return colours;
      });
      expect(fill[0]).toBe(fill[1]);
    }).toPass({ timeout: 2_000 });
  });

  // `@web`: the mobile and tablet projects have no mouse.
  test('the cursor runs, shows on the filled button and gives fields back @web', async ({
    page,
  }) => {
    await page.goto(ROUTES[2]!);
    await settled(page);
    const cursor = page.locator('.lp2-cursor');
    // Its code loads after hydration; a mouse keeps moving meanwhile.
    await expect(async () => {
      await page.mouse.move(500, 100);
      await page.mouse.move(520, 100);
      await expect(root(page)).toHaveCSS('cursor', 'none', { timeout: 200 });
    }).toPass({ timeout: 10_000 });
    await next(page).hover();
    await expect(cursor).toHaveAttribute('data-mode', 'merge');
    await expect(cursor).toHaveCSS('color', 'rgb(255, 255, 255)');
    await page.getByRole('combobox').hover();
    await expect(root(page)).not.toHaveCSS('cursor', 'none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(cursor).toHaveCount(0);
  });

  test('the pause button is there only where something moves on and on', async ({
    page,
  }) => {
    const mouse = (page.viewportSize()?.width ?? 0) >= 1024;
    await page.goto('/onboarding/course');
    await settled(page);
    await expect(page.locator('.lp2-pause')).toBeVisible({ visible: mouse });
    await expect(page.locator('.lp2-cursor')).toHaveCount(mouse ? 1 : 0);
  });
});
