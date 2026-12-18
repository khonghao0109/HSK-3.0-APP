import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

// M2.10c: khung công khai `.w-public` (PO Q81) — hai trang pháp lý `/terms`,
// `/privacy`; trang chủ `/` ở learner-landing.spec.ts (Q540). Chỉ desktop-1024 và desktop-1440 chạy
// (`@web` bị grepInvert ở mobile-390 và tablet-768, như learner-web.spec.ts).
//
// File này KHÔNG cần fixture dữ liệu, và đó là cách tự chứa mạnh nhất: hai
// route đều công khai, không đọc DB, không phụ thuộc seed hay fixture của spec
// khác (bài học F1 của M2.10d). Mọi bước đều idempotent và chạy lại được trên
// cùng một DB.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Ba nhóm link của mẫu `docs/ui_reference/web/index.html` + `terms.html`. */
const FOOTER_GROUPS: ReadonlyArray<
  readonly [group: string, links: ReadonlyArray<readonly [string, string]>]
> = [
  [
    'Giới thiệu',
    [
      ['Lộ trình HSK', '/#levels'],
      ['Tính năng', '/#features'],
      ['Câu hỏi thường gặp', '/#faq'],
    ],
  ],
  [
    'Tài khoản',
    [
      ['Đăng nhập', '/sign-in'],
      ['Đăng ký', '/sign-up'],
    ],
  ],
  [
    'Pháp lý',
    [
      ['Điều khoản sử dụng', '/terms'],
      ['Chính sách bảo mật', '/privacy'],
    ],
  ],
];

interface PublicRoute {
  path: string;
  h1: string;
  /** Selector có ít nhất một vùng chạm 44×44 trên route này. */
  touchTargets: string[];
}

const PUBLIC_ROUTES: readonly PublicRoute[] = [
  {
    path: '/terms',
    h1: 'Điều khoản sử dụng',
    touchTargets: [
      '.w-pubnav a',
      '.legal__toc a',
      '.legal__back',
      '.w-footer a',
    ],
  },
  {
    path: '/privacy',
    h1: 'Chính sách bảo mật',
    touchTargets: [
      '.w-pubnav a',
      '.legal__toc a',
      '.legal__back',
      '.w-footer a',
    ],
  },
];

function pubnav(page: Page): Locator {
  return page.locator('.w-pubnav');
}

function footer(page: Page): Locator {
  return page.locator('footer.w-footer');
}

async function hrefs(locator: Locator): Promise<Array<string | null>> {
  return locator.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('href')),
  );
}

/** Như learner-web.spec.ts: mọi vùng chạm hiển thị đều ≥ 44×44. */
async function expectTouchTargets(
  page: Page,
  selector: string,
  label: string,
): Promise<void> {
  const targets = page.locator(selector);
  const count = await targets.count();
  expect(count, `${label}: ${selector} rendered`).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const target = targets.nth(index);
    if (!(await target.isVisible())) continue;
    const name = (
      (await target.getAttribute('aria-label')) ??
      (await target.textContent()) ??
      ''
    )
      .trim()
      .replace(/\s+/gu, ' ')
      .slice(0, 30);
    const box = await target.boundingBox();
    expect(box, `${label}: ${selector} "${name}" has a box`).not.toBeNull();
    if (!box) continue;
    expect
      .soft(box.width, `${label}: ${selector} "${name}" width`)
      .toBeGreaterThanOrEqual(44);
    expect
      .soft(box.height, `${label}: ${selector} "${name}" height`)
      .toBeGreaterThanOrEqual(44);
  }
}

async function horizontalOverflow(page: Page): Promise<{
  scrollWidth: number;
  clientWidth: number;
}> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

test.describe('Learner web public frame (M2.10c) @web', () => {
  test.describe.configure({ timeout: 90_000 });

  test('the public frame replaces the tab bar on both routes', async ({
    page,
  }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route.path);
      await expect(pubnav(page), `pubnav ${route.path}`).toBeVisible();
      await expect(
        page.locator('.tabbar'),
        `tab bar ${route.path}`,
      ).toBeHidden();
      await expect(footer(page), `footer ${route.path}`).toBeVisible();
      // Một `<main>` duy nhất trong DOM (learner-a11y.spec.ts đếm theo DOM,
      // không lọc hiển thị) và đúng một h1 nhìn thấy.
      expect(
        await page.locator('main').count(),
        `main count ${route.path}`,
      ).toBe(1);
      await expect(
        page.locator('h1:visible'),
        `visible h1 ${route.path}`,
      ).toHaveText(route.h1);
      // Không còn chrome mobile nào lọt lên web.
      await expect(
        page.locator('.appbar'),
        `appbar ${route.path}`,
      ).toBeHidden();
    }
  });

  test('legal nav, table of contents and footer link to the right places', async ({
    page,
  }) => {
    await page.goto('/terms');
    expect(await hrefs(page.locator('.w-pubnav__end a'))).toEqual(['/sign-in']);
    expect(await hrefs(page.locator('.legal__toc a'))).toEqual([
      '/terms',
      '/privacy',
    ]);
    await expect(
      page.locator('.legal__toc a[aria-current="page"]'),
      'aria-current /terms',
    ).toHaveText(/Điều khoản sử dụng/u);
    await expect(page.locator('.legal__back')).toHaveAttribute('href', '/');
    await expect(page.locator('.legal__see a')).toHaveAttribute(
      'href',
      '/privacy',
    );
    // M2.1f: văn bản thật, một bản duy nhất trong DOM.
    await expect(page.locator('.legal__text')).toContainText(
      'Bản dùng cho đồ án.',
    );
    await expect(page.locator('.legal__text').getByRole('table')).toHaveCount(
      2,
    );

    await page.goto('/privacy');
    await expect(
      page.locator('.legal__toc a[aria-current="page"]'),
      'aria-current /privacy',
    ).toHaveText(/Chính sách bảo mật/u);
    await expect(page.locator('.legal__see a')).toHaveAttribute(
      'href',
      '/terms',
    );
    // Q444: mục "Trợ lý AI" (12 câu) hiện cho mọi người, kể cả khách; "Tra từ
    // bằng camera" (7 câu, Q446, Q466) theo sau, nay nằm trong văn bản đầy đủ.
    const text = page.locator('.legal__text');
    const items = (heading: string) =>
      text
        .getByRole('heading', { level: 3, name: heading })
        .locator('xpath=following-sibling::ul[1]/li');
    await expect(items('Trợ lý AI')).toHaveCount(12);
    await expect(items('Tra từ bằng camera')).toHaveCount(7);
    // Q487 (M7.3), nay là một câu trong mục "Nhắc học".
    await expect(items('Nhắc học')).toContainText([
      'Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.',
    ]);
    await expect(text).not.toContainText('đang được cập nhật');
  });

  test('footer carries the three sample groups on both routes', async ({
    page,
  }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route.path);
      await expect(
        footer(page).getByRole('link', { name: 'Hán Lộ' }),
        `brand ${route.path}`,
      ).toHaveAttribute('href', '/');
      await expect(footer(page), `copyright ${route.path}`).toContainText(
        '© 2026 Hán Lộ',
      );
      for (const [group, links] of FOOTER_GROUPS) {
        const nav = footer(page).getByRole('navigation', { name: group });
        await expect(nav, `${group} @ ${route.path}`).toBeVisible();
        for (const [label, href] of links) {
          await expect(
            nav.getByRole('link', { name: label }),
            `${label} @ ${route.path}`,
          ).toHaveAttribute('href', href);
        }
      }
    }
  });

  test('touch targets are at least 44x44 (Q42/Q69)', async ({ page }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route.path);
      for (const selector of route.touchTargets) {
        await expectTouchTargets(page, selector, route.path);
      }
    }
  });

  test('no horizontal overflow at 1024 and 1440', async ({ page }) => {
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route.path);
        await expect(pubnav(page)).toBeVisible();
        const layout = await horizontalOverflow(page);
        expect
          .soft(
            layout.scrollWidth,
            `${route.path} at ${width} (scroll ${layout.scrollWidth} / client ${layout.clientWidth})`,
          )
          .toBeLessThanOrEqual(layout.clientWidth);
      }
    }
  });

  test('Tab order runs nav, then content, then footer', async ({ page }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.goto(route.path);
      const order: string[] = [];
      for (let i = 0; i < 60 && order.at(-1) !== 'footer'; i += 1) {
        await page.keyboard.press('Tab');
        order.push(
          await page.evaluate(() => {
            const element = document.activeElement;
            if (element?.closest('.w-pubnav')) return 'nav';
            if (element?.closest('footer.w-footer')) return 'footer';
            if (element?.closest('main')) return 'content';
            return 'other';
          }),
        );
      }
      expect(order.length, `tab stops ${route.path}`).toBeGreaterThan(4);
      expect(order[0], `first stop ${route.path}`).toBe('nav');
      expect(
        order.indexOf('content'),
        `content after nav ${route.path}`,
      ).toBeGreaterThan(order.lastIndexOf('nav'));
      expect(
        order.indexOf('footer'),
        `footer after content ${route.path}`,
      ).toBeGreaterThan(order.lastIndexOf('content'));
      expect(order, `no stray focus ${route.path}`).not.toContain('other');
    }
  });

  test('axe WCAG 2.1 AA is clean on both public routes', async ({ page }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route.path);
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page })
        .withTags(AXE_TAGS)
        .analyze();
      expect
        .soft(
          violations.map(
            (violation) =>
              `${violation.id}: ${violation.nodes
                .map((node) => node.target.join(' '))
                .join(' | ')}`,
          ),
          `axe ${route.path}`,
        )
        .toEqual([]);
    }
  });
});
