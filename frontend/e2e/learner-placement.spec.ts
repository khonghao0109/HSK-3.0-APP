import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as playwrightRequest,
  test,
  type Page,
  type TestInfo,
} from '@playwright/test';

import { PLACEMENT_FORBIDDEN_KEYS } from '../src/features/learner-placement/placement-forbidden-keys';
import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  PASSWORD,
  backendLogin,
  readCspViolations,
  sharedExamMedia,
  watchCsp,
} from './support/learner-fixtures';

// M2.3b: the placement flow against a real backend started with
// PLACEMENT_ENABLED=true (playwright.config.ts runs this file only then):
//   PLACEMENT_ENABLED=true npm run test:e2e:stack -- e2e/learner-placement.spec.ts
// The spec publishes its own HSK1–HSK3 questions on the disposable DB and
// deletes them again.

const ADMIN_EMAIL = 'admin.frontend@example.test';
const ADMIN_PASSWORD = 'FrontendTest-Admin-123';
const MARK = 'e2e-placement';
const HIDDEN_EXPLANATION = 'e2e-placement-secret-explanation';
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Evidence screenshots at CSS scale, only when a directory is given. */
const SHOTS_DIR = process.env.HSK_SHOTS_DIR;

async function shot(page: Page, info: TestInfo, state: string) {
  if (!SHOTS_DIR) return;
  await mkdir(SHOTS_DIR, { recursive: true });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: path.join(SHOTS_DIR, `${info.project.name}-${state}.png`),
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
}

/** Q12: the solid jade-700 focus ring. */
const SOLID_JADE_700 = /rgb\(2, 142, 106\)/;

/** From 1024px the web frame of the mockups applies. */
function isWeb(info: TestInfo): boolean {
  return info.project.name.startsWith('desktop');
}

/** The CSS the unit tests cannot see: layout hooks of the two choice steps. */
async function expectChoiceLayout(page: Page, info: TestInfo) {
  if (!isWeb(info)) return;
  await expect(page.locator('.obc .obw-summary')).toHaveCSS(
    'position',
    'sticky',
  );
  await expect(page.locator('.obc-back')).toBeVisible();
}

async function expectConfirmLayout(page: Page, info: TestInfo) {
  const box = async (selector: string) => {
    const found = await page.locator(selector).boundingBox();
    if (!found) throw new Error(`${selector} has no box`);
    return found;
  };
  expect((await box('.obc-info')).y).toBeLessThan(
    (await box('.obc .obw-tip')).y,
  );
  if (isWeb(info)) return;
  await expect(page.locator('.obc .btn--ghost')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
}

async function expectTestLayout(page: Page, info: TestInfo) {
  if (isWeb(info)) {
    // The counter stays on the 72px bar, and the skill line only exists here.
    const count = await page.locator('.pt-count').boundingBox();
    expect((count?.y ?? 99) + (count?.height ?? 0)).toBeLessThanOrEqual(72);
    await expect(page.locator('.pt-kicker')).toBeVisible();
  } else {
    await expect(page.locator('.pt-kicker')).toBeHidden();
  }
  await expect(page.locator('.app.pt')).toHaveCSS(
    'padding-left',
    isWeb(info) ? '0px' : '21px',
  );
  // The visible label is also the accessible name of the primary button.
  await expect(
    page.getByRole('button', {
      name: isWeb(info) ? 'Câu tiếp' : 'Tiếp tục',
      exact: true,
    }),
  ).toBeVisible();
  const radios = page.getByRole('radio');
  await radios.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeFocused();
  await expect(radios.nth(1)).toHaveCSS('box-shadow', SOLID_JADE_700);
}

function deleteQuestions(): void {
  queryDisposableDb(
    `DELETE FROM "Question" WHERE content LIKE ${sqlLiteral(`${MARK} %`)}`,
  );
}

test.beforeAll(async () => {
  const api = await playwrightRequest.newContext();
  try {
    const admin = await backendLogin(api, ADMIN_EMAIL, ADMIN_PASSWORD);
    const { imageId } = await sharedExamMedia(api, admin);
    deleteQuestions();
    queryDisposableDb(`
      INSERT INTO "Question" (content, type, skill, "levelId", "imageId", answers,
        "correctAnswer", explanation, status, "publishedAt", "updatedAt")
      SELECT ${sqlLiteral(MARK)} || ' ' || l.code || ' 第' || n || '题', 'mcq'::"QuestionType",
        (CASE WHEN n % 2 = 0 THEN 'writing' ELSE 'reading' END)::"Skill", l.id, ${String(imageId)},
        '{"options":[{"id":"o0","text":"他在学校学习。"},{"id":"o1","text":"他去图书馆。"},{"id":"o2","text":"他回家了。"}]}'::jsonb,
        '{"optionId":"o1"}'::jsonb, ${sqlLiteral(HIDDEN_EXPLANATION)}, 'published'::"ContentStatus", now(), now()
      FROM "Level" l CROSS JOIN generate_series(1, 8) AS n
      WHERE l.code IN ('HSK1', 'HSK2', 'HSK3')`);
  } finally {
    await api.dispose();
  }
});

test.afterAll(() => {
  deleteQuestions();
});

/** Sign-up → topic course → goal → plan; ends on the placement step. */
async function signUpToChoice(page: Page): Promise<string> {
  const email = `learner.placement.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.test`;
  await page.goto('/sign-up');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý/ }).check();
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();

  await expect(page).toHaveURL(/\/onboarding\/course$/);
  await page.getByRole('radio', { name: /Chủ đề HSK 3\.0/ }).click();
  await page.getByRole('button', { name: /Tiếp tục/ }).click();
  await expect(page).toHaveURL(/\/onboarding\/goal$/);
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/onboarding\/plan\?/);
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/onboarding\/placement$/);
  return email;
}

function attempts(email: string): string {
  return queryDisposableDb(
    `SELECT coalesce(string_agg(p.status::text, ',' ORDER BY p.id), '')
       FROM "PlacementAttempt" p JOIN "User" u ON u.id = p."userId"
      WHERE u.email = ${sqlLiteral(email)}`,
  );
}

async function openTest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sẵn sàng bắt đầu!' }),
  ).toBeFocused();
  await page.getByRole('link', { name: 'Làm bài ngay' }).click();
  await expect(page).toHaveURL(/\/onboarding\/placement\/test$/);
  await expect(page.getByRole('radio').first()).toBeVisible();
}

/** Picks the first option and sends it; returns the answer response body. */
async function answerFirst(page: Page): Promise<{ data: { status: string } }> {
  const response = page.waitForResponse((r) => r.url().endsWith('/answers'));
  await page.getByRole('radio').first().click();
  await page.locator('.pt-next').click();
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json()) as { data: { status: string } };
}

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

async function expectNoSidewaysScroll(page: Page, state: string) {
  const original = page.viewportSize();
  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, `${state} at ${String(width)}px`).toBeLessThanOrEqual(0);
  }
  if (original) await page.setViewportSize(original);
}

async function expectAxeClean(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  expect(
    violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
    `axe ${state}`,
  ).toEqual([]);
}

test('onboarding → placement → completed → placeholder → /learn, never leaking an answer', async ({
  page,
}, info) => {
  const csp = await watchCsp(page);
  const bodies: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/learner/onboarding/placements')) {
      void response.text().then((text) => bodies.push(text));
    }
  });

  const email = await signUpToChoice(page);
  await expect(
    page.getByRole('radio', { name: /Làm bài xếp trình độ/ }),
  ).toHaveAttribute('aria-checked', 'true');
  await shot(page, info, '1-choice');
  await expectChoiceLayout(page, info);
  await expectAxeClean(page, 'choice');
  await expectNoSidewaysScroll(page, 'choice');
  expect(attempts(email)).toBe('');

  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await shot(page, info, '2-confirm');
  await expectConfirmLayout(page, info);
  await expectAxeClean(page, 'confirm');
  await expectNoSidewaysScroll(page, 'confirm');
  await page.getByRole('button', { name: 'Quay lại' }).first().click();
  await openTest(page);
  const picture = page.getByRole('img', { name: 'Hình minh hoạ câu 1' });
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(await picture.getAttribute('src')).toMatch(
    /^\/api\/learner\/media\/\d+\/content\?/,
  );
  await expect(page.locator('.pt-count')).toHaveText('Câu 1 · tối đa 20 câu');
  await expectTestLayout(page, info);
  await page.getByRole('radio').nth(1).click();
  await shot(page, info, '3-test');
  await expectAxeClean(page, 'test');
  await expectNoSidewaysScroll(page, 'test');

  let status = 'in_progress';
  for (let index = 1; index <= 20 && status === 'in_progress'; index += 1) {
    expect(await page.content()).not.toContain(HIDDEN_EXPLANATION);
    status = (await answerFirst(page)).data.status;
    if (status === 'in_progress') {
      await expect(page.locator('.pt-count')).toHaveText(
        `Câu ${String(index + 1)} · tối đa 20 câu`,
      );
      await expect(
        page.getByRole('heading', { level: 2, name: 'Chọn đáp án đúng' }),
      ).toBeFocused();
    }
  }
  expect(status).toBe('completed');
  await expect(page).toHaveURL(/\/onboarding\/placement\/result$/);
  expect(attempts(email)).toBe('completed');

  expect(bodies.length).toBeGreaterThan(8);
  for (const body of bodies) {
    expect(body).not.toContain(HIDDEN_EXPLANATION);
    const keys = collectKeys(JSON.parse(body));
    expect(
      keys.filter((key) => PLACEMENT_FORBIDDEN_KEYS.includes(key)),
    ).toEqual([]);
  }
  await shot(page, info, '5-result-placeholder');
  await expectAxeClean(page, 'result placeholder');

  await page.getByRole('link', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(await readCspViolations(page)).toEqual([]);
  expect(csp).toEqual([]);
});

test('reload resumes the pending question; quitting abandons and returns to /learn', async ({
  page,
}, info) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  await answerFirst(page);
  await expect(page.locator('.pt-count')).toHaveText('Câu 2 · tối đa 20 câu');
  const pending = await page.locator('#pt-content').innerText();

  await page.reload();
  await expect(page.locator('.pt-count')).toHaveText('Câu 2 · tối đa 20 câu');
  await expect(page.locator('#pt-content')).toHaveText(pending);
  expect(attempts(email)).toBe('in_progress');

  const quit = page.getByRole('button', { name: 'Thoát bài kiểm tra' }).first();
  await quit.click();
  const dialog = page.getByRole('dialog', { name: 'Thoát bài kiểm tra?' });
  await expect(dialog).toContainText(
    'Kết quả các câu đã làm sẽ không được lưu.',
  );
  await shot(page, info, '4-quit-dialog');
  await expectAxeClean(page, 'quit dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(quit).toBeFocused();

  await quit.click();
  await dialog.getByRole('button', { name: 'Thoát', exact: true }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(attempts(email)).toBe('abandoned');
});

test('"Làm sau" goes to /learn without creating an attempt', async ({
  page,
}) => {
  const email = await signUpToChoice(page);
  await page.getByRole('link', { name: 'Làm sau' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(attempts(email)).toBe('');
});

test('an attempt ended elsewhere shows a notice, and Back does not start another', async ({
  page,
}) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  queryDisposableDb(
    `UPDATE "PlacementAttempt" p SET status = 'abandoned'::"PlacementAttemptStatus"
       FROM "User" u WHERE u.id = p."userId" AND u.email = ${sqlLiteral(email)}`,
  );
  await page.getByRole('radio').first().click();
  await page.locator('.pt-next').click();
  await expect(page.getByRole('alert').first()).toContainText(
    'Bài kiểm tra này đã kết thúc.',
  );
  await page.getByRole('link', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/placement\/test$/);
  expect(attempts(email)).toBe('abandoned');
});
