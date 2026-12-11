import { expect, test, type Locator, type Page } from '@playwright/test';

const PASSWORD = 'StrongPassword123!';
const JADE_700 = 'rgb(2, 142, 106)';

function uniqueEmail(tag: string): string {
  return `learner.path.${tag}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.test`;
}

function appOrigin(baseURL: string | undefined): string {
  return new URL(baseURL ?? 'http://127.0.0.1:3200').origin;
}

/**
 * Registers through the BFF and completes onboarding for `targetBand`
 * (default 1) so the learner reaches nextStep 'ready'.
 */
async function registerReadyLearner(
  page: Page,
  baseURL: string | undefined,
  targetBand = 1,
): Promise<void> {
  const origin = appOrigin(baseURL);
  const register = await page.request.post('/api/learner/session/register', {
    headers: { origin, 'content-type': 'application/json' },
    data: { email: uniqueEmail(`band${targetBand}`), password: PASSWORD },
  });
  expect(register.status()).toBe(201);

  await page.goto('/sign-in');
  const completeStatus = await page.evaluate(async (band) => {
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
        targetBand: band,
        dailyMinutes: 15,
        reminderEnabled: true,
        reminderTime: '07:00',
        startDate,
      }),
    });
    return res.status;
  }, targetBand);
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

function levelTab(page: Page, name: string): Locator {
  return page
    .getByRole('tablist', { name: 'Cấp độ HSK' })
    .getByRole('tab', { name, exact: true });
}

function toasts(page: Page): Locator {
  return page.locator('.toast-region[role="status"] .toast');
}

async function readCspViolations(page: Page): Promise<string[] | null> {
  return page.evaluate(() => {
    const value: unknown = Reflect.get(window, '__cspViolations');
    return Array.isArray(value) ? value.map(String) : null;
  });
}

test.describe('Learner path (M2.4b)', () => {
  test('tab Học opens /learn/path on the goal level', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const learnLink = pathLink(page);
    await learnLink.click();
    await expect(page).toHaveURL(/\/learn\/path$/);
    await expect(learnLink).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle('Lộ trình học · Hán Lộ');
    await expect(levelTab(page, 'HSK 1')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const current = page.locator('.trail__node.is-current');
    await expect(current).toHaveCount(1);
    await expect(current.locator('.trail__name')).toHaveText(
      'Greetings & first meetings',
    );
  });

  test('current tile and next-lesson button link to the lesson page', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');
    const all = toasts(page);

    const current = page.locator('a.trail__node.is-current');
    const href = await current.getAttribute('href');
    expect(href).toMatch(/^\/learn\/lessons\/\d+$/);
    // M2.10d F4: the card exists twice (`.path-mid` at 1024–1279px, the
    // mobile bar/≥ 1280px `.path-next`); CSS shows one copy per viewport.
    const nextButton = page.locator(
      'a.path-mid__btn:visible, a.path-next__btn:visible',
    );
    await expect(nextButton).toHaveAttribute('href', href ?? '');

    await current.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(all).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Greetings & first meetings',
    );

    await page.goto('/learn/path');
    await nextButton.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(all).toHaveCount(0);
  });

  test('levels without lessons say they are not open yet', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');
    await expect(page.locator('ol.trail')).toHaveCount(1);

    for (const name of ['HSK 2', 'HSK 4']) {
      await test.step(name, async () => {
        await levelTab(page, name).click();
        await expect(levelTab(page, name)).toHaveAttribute(
          'aria-selected',
          'true',
        );
        // UI-UP 2a1: the shared empty state (components/ui/state.tsx).
        await expect(
          page.getByRole('tabpanel').locator('.state__title'),
        ).toHaveText(`${name} chưa mở.`);
        await expect(page.locator('ol.trail')).toHaveCount(0);
      });
    }
  });

  // UI-UP 2a1 (Q423): the path sheet rises in once; reduced motion attaches
  // none. The trail itself is not staggered (shared with the course page, 2b).
  test('path sheet rises in, and not at all with reduced motion', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');
    const main = page.locator('main.path-body');
    await expect(main).toHaveCSS('animation-name', 'mo-rise');
    await expect(page.locator('ol.trail > li').first()).toHaveCSS(
      'animation-name',
      'none',
    );

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(main).toHaveCSS('animation-name', 'none');
  });

  test('arrow, Home and End keys move between level tabs', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');

    const hsk1 = levelTab(page, 'HSK 1');
    await expect(hsk1).toHaveAttribute('aria-selected', 'true');
    await hsk1.focus();

    const steps: Array<[string, string]> = [
      ['ArrowRight', 'HSK 2'],
      ['ArrowLeft', 'HSK 1'],
      ['End', 'HSK 7–9'],
      ['Home', 'HSK 1'],
    ];
    for (const [key, name] of steps) {
      await test.step(`${key} → ${name}`, async () => {
        await page.keyboard.press(key);
        const tab = levelTab(page, name);
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(tab).toBeFocused();
        await expect(
          page.locator('.path-tab[aria-selected="true"]'),
        ).toHaveCount(1);
      });
    }
  });

  test('HSK 7–9 learner at 195x422 sees the selected tab without overflow', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL, 7);
    await page.setViewportSize({ width: 195, height: 422 });
    await page.goto('/learn/path');

    const tab = levelTab(page, 'HSK 7–9');
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    const box = await tab.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(195);
    }
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollY: window.scrollY,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.scrollY).toBe(0);
  });

  test('keyboard focus shows the jade-700 ring on path controls', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');
    await expect(page.locator('.trail__node')).not.toHaveCount(0);

    const targets: Array<{ label: string; control: Locator }> = [
      {
        label: 'logo',
        // Web: the path head is hidden; the sidebar brand is the logo.
        control: page.locator(isWeb(page) ? '.w-brand' : '.path-head__logo'),
      },
      {
        label: 'selected tab',
        control: page.locator('.path-tab[aria-selected="true"]'),
      },
      {
        label: 'first lesson node',
        control: page.locator('.trail__node').first(),
      },
      {
        label: 'next button',
        // M2.10d F4: the visible copy (`.path-mid` at 1024–1279px).
        control: page.locator(
          '.path-mid__btn:visible, .path-next__btn:visible',
        ),
      },
    ];
    for (const { label, control } of targets) {
      await test.step(label, async () => {
        let reached = false;
        for (let i = 0; i < 30 && !reached; i += 1) {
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
        expect(boxShadow, `${label} focus ring`).toContain(JADE_700);
      });
    }
  });

  test('hard load and client navigation raise no CSP violation', async ({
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

    await page.goto('/learn/path');
    await expect(page.locator('.trail__node.is-current')).toHaveCount(1);
    expect(await readCspViolations(page)).toEqual([]);
    expect(cspConsole).toEqual([]);

    await tabBar(page).getByRole('link', { name: 'Trang chủ' }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.locator('.home-explore')).toBeVisible();
    expect(await readCspViolations(page)).toEqual([]);
    expect(cspConsole).toEqual([]);

    await pathLink(page).click();
    await expect(page).toHaveURL(/\/learn\/path$/);
    await expect(page.locator('.trail__node.is-current')).toHaveCount(1);
    expect(await readCspViolations(page)).toEqual([]);
    expect(cspConsole).toEqual([]);
  });

  test('selected tab indicator keeps its color in forced colors', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/learn/path');
    const selected = page.locator('.path-tab[aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    const adjust = await selected.evaluate(
      (node) => window.getComputedStyle(node, '::after').forcedColorAdjust,
    );
    expect(adjust).toBe('none');
  });

  // PO 30/11 (M2.14a): the trail replaced the lesson grid; at large zoom
  // the page must not scroll sideways, the number must not touch the state
  // badge, and a name must not reach the node of the next row.
  for (const [width, height] of [
    [299, 640],
    [310, 640],
    [360, 800],
    [430, 900],
  ] as const) {
    test(`fits ${width}px: no side scroll, no number over the badge, no name over the next node`, async ({
      page,
      baseURL,
    }) => {
      await registerReadyLearner(page, baseURL);
      await page.setViewportSize({ width, height });
      await page.goto('/learn/path');
      await expect(page.locator('.trail__node.is-current')).toHaveCount(1);

      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);

      const problems = await page.evaluate(() => {
        const apart = (a: DOMRect, b: DOMRect) =>
          a.right <= b.left ||
          b.right <= a.left ||
          a.bottom <= b.top ||
          b.bottom <= a.top;
        const nodes = Array.from(document.querySelectorAll('.trail__node'));
        return nodes.flatMap((node, index) => {
          const out: string[] = [];
          const no = node.querySelector('.trail__no')?.getBoundingClientRect();
          const badge = node
            .querySelector('.trail__badge')
            ?.getBoundingClientRect();
          if (no && badge && !apart(no, badge)) out.push(`${index} no/badge`);
          const name = node
            .querySelector('.trail__name')
            ?.getBoundingClientRect();
          const next = nodes[index + 1]?.getBoundingClientRect();
          if (name && next && !apart(name, next))
            out.push(`${index} name/next`);
          return out;
        });
      });
      expect(problems).toEqual([]);
    });
  }

  test('fits ≤ 299px with a one-line next bar', async ({ page, baseURL }) => {
    await registerReadyLearner(page, baseURL);
    await page.setViewportSize({ width: 195, height: 422 });
    await page.goto('/learn/path');
    await expect(page.locator('.trail__node.is-current')).toHaveCount(1);

    const fits = await page.evaluate(() => {
      const bar = document.querySelector('.path-next');
      if (!bar) return null;
      const outer = bar.getBoundingClientRect();
      return ['.path-next__label', '.path-next__title'].map((selector) => {
        const box = bar.querySelector(selector)?.getBoundingClientRect();
        return box
          ? box.top >= outer.top &&
              box.bottom <= outer.bottom &&
              box.left >= outer.left &&
              box.right <= outer.right
          : false;
      });
    });
    expect(fits).toEqual([true, true]);
  });

  test('focused empty level panel shows an inset focus ring', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/path');
    await expect(page.locator('ol.trail')).toHaveCount(1);

    await levelTab(page, 'HSK 2').click();
    await expect(
      page.getByRole('tabpanel').locator('.state__title'),
    ).toHaveText('HSK 2 chưa mở.');
    const panel = page.getByRole('tabpanel');
    await expect(panel).toHaveAttribute('tabindex', '0');

    let reached = false;
    for (let i = 0; i < 30 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await panel.evaluate((node) => node === document.activeElement);
    }
    expect(reached, 'panel reachable by Tab').toBe(true);
    expect(await panel.evaluate((node) => node.matches(':focus-visible'))).toBe(
      true,
    );
    const boxShadow = await panel.evaluate(
      (node) => window.getComputedStyle(node).boxShadow,
    );
    expect(boxShadow).toContain('inset');
    const paddingBottom = (node: Element) =>
      window.getComputedStyle(node).paddingBottom;
    // Mobile keeps 8px under the "chưa mở" line; on the web the panel is a
    // subgrid row of the page grid with no padding (M2.10a).
    expect(await panel.evaluate(paddingBottom)).toBe(
      isWeb(page) ? '0px' : '8px',
    );

    await levelTab(page, 'HSK 3').click();
    await expect(page.locator('ol.trail')).toHaveCount(1);
    expect(await page.getByRole('tabpanel').evaluate(paddingBottom)).toBe(
      '0px',
    );
  });

  test('level tabs are hittable across their full 44px height', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/learn/path');
    // UI-UP 2a1: measure after the sheet's rise (Q423); mid-transform boxes
    // can come back a sub-pixel short (43.99999 at tablet-768).
    await page
      .locator('main.path-body')
      .evaluate((main) =>
        Promise.all(
          main.getAnimations().map((animation) => animation.finished),
        ),
      );
    const tab = page.getByRole('tab', { name: 'HSK 2' });
    const box = await tab.boundingBox();
    if (!box) throw new Error('HSK 2 tab has no box');
    expect(box.height).toBeGreaterThanOrEqual(44);
    const hits = await tab.evaluate(
      (node, ys) =>
        ys.map(
          (y) =>
            document
              .elementFromPoint(
                node.getBoundingClientRect().left +
                  node.getBoundingClientRect().width / 2,
                y,
              )
              ?.closest('[role="tab"]') === node,
        ),
      [box.y + 1, box.y + box.height - 1],
    );
    expect(hits).toEqual([true, true]);
  });

  test('keeps the focused level tab outline inside the tab in forced colors', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/learn/path');
    const selected = page.locator('.path-tab[aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    let reached = false;
    for (let i = 0; i < 20 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await selected.evaluate(
        (node) => node === document.activeElement,
      );
    }
    expect(reached).toBe(true);
    await expect(selected).toHaveCSS('outline-offset', '-3px');
  });
});
