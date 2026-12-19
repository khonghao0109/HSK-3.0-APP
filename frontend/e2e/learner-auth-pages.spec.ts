import { expect, test, type Page } from '@playwright/test';

import { readCspViolations, watchCsp } from './support/learner-fixtures';

// Q546: look and motion of the five sign-in pages at every width. The flows
// themselves are in learner-auth, learner-account-recovery and the consent
// specs; here the BFF answers come from `page.route`.

const TOKEN = 'a'.repeat(43);
const ROUTES = [
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  `/reset-password#token=${TOKEN}`,
  '/verify-email',
  `/verify-email#token=${TOKEN}`,
];
/** Each page with a form, and its first field. */
const FORMS = [
  ['/sign-in', 'Email'],
  ['/sign-up', 'Email'],
  ['/forgot-password', 'Email'],
  [`/reset-password#token=${TOKEN}`, 'Mật khẩu mới'],
] as const;

const root = (page: Page) => page.locator('.lp2.au');
const themeButton = (page: Page) =>
  page.getByRole('button', { name: 'Chế độ tối' });
const isWeb = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

/** The entrance is over (the loops of the cursor never are). */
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

/** Holds the answer until the returned function is called. */
async function hold(page: Page, url: string, status: number) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await held;
    await route.fulfill({ status, body: '{}' });
  });
  return () => release();
}

test.describe('Sign-in pages (Q546)', () => {
  test('fit every width from 320px, also on a phone held sideways', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const sizes = [page.viewportSize()!, { width: 320, height: 568 }];
    for (const size of [...sizes, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      for (const route of ROUTES) {
        await page.goto(route);
        const label = `${route} at ${size.width}`;
        await expect(page.locator('main h1'), label).toHaveCount(1);
        await expect(page.locator('main'), label).toHaveCount(1);
        await expect(page.locator('a.au-home'), label).toBeVisible();
        await expect(themeButton(page), label).toBeVisible();
        await expect(page.locator('.au-art'), label).toBeVisible({
          visible: size.width >= 1024,
        });
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect.soft(overflow, label).toBeLessThanOrEqual(0);
        // Each logo stands clear of its label.
        const gaps = await page.locator('.social-btn').evaluateAll((items) =>
          items.map((item) => {
            const text = document.createRange();
            text.selectNodeContents(item.lastChild!);
            const logo = item.querySelector('svg')!.getBoundingClientRect();
            const words = text.getBoundingClientRect();
            return Math.max(words.left - logo.right, words.top - logo.bottom);
          }),
        );
        for (const gap of gaps) expect.soft(gap, label).toBeGreaterThan(4);
      }
    }
  });

  test('the first field takes typing while the card is still coming in', async ({
    page,
  }) => {
    // The entrance stands still at its first frame, where all is transparent.
    await page.addInitScript(() => {
      const hold = () => {
        for (const item of document.getAnimations()) item.pause();
        requestAnimationFrame(hold);
      };
      hold();
    });
    for (const [route, label] of FORMS) {
      await page.goto(route);
      const field = page.getByLabel(label, { exact: true });
      await expect(page.locator('.au-card')).toHaveCSS(
        'opacity',
        /^0(\.\d+)?$/u,
      );
      const before = page.locator('a.wa-back, header button').last();
      await before.focus();
      await page.keyboard.press('Tab');
      await expect(field, route).toBeFocused();
      await page.keyboard.type('abc12345');
      await expect(field, route).toHaveValue('abc12345');
    }
  });

  test('a wrong field is marked, described by its message and keeps the focus', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    const field = page.getByLabel('Email');
    await settled(page);
    const top = (await field.boundingBox())?.y;
    const art = await page.locator('.au-art').boundingBox();
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleDescription(
      'Vui lòng nhập email hợp lệ.',
    );
    await expect(field).toHaveCSS(
      'box-shadow',
      /rgb\(179, 38, 30\) 0px 0px 0px 3px/u,
    );
    // The message makes the card taller, downwards: nothing else moves.
    expect((await field.boundingBox())?.y).toBe(top);
    expect(await page.locator('.au-art').boundingBox()).toEqual(art);
  });

  test('the button is disabled and lit while the answer is on its way', async ({
    page,
  }) => {
    const busy = async (name: string) => {
      const button = page.locator('.au-card .lp2-btn');
      await expect(button).toHaveText(name);
      await expect(button).toBeDisabled();
      const band = () =>
        button.evaluate((item) => {
          const style = getComputedStyle(item, '::before');
          return `${style.animationName} ${style.animationPlayState}`;
        });
      expect(await band()).toBe('au-band running');
      return button;
    };
    let release = await hold(page, '**/api/learner/session/login', 401);
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill('a@example.test');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau#2026');
    await page.keyboard.press('Enter');
    const signIn = await busy('Đang đăng nhập…');
    release();
    await expect(signIn).toHaveText('Đăng nhập');
    await expect(signIn).toBeEnabled();

    release = await hold(page, '**/api/learner/password-reset/request', 503);
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill('a@example.test');
    const send = page.getByRole('button', { name: 'Gửi liên kết' });
    await send.click();
    await busy('Gửi liên kết');
    await expect(send).toBeFocused(); // Busy, not removed from the keyboard.
    release();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(send).toBeEnabled();

    release = await hold(
      page,
      '**/api/learner/email-verification/confirm',
      204,
    );
    await page.goto(`/verify-email#token=${TOKEN}`);
    await page.getByRole('button', { name: 'Xác thực email' }).click();
    await busy('Xác thực email');
    release();
    await expect(
      page.getByRole('heading', { name: 'Email đã được xác thực' }),
    ).toBeFocused();
  });

  test('the dark theme comes with the HTML and stays after a reload', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await watchCsp(page);
    await page.goto('/sign-in');
    await expect(root(page)).not.toHaveAttribute('data-theme');
    await themeButton(page).click();
    for (const route of ROUTES) {
      const html = await (await page.request.get(route)).text();
      expect(html, route).toContain('data-theme="dark"');
    }
    await page.reload();
    await expect(root(page)).toHaveCSS('background-color', 'rgb(10, 26, 28)');
    await expect(themeButton(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('reduced motion: nothing moves and 汉路 stands still', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      expect(
        await page.evaluate(() => document.getAnimations().length),
        route,
      ).toBe(0);
      await expect(page.locator('.lp2-canvas, .lp2-cursor')).toHaveCount(0);
      await expect(page.locator('.lp2-stage__hanzi')).toBeVisible({
        visible: isWeb(page),
      });
    }
  });

  test('forced colours: a focused field keeps an outline', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/sign-in');
    await page.getByLabel('Email').focus();
    const field = page.getByLabel('Email');
    await expect(field).toHaveCSS('outline-style', 'solid');
    await expect(field).toHaveCSS('outline-width', '2px');
    await expect(field).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  });

  test('a link above the fold of a short screen is not focused under the nav', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Tiếp tục với Apple' }).focus();
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Shift+Tab');
      const top = await page.evaluate(
        () => document.activeElement?.getBoundingClientRect().top ?? 0,
      );
      expect(top).toBeGreaterThanOrEqual(68); // the edge of the nav bar
    }
    await expect(page.getByLabel('Email')).toBeFocused();
  });

  test('no secret of the page reaches an attribute or a style', async ({
    page,
  }) => {
    const password = 'MatKhau#Bi-Mat-2026';
    await page.goto(`/reset-password#token=${TOKEN}`);
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
    await page.mouse.move(60, 300);
    const html = await page.content();
    expect(html).not.toContain(password);
    expect(html).not.toContain(TOKEN);
    expect(page.url()).not.toContain(TOKEN);
  });

  test('particles draw 汉路 in the panel, few of them, and can be paused @web', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const { fillRect, clearRect } = CanvasRenderingContext2D.prototype;
      let drawn = 0;
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        drawn += 1;
        fillRect.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        document.documentElement.dataset.drawn = String(drawn);
        drawn = 0;
        clearRect.apply(this, args);
      };
    });
    await page.goto('/sign-in');
    const glyph = page.locator('.lp2-stage__hanzi > span').first();
    await expect(page.locator('.lp2-canvas')).toBeVisible();
    await expect(glyph).toHaveCSS('visibility', 'hidden');
    const drawn = async () =>
      Number(await page.locator('html').getAttribute('data-drawn'));
    await expect.poll(drawn, { timeout: 10_000 }).toBeGreaterThan(1500);
    expect(await drawn()).toBeLessThanOrEqual(2250); // 2 000 + 250 of flow

    await page.getByRole('button', { name: 'Tạm dừng chuyển động' }).click();
    await expect(page.locator('.lp2-canvas')).toHaveCount(0);
    await expect(glyph).toHaveCSS('visibility', 'visible');
    await expect(glyph).toHaveCSS('opacity', '1');
  });

  test('without a canvas the static 汉路 stays @web', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto('/sign-in');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.lp2-canvas')).toHaveCount(0);
    const glyph = page.locator('.lp2-stage__hanzi > span').first();
    await expect(glyph).toHaveCSS('visibility', 'visible');
    await expect(glyph).toHaveCSS('opacity', '1');
  });

  test('Q543: the cursor frames buttons, melts on the big one, leaves fields alone @web', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    const cursor = page.locator('.lp2-cursor');
    const mode = (name: string) =>
      expect(cursor).toHaveAttribute('data-mode', name);
    await settled(page);
    await page.locator('.auth__subtitle').hover();
    await expect(root(page)).toHaveCSS('cursor', 'none');
    await page.getByRole('button', { name: 'Tiếp tục với Google' }).hover();
    await mode('stick');
    await page.getByRole('button', { name: 'Đăng nhập' }).hover();
    await mode('merge');
    await expect(page.locator('.lp2-ring')).toHaveCSS('opacity', '0');
    for (const label of ['Email', 'Mật khẩu']) {
      const field = page.getByLabel(label, { exact: true });
      await field.hover();
      await expect(field).not.toHaveCSS('cursor', 'none');
      await expect(cursor).not.toHaveClass(/is-on/u);
    }
  });
});
