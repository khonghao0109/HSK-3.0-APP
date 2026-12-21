import { expect, test, type Locator, type Page } from '@playwright/test';

const PASSWORD = 'StrongPassword123!';
const TOAST_COMING_SOON = 'Tính năng sắp ra mắt.';
const TOAST_NOTIFICATIONS = 'Thông báo sẽ có khi tính năng ra mắt.';
// Q12: solid jade-700 focus ring (no alpha).
const JADE_700_RING = 'rgb(2, 142, 106) 0px 0px 0px 3px';

function uniqueEmail(tag: string): string {
  return `learner.home.${tag}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.test`;
}

function appOrigin(baseURL: string | undefined): string {
  return new URL(baseURL ?? 'http://127.0.0.1:3200').origin;
}

/**
 * Registers through the BFF (cookies land in the page context), completes
 * onboarding for HSK1 so /learn renders Home (nextStep 'ready').
 */
async function registerReadyLearner(
  page: Page,
  baseURL: string | undefined,
  name?: string,
): Promise<void> {
  const origin = appOrigin(baseURL);
  const body: Record<string, string> = {
    email: uniqueEmail(name ? 'named' : 'anon'),
    password: PASSWORD,
  };
  if (name) body.name = name;

  const register = await page.request.post('/api/learner/session/register', {
    headers: { origin, 'content-type': 'application/json' },
    data: body,
  });
  expect(register.status()).toBe(201);

  // Need a document on the app origin before calling fetch from the page.
  await page.goto('/sign-in');
  const completeStatus = await page.evaluate(async () => {
    const now = new Date();
    const startDate = [
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const res = await fetch('/api/learner/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learningPurpose: 'hsk_exam',
        targetBand: 1,
        dailyMinutes: 15,
        reminderEnabled: true,
        reminderTime: '07:00',
        startDate,
      }),
    });
    return res.status;
  });
  expect(completeStatus).toBe(200);
}

function tabBar(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Điều hướng chính' });
}

/** M2.10a: from 1024px the sidebar (`.w-side`) replaces the tab bar. */
function isWeb(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

/** Link to Lộ trình: tab "Học" on mobile, sidebar "Lộ trình học" on web. */
function pathLink(page: Page): Locator {
  return tabBar(page).getByRole('link', {
    name: isWeb(page) ? 'Lộ trình học' : 'Học',
    exact: true,
  });
}

/** Hồ sơ: last tab on mobile, the sidebar profile cell on web. */
function profileLink(page: Page): Locator {
  return isWeb(page)
    ? page.locator('.w-side').getByRole('link', { name: 'Hồ sơ' })
    : tabBar(page).getByRole('link', { name: 'Hồ sơ' });
}

function toast(page: Page): Locator {
  return page.locator('.toast-region[role="status"]');
}

test.describe('Learner Home (M2.4a)', () => {
  test('heads a named learner\'s home with "Hôm nay" and the date', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL, 'Lan');
    await page.goto('/learn');
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay');
    await expect(page.locator('.home-hero__greet p')).toHaveText(
      /^(Thứ [A-ZÀ-Ỹ]\S*|Chủ Nhật), \d{2}\/\d{2}\/\d{4}$/u,
    );
  });

  // UI-UP 2a1 (Q423): the blocks of the home body rise in 40ms apart (one
  // rise each, no page-in on top); reduced motion attaches no animation.
  test('home blocks rise in 40ms apart, and not at all with reduced motion', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    const blocks = page.locator('main.home-body > *');
    await expect(page.locator('main.home-body')).toHaveCSS(
      'animation-name',
      'none',
    );
    await expect(blocks.nth(0)).toHaveCSS('animation-name', 'mo-rise');
    await expect(blocks.nth(0)).toHaveCSS('animation-delay', '0s');
    await expect(blocks.nth(1)).toHaveCSS('animation-delay', '0.04s');
    // Each block rises once: nothing inside it is staggered again.
    await expect(page.locator('.home-explore > li').first()).toHaveCSS(
      'animation-name',
      'none',
    );

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(blocks.nth(0)).toHaveCSS('animation-name', 'none');
    await expect(blocks.nth(1)).toHaveCSS('animation-name', 'none');
  });

  // W-09 (TL 11/12/2026): no learn/loading.tsx; the clicked sidebar or tab
  // link shows a bar while its page loads, and the URL keeps real redirects.
  test('the clicked navigation link shows a bar while its page loads', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay');
    await page.waitForLoadState('networkidle');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === '/learn/path',
      async (route) => {
        if (route.request().headers()['rsc']) await held;
        await route.continue();
      },
    );
    const link = page
      .locator(':is(.w-nav, .tabbar) > a[href="/learn/path"]:visible')
      .first();
    await link.click();
    const bar = link.locator('.nav-pending');
    await expect(bar).toHaveClass(/\bis-pending\b/u);
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    release();
    await expect(page).toHaveURL(/\/learn\/path$/u);
    await expect(page.locator('.nav-pending.is-pending')).toHaveCount(0);
  });

  test('heads an unnamed learner\'s home with "Hôm nay"', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay');
  });

  test('each not-yet-shipped control shows its exact toast text', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const nav = tabBar(page);
    const controls: Array<{ label: string; control: Locator; text: string }> = [
      {
        label: 'bell',
        control: page.getByRole('button', { name: 'Thông báo' }),
        text: TOAST_NOTIFICATIONS,
      },
      {
        label: 'Đọc hiểu',
        control: page
          .locator('.home-explore')
          .getByRole('button', { name: 'Đọc hiểu' }),
        text: TOAST_COMING_SOON,
      },
    ];

    // Wait for earlier toasts to expire (2.4 s) so each click must add
    // exactly one toast carrying its own text.
    const toasts = toast(page).locator('.toast');
    for (const { label, control, text } of controls) {
      await test.step(label, async () => {
        await expect(control).toHaveCount(1);
        await expect(toasts).toHaveCount(0);
        await control.click();
        await expect(toasts).toHaveCount(1);
        await expect(toasts).toHaveText(text);
        await expect(toasts).toBeVisible();
      });
    }

    // M2.4b links tab Học to the path (Q22): it navigates instead of toasting.
    await expect(pathLink(page)).toHaveAttribute('href', '/learn/path');
    // M3.3b (Q271) links Ôn tập, M4.5 B1 (7dcb63f) links Thi thử.
    await expect(nav.getByRole('link', { name: 'Ôn tập' })).toHaveAttribute(
      'href',
      '/learn/review',
    );
    await expect(
      page.locator('.home-explore').getByRole('link', { name: 'Thi thử' }),
    ).toHaveAttribute('href', '/learn/exam');
    // M2.5a: Home's lesson entry links to its lesson page instead of
    // toasting. C3b-UI2 (TL 24/11): that entry is the course block's
    // "Học tiếp", which replaced the Tiếp tục học card (in "Bài tiếp theo"
    // from 1024px, Q554; only the one on screen is a link).
    await expect(page.getByRole('link', { name: /^Học tiếp/ })).toHaveAttribute(
      'href',
      /^\/learn\/lessons\/\d+$/u,
    );
  });

  test('reaches the video list from the "Video" tile of Khám phá (M3.8b)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    const tile = page
      .locator('.home-explore')
      .getByRole('link', { name: 'Video', exact: true });
    await expect(tile).toBeVisible();
    await tile.click();
    await expect(page).toHaveURL(/\/learn\/videos$/u);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video học tiếng Trung' }),
    ).toBeVisible();
  });

  test('marks the active tab with aria-current="page"', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    const nav = tabBar(page);
    const home = nav.getByRole('link', { name: 'Trang chủ' });
    const profile = profileLink(page);

    await page.goto('/learn');
    await expect(home).toHaveAttribute('aria-current', 'page');
    await expect(profile).not.toHaveAttribute('aria-current', /.*/);
    // Q23: label jade-800, icon jade-700 (tab bar). The web sidebar item
    // (mẫu web.css) keeps the icon in the jade-800 of its label.
    await expect(home).toHaveCSS('color', 'rgb(6, 122, 96)');
    await expect(home.locator('.icon')).toHaveCSS(
      'color',
      isWeb(page) ? 'rgb(6, 122, 96)' : 'rgb(2, 142, 106)',
    );

    await page.goto('/learn/profile');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hồ sơ');
    await expect(profile).toHaveAttribute('aria-current', 'page');
    await expect(home).not.toHaveAttribute('aria-current', /.*/);

    // Forced colors: the icon follows the system color of its own tab.
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/learn');
    const labelColor = await home.evaluate(
      (node) => window.getComputedStyle(node).color,
    );
    await expect(home.locator('.icon')).toHaveCSS('color', labelColor);
  });

  test('logs out from /learn/profile and lands on /', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/profile');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(new URL('/', appOrigin(baseURL)).href);

    await page.goto('/learn');
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test('client navigation Hồ sơ → Trang chủ raises no CSP violation', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);

    const cspConsole: string[] = [];
    page.on('console', (message) => {
      const text = message.text();
      if (text.includes('Content Security Policy')) cspConsole.push(text);
    });
    await page.addInitScript(() => {
      const store: string[] = [];
      Object.defineProperty(window, '__cspViolations', { value: store });
      document.addEventListener('securitypolicyviolation', (event) => {
        store.push(`${event.violatedDirective} ${event.blockedURI}`);
      });
    });

    await page.goto('/learn/profile');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hồ sơ');

    await tabBar(page).getByRole('link', { name: 'Trang chủ' }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.home-explore')).toBeVisible();

    const violations = await page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : null;
    });
    expect(violations).toEqual([]);
    expect(cspConsole).toEqual([]);

    // Hard load as well: the server render must not need inline styles either.
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.home-gauge')).toBeVisible();
    const hardLoadViolations = await page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : null;
    });
    expect(hardLoadViolations).toEqual([]);
    expect(cspConsole).toEqual([]);
  });

  test('keyboard focus shows the jade-700 ring on every tab bar item', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const nav = tabBar(page);
    const items = nav.locator(':scope > a, :scope > button');
    const web = isWeb(page);
    // Web: the five items of the sidebar "Điều hướng chính", "Khoá học"
    // included (C3b-UI; Hồ sơ is the profile cell); its ring is not inset
    // (not at the screen edge). Mobile: the five tab bar items.
    await expect(items).toHaveCount(5);
    const firstItem = items.first();

    // Tab through the page until the first tab bar item gets focus.
    let reached = false;
    for (let i = 0; i < 60 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await firstItem.evaluate(
        (node) => node === document.activeElement,
      );
    }
    expect(reached).toBe(true);

    const expectedLabels = web
      ? ['Trang chủ', 'Lộ trình học', 'Khoá học', 'Tra từ', 'Ôn tập']
      : ['Trang chủ', 'Học', 'Tra từ', 'Ôn tập', 'Hồ sơ'];
    for (const [index, label] of expectedLabels.entries()) {
      const item = items.nth(index);
      await expect(item).toBeFocused();
      await expect(item).toHaveText(label);
      expect(
        await item.evaluate((node) => node.matches(':focus-visible')),
      ).toBe(true);
      const boxShadow = await item.evaluate(
        (node) => window.getComputedStyle(node).boxShadow,
      );
      expect(boxShadow).toContain(JADE_700_RING);
      if (web) {
        expect(boxShadow, `${label} ring`).not.toContain('inset');
      } else {
        expect(boxShadow, `${label} ring is inset`).toContain('inset');
      }
      if (index < expectedLabels.length - 1) {
        await page.keyboard.press('Tab');
      }
    }
  });

  test('keyboard focus shows the jade-700 ring on Home controls', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Web: logo, bell and avatar of the hero are hidden; their copies are
    // the sidebar brand and the top bar bell and avatar (M2.10a).
    const targets: Array<{ label: string; control: Locator }> = isWeb(page)
      ? [
          { label: 'logo', control: page.locator('.w-brand') },
          {
            label: 'bell',
            control: page.locator('.w-top .icon-btn[aria-label="Thông báo"]'),
          },
          { label: 'avatar', control: page.locator('.w-top__me') },
        ]
      : [
          { label: 'logo', control: page.locator('.home-hero__logo') },
          { label: 'bell', control: page.locator('.home-hero__bell') },
          { label: 'avatar', control: page.locator('.home-hero__avatar') },
        ];
    // C3b-UI2 (TL 24/11): the lesson entry is the course block's "Học tiếp";
    // from 1024px the one of "Bài tiếp theo" (Q554).
    const lesson = page
      .locator(isWeb(page) ? '.home-next' : '.crs-home')
      .getByRole('link', { name: /^Học tiếp/ });
    await expect(lesson).toHaveCount(1);
    targets.push({ label: 'lesson', control: lesson });
    targets.push({
      label: 'first explore',
      // Thi thử is a link since 7dcb63f.
      control: page.locator('.home-explore > li:first-child > a'),
    });

    for (const { label, control } of targets) {
      await test.step(label, async () => {
        let reached = false;
        for (let i = 0; i < 20 && !reached; i += 1) {
          await page.keyboard.press('Tab');
          reached = await control.evaluate(
            (node) => node === document.activeElement,
          );
        }
        expect(reached, `${label} reachable by Tab`).toBe(true);
        expect(
          await control.evaluate((node) => node.matches(':focus-visible')),
        ).toBe(true);
        const boxShadow = await control.evaluate(
          (node) => window.getComputedStyle(node).boxShadow,
        );
        expect(boxShadow, `${label} focus ring`).toContain('rgb(2, 142, 106)');
      });
    }
  });

  test('keeps the gauge, the bar and the toast readable in forced colors', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const gaugeImage = await page
      .locator('.home-gauge')
      .evaluate((node) => window.getComputedStyle(node).backgroundImage);
    expect(gaugeImage).toContain('conic-gradient');

    // C3b-UI2 (TL 24/11): the course block's bar replaced the lesson card's.
    const bar = page.locator('.crs-home .progress');
    await expect(bar).toHaveCount(1);
    await expect(bar.locator('> span')).toHaveCSS(
      'forced-color-adjust',
      'none',
    );
    const barBorder = await bar.evaluate((node) =>
      parseFloat(window.getComputedStyle(node).borderTopWidth),
    );
    expect(barBorder).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Thông báo' }).click();
    const toastBorder = await page
      .locator('.toast')
      .first()
      .evaluate((node) =>
        parseFloat(window.getComputedStyle(node).borderTopWidth),
      );
    expect(toastBorder).toBeGreaterThan(0);
  });

  // Q560 (PO 21/12): nine tiles, no short row at any width.
  test('balances the stat cards and the course | next lesson row (PO 21/12) @web', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    const box = async (selector: string) => {
      const found = await page.locator(selector).first().boundingBox();
      expect(found, selector).not.toBeNull();
      return found!;
    };
    // Three stat cards: one height, the label at one height in each.
    const stats = await page.locator('.home-stat').evaluateAll((cards) =>
      cards.map((card) => {
        const r = card.getBoundingClientRect();
        const label = card.querySelector('h2')!.getBoundingClientRect();
        return { h: r.height, top: r.top, label: label.top - r.top };
      }),
    );
    expect(stats).toHaveLength(3);
    for (const stat of stats) {
      expect(Math.abs(stat.h - stats[0]!.h)).toBeLessThanOrEqual(1);
      expect(Math.abs(stat.top - stats[0]!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(stat.label - stats[0]!.label)).toBeLessThanOrEqual(1);
    }
    // The tag of "Bài tiếp theo" is as wide as its words, like the left one.
    const tag = page.locator('.home-next .crs-home__tag');
    const fit = await tag.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const style = window.getComputedStyle(node);
      return (
        node.getBoundingClientRect().width -
        range.getBoundingClientRect().width -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight)
      );
    });
    expect(fit).toBeLessThanOrEqual(2);
    // From 1280px the course card and the aside share their top and height.
    const course = await box('.home-pair > .crs-home');
    const aside = await box('.home-pair > .home-aside');
    if ((page.viewportSize()?.width ?? 0) >= 1280) {
      expect(Math.abs(course.y - aside.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(course.height - aside.height)).toBeLessThanOrEqual(1);
      // "Học tiếp" sits on the bottom edge of its card (its padding + border).
      const card = await box('.home-next');
      const next = await box('.home-next .btn');
      const inset = await page
        .locator('.home-next')
        .evaluate(
          (node) =>
            parseFloat(window.getComputedStyle(node).paddingBottom) +
            parseFloat(window.getComputedStyle(node).borderBottomWidth),
        );
      expect(
        Math.abs(card.y + card.height - (next.y + next.height) - inset),
      ).toBeLessThanOrEqual(1);
    } else {
      expect(aside.y).toBeGreaterThan(course.y + course.height);
    }
  });

  test('lays out Khám phá in full rows of equal tiles', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    const tiles = page.locator('.home-explore > li');
    await expect(tiles).toHaveCount(9);
    const boxes = await tiles.evaluateAll((items) =>
      items.map((item) => {
        const box = item.getBoundingClientRect();
        return { top: Math.round(box.top), width: Math.round(box.width) };
      }),
    );
    const rows = new Map<number, number>();
    for (const box of boxes) rows.set(box.top, (rows.get(box.top) ?? 0) + 1);
    expect([...rows.values()]).toEqual([3, 3, 3]);
    expect(new Set(boxes.map((box) => box.width)).size).toBe(1);
  });

  for (const [width, height] of [
    [195, 422],
    [299, 600],
  ] as const) {
    test(`fits /learn at ${width}x${height} without horizontal overflow`, async ({
      page,
      baseURL,
    }) => {
      await registerReadyLearner(page, baseURL);
      await page.setViewportSize({ width, height });
      await page.goto('/learn');
      // C3b-UI2 (TL 24/11): the course block replaced the lesson card.
      await expect(page.locator('.crs-home')).toHaveCount(1);

      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        lessonRight:
          document.querySelector('.crs-home')?.getBoundingClientRect().right ??
          Number.POSITIVE_INFINITY,
        explore: [
          ...document.querySelectorAll('.home-explore :is(a, button)'),
        ].map((node) => ({
          label: node.textContent?.trim() ?? '',
          width: node.getBoundingClientRect().width,
        })),
      }));
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.lessonRight).toBeLessThanOrEqual(width);
      // Q560: the "Trợ lý AI" tile shows without an AI grant too (nine tiles).
      expect(layout.explore.map((tile) => tile.label)).toEqual([
        'Thi thử',
        'Video',
        'Phát âm',
        'Đọc hiểu',
        'Tài liệu',
        'Trợ lý AI',
        'Hội thoại',
        'Nhận diện chữ',
        'Hỗ trợ',
      ]);
      for (const tile of layout.explore) {
        expect(tile.width, tile.label).toBeGreaterThanOrEqual(44);
      }
    });
  }
});
