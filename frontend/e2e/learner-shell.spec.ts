import { expect, test, type Page } from '@playwright/test';

import {
  readyLessonId,
  registerReadyLearner,
  seedExamIntroFixtures,
} from './support/learner-fixtures';

// Q545 Pha A: the learner frame (floating sidebar, top bar, tab bar,
// background) and the custom cursor (Q543) around the child pages. `@web`
// runs from 1024px only, where there is a mouse and a sidebar.

const card = (page: Page) => page.locator('.w-side__card');
const frame = (page: Page) => page.locator('.w-app');

/** How far the highlight is from covering the current item, and its `y`. */
const highlight = (page: Page, nav: string) =>
  page.locator(nav).evaluate((element) => {
    const style = getComputedStyle(element, '::before');
    const { transform, width, opacity } = style;
    const { e, f } = new DOMMatrix(transform);
    const item = element.querySelector<HTMLElement>('[aria-current="page"]');
    if (!item) throw new Error('no current item');
    const centre = item.offsetLeft + item.offsetWidth / 2;
    return {
      offX: Math.abs(e + parseFloat(width) / 2 - centre),
      offY: Math.abs(f - item.offsetTop),
      y: f,
      shown: opacity === '1' && style.backgroundImage !== 'none',
    };
  });

const background = (page: Page) =>
  frame(page).evaluate((element) => getComputedStyle(element).backgroundColor);

test.describe('Learner frame (Q545)', () => {
  test('sidebar: the learner on top, one highlight that follows the page @web', async ({
    page,
    baseURL,
  }) => {
    const email = await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    // The target level may drop out when the goal read is slow (1 s cap).
    const me = page.getByRole('complementary').getByRole('link', {
      name: new RegExp(
        `^Hồ sơ: ${email.slice(0, email.indexOf('@')).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`,
        'u',
      ),
    });
    await expect(me).toHaveAttribute('href', '/learn/profile');
    await expect(card(page)).toHaveAttribute('data-ind', 'still');
    const settled = async () => {
      const now = () => highlight(page, '.w-side__card');
      await expect
        .poll(async () => (await now()).offX + (await now()).offY)
        .toBeLessThan(0.5);
      return (await now()).y;
    };
    const home = await settled();
    expect((await highlight(page, '.w-side__card')).shown).toBe(true);

    // A link inside the app: the card stays mounted and the highlight slides.
    await page.getByRole('link', { name: 'Thi thử HSK' }).click();
    await expect(page).toHaveURL(/\/learn\/exam$/u);
    await expect(card(page)).toHaveAttribute('data-ind', 'slide');
    expect(await settled()).toBeGreaterThan(home + 200);

    await me.click();
    await expect(page).toHaveURL(/\/learn\/profile$/u);
    await expect(me).toHaveAttribute('aria-current', 'page');
    expect(await settled()).toBeLessThan(home);
    await expect(
      page.locator('.w-side').locator('[aria-current="page"]'),
    ).toHaveCount(1);
  });

  test('sidebar: floats in its column and scrolls alone on a short window @web', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.goto('/learn');
    const box = (await card(page).boundingBox())!;
    // The column of 264px is unchanged, so child pages sit where they were.
    expect([box.x, box.y, box.x + box.width]).toEqual([16, 16, 264]);
    expect(box.height).toBe(480 - 32);
    await page.evaluate(() => window.scrollTo(0, 200));
    expect((await card(page).boundingBox())!.y).toBe(16);
    const help = page.getByRole('link', { name: 'Hỗ trợ' }).first();
    await help.focus();
    const row = (await help.boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(480 - 16);
  });

  test('below 1024px: five tabs, the pill under the current one, nothing covered', async ({
    page,
    baseURL,
  }) => {
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    const tabs = page.locator('.tabbar > a');
    await expect(tabs).toHaveText([
      'Trang chủ',
      'Học',
      'Tra từ',
      'Ôn tập',
      'Hồ sơ',
    ]);
    for (const tab of await tabs.all()) {
      const { width, height } = (await tab.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    for (const name of ['Trang chủ', 'Ôn tập', 'Hồ sơ']) {
      await page.locator('.tabbar').getByRole('link', { name }).click();
      await expect(tabs.filter({ hasText: name })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect
        .poll(async () => (await highlight(page, '.tabbar')).offX)
        .toBeLessThan(1);
    }
    // Hồ sơ is long: its last control ends above the bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = (await page.locator('.tabbar').boundingBox())!;
    const last = (await page
      .locator('main :is(a, button):visible')
      .last()
      .boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
  });

  test('follows the system until the cookie chose, on every width (L-Z)', async ({
    page,
    baseURL,
    context,
  }) => {
    const root = page.locator('.learner-app');
    const light = 'rgb(247, 252, 250)';
    const dark = 'rgb(10, 26, 28)';
    await registerReadyLearner(page, baseURL);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/learn');
    expect(await background(page)).toBe(light);
    await expect(root).not.toHaveAttribute('data-theme', /.*/u);
    // No choice: the system decides.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => background(page)).toBe(dark);
    // A choice from / (the same hanlo_theme cookie) wins over the system.
    await context.addCookies([
      { name: 'hanlo_theme', value: 'light', url: baseURL! },
    ]);
    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe(light);
    await context.addCookies([
      { name: 'hanlo_theme', value: 'dark', url: baseURL! },
    ]);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    expect(await background(page)).toBe(dark);
  });

  test('the top-bar button chooses the theme, and it lasts (Q558) @web', async ({
    page,
    baseURL,
  }) => {
    const root = page.locator('.learner-app');
    const button = page.getByRole('button', { name: 'Chế độ tối' });
    await registerReadyLearner(page, baseURL);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/learn');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(root).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => background(page)).toBe('rgb(247, 252, 250)');
    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe('rgb(247, 252, 250)');
  });

  test('the first Tab offers a way past the menu, to the content (L-F2a)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    for (const route of ['/learn', '/learn/videos', '/learn/missing']) {
      await page.goto(route);
      const skip = page.getByRole('link', { name: 'Đến nội dung chính' });
      await expect(skip).not.toBeInViewport();
      await page.keyboard.press('Tab');
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport({ ratio: 1 });
      expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
      await page.keyboard.press('Enter');
      const main = page.getByRole('main');
      await expect(main).toBeFocused();
      await expect(skip).not.toBeInViewport();
      await page.keyboard.press('Tab');
      expect(
        await main.evaluate((item) => item.contains(document.activeElement)),
        route,
      ).toBe(true);
      expect(new URL(page.url()).hash).toBe('');
    }
  });

  test('a dialog fades in and out; the page is usable again at once (L-F2b1)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/profile');
    const opener = page.getByRole('button', { name: /Xuất dữ liệu/u });
    const dialog = page.locator('.privacy-dialog', {
      hasText: 'Yêu cầu xuất dữ liệu',
    });
    /** Closes it and looks before the next frame. */
    const close = () =>
      dialog.evaluate((item: HTMLDialogElement) => {
        const button = [...item.querySelectorAll('button')].find(
          (one) => one.textContent?.trim() === 'Huỷ',
        );
        button?.click();
        return new Promise<Record<string, unknown>>((resolve) => {
          requestAnimationFrame(() =>
            resolve({
              open: item.open,
              painted: getComputedStyle(item).display !== 'none',
              position: getComputedStyle(item).position,
              text: item.textContent !== '',
              focus: document.activeElement?.textContent,
            }),
          );
        });
      });
    await opener.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('opacity', '1');
    const before = (await dialog.boundingBox())!;
    expect(before.width).toBeLessThanOrEqual(520);
    expect(await close()).toMatchObject({
      open: false,
      painted: true,
      position: 'fixed',
      text: true,
      focus: expect.stringContaining('Xuất dữ liệu'),
    });
    await expect(page.locator('.privacy-dialog:visible')).toHaveCount(0);
    await expect(page.getByText('Yêu cầu xuất dữ liệu')).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await opener.click();
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((item) => item.getAnimations().length)).toBe(
      0,
    );
    expect(await close()).toMatchObject({ open: false, painted: false });
  });

  test('focus screens keep their own frame, in the colours of the home page', async ({
    page,
    baseURL,
  }) => {
    const lesson = await readyLessonId('HSK1');
    await registerReadyLearner(page, baseURL);
    await page.goto(`/learn/lessons/${lesson}/practice`);
    await expect(page.locator('.app > .ex')).toBeVisible();
    await expect(page.locator('.w-side')).toBeHidden();
    await expect(page.locator('.tabbar')).toBeHidden();
    // The completion screens and the video player are told apart by class only.
    for (const name of ['ex', 'done-main', 'vidp']) {
      const canvas = await page
        .locator('.app > :is(.ex, .done-main, .vidp)')
        .evaluate((element, className) => {
          element.setAttribute('class', className);
          element.style.backgroundColor = 'var(--cream-50)';
          return getComputedStyle(element).backgroundColor;
        }, name);
      expect(canvas, name).toBe('rgb(247, 252, 250)');
      expect(await background(page), name).toBe('rgba(0, 0, 0, 0)');
    }
  });
});

test.describe('Learner cursor (Q543, Q545) @web', () => {
  const custom = async (page: Page) => {
    // Its code loads after hydration; a mouse keeps moving meanwhile.
    await expect(async () => {
      await page.mouse.move(640, 100);
      await page.mouse.move(660, 100);
      await expect(frame(page)).toHaveCSS('cursor', 'none', { timeout: 200 });
    }).toPass({ timeout: 10_000 });
    await expect(page.locator('.lp2-cursor')).toHaveClass(/is-on/u);
  };
  const system = async (page: Page) => {
    await page.mouse.move(640, 100);
    await page.mouse.move(660, 100);
    await expect(page.locator('.lp2-cursor')).toHaveCount(0);
    await expect(frame(page)).not.toHaveCSS('cursor', 'none');
  };

  test('runs on the public pages as well (L-F2c)', async ({ page }) => {
    // /reminders/off sits in the sign-in frame (Q546, Q557): its LandingShell
    // hides the system cursor on .lp2.au, as on /sign-in.
    for (const [route, root] of [
      ['/terms', '.learner-app'],
      ['/privacy', '.learner-app'],
      ['/reminders/off', '.lp2.au'],
      ['/missing-page', '.learner-app'],
    ] as const) {
      await page.goto(route);
      await expect(async () => {
        await page.mouse.move(640, 300);
        await page.mouse.move(660, 300);
        await expect(page.locator(root)).toHaveCSS('cursor', 'none', {
          timeout: 200,
        });
      }, route).toPass({ timeout: 10_000 });
      await expect(page.locator('.lp2-cursor'), route).toHaveClass(/is-on/u);
      // Over the navy footer the ring turns white.
      const footer = page.locator('footer.w-footer');
      if (await footer.isVisible()) {
        await footer.hover();
        await expect(page.locator('.lp2-cursor')).toHaveAttribute(
          'data-on',
          'footer',
        );
        await expect(page.locator('.lp2-cursor')).toHaveCSS(
          'color',
          'rgb(255, 255, 255)',
        );
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/terms');
    await page.mouse.move(640, 300);
    await expect(page.locator('.lp2-cursor')).toHaveCount(0);
  });

  test('frames a menu item, melts on a call to action, gives fields back', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await custom(page);
    const cursor = page.locator('.lp2-cursor');
    const item = page.locator('.w-nav a[href="/learn/courses"]');
    await item.hover();
    await expect(cursor).toHaveAttribute('data-mode', 'stick');
    const ring = page.locator('.lp2-ring');
    const { width } = (await item.boundingBox())!;
    await expect
      .poll(async () => Math.round((await ring.boundingBox())!.width))
      .toBe(Math.round(width) + 12);
    await page.locator('main .btn--primary:visible').first().hover();
    await expect(cursor).toHaveAttribute('data-mode', 'merge');
    await expect(ring).toHaveCSS('opacity', '0');
    // A control with a cursor of its own does not show both.
    await page.locator('.crs-link').first().hover();
    await expect(page.locator('.crs-link').first()).toHaveCSS('cursor', 'none');
    await page.locator('.w-search input').hover();
    await expect(frame(page)).not.toHaveCSS('cursor', 'none');
    await expect(cursor).not.toHaveClass(/is-on/u);
  });

  test('is off on a lesson and an exam screen, one again after, none with reduced motion', async ({
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await readyLessonId('HSK1');
    const { publishedTestId } = await seedExamIntroFixtures(
      `${testInfo.project.name}-shell-${Date.now()}`,
    );
    await registerReadyLearner(page, baseURL);
    // Through a link of the app: the frame stays mounted.
    await page.goto(`/learn/lessons/${lesson}`);
    await custom(page);
    await page.locator('main .lesson-cta:visible').click();
    await expect(page).toHaveURL(/\/learn\/lessons\/\d+\/\w+$/u);
    await system(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/learn\/lessons\/\d+$/u);
    await custom(page);
    await expect(page.locator('.lp2-cursor')).toHaveCount(1);
    await page.goto('/learn/exam?levelCode=HSK3');
    await custom(page);
    await page.locator(`a[href$="/learn/exam/${publishedTestId}"]`).click();
    await expect(page.locator('.app > .ex')).toBeVisible();
    await system(page);
    await page.goBack();
    await custom(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await system(page);
  });

  test('no shell animation or transition with reduced motion', async ({
    page,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await page.getByRole('link', { name: 'Khoá học', exact: true }).click();
    await expect(card(page)).toHaveAttribute('data-ind', 'slide');
    const { offX, offY } = await highlight(page, '.w-side__card');
    expect(offX + offY).toBeLessThan(0.5);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
