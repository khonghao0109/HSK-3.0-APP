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
  call,
  publishCourseUnitLessons,
  readCspViolations,
  registerReadyLearner,
  sharedExamMedia,
  watchCsp,
} from './support/learner-fixtures';
import { expectProfileInsideGutters } from './support/profile-layout';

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
/** Option order of the seeded questions: `o1`, the second, is correct. */
const WRONG = 0;
const RIGHT = 1;
const TEXTBOOK = {
  code: 'E2E_PLACEMENT_BOOK',
  kind: 'textbook',
  curriculumVersion: 'HSK_2_0',
  title: 'Giáo trình xếp trình độ',
  description: 'Khoá giáo trình của spec placement.',
  orderIndex: 91,
};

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

/** Q548: the focus ring in the accent of the light theme. */
const ACCENT_RING = /rgb\(6, 122, 96\)/;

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
  await expect(radios.nth(1)).toHaveCSS('box-shadow', ACCENT_RING);
}

function deleteQuestions(): void {
  queryDisposableDb(
    `DELETE FROM "Question" WHERE content LIKE ${sqlLiteral(`${MARK} %`)}`,
  );
}

// The exam specs (exam-take, exam-result) leave published HSK1–3 questions
// with other answer keys and types that the picker would draw: drafted for
// this file, published again after it.
let strayIds = '';
function hideStrayQuestions(): void {
  strayIds = queryDisposableDb(`
    UPDATE "Question" SET status = 'draft'::"ContentStatus"
    WHERE status = 'published'::"ContentStatus"
      AND content NOT LIKE ${sqlLiteral(`${MARK} %`)}
      AND "levelId" IN (SELECT id FROM "Level" WHERE code IN ('HSK1', 'HSK2', 'HSK3'))
    RETURNING id`)
    .split('\n')
    .filter((id) => /^\d+$/u.test(id.trim()))
    .join(',');
}
function restoreStrayQuestions(): void {
  if (strayIds === '') return;
  queryDisposableDb(
    `UPDATE "Question" SET status = 'published'::"ContentStatus" WHERE id IN (${strayIds})`,
  );
}

test.beforeAll(async () => {
  const api = await playwrightRequest.newContext();
  try {
    const admin = await backendLogin(api, ADMIN_EMAIL, ADMIN_PASSWORD);
    const { imageId } = await sharedExamMedia(api, admin);
    deleteQuestions();
    hideStrayQuestions();
    queryDisposableDb(`
      INSERT INTO "Question" (content, type, skill, "levelId", "imageId", answers,
        "correctAnswer", explanation, status, "publishedAt", "updatedAt")
      SELECT ${sqlLiteral(MARK)} || ' ' || l.code || ' 第' || n || '题', 'mcq'::"QuestionType",
        (CASE WHEN n % 2 = 0 THEN 'writing' ELSE 'reading' END)::"Skill", l.id, ${String(imageId)},
        '{"options":[{"id":"o0","text":"他在学校学习。"},{"id":"o1","text":"他去图书馆。"},{"id":"o2","text":"他回家了。"}]}'::jsonb,
        '{"optionId":"o1"}'::jsonb, ${sqlLiteral(HIDDEN_EXPLANATION)}, 'published'::"ContentStatus", now(), now()
      FROM "Level" l CROSS JOIN generate_series(1, 8) AS n
      WHERE l.code IN ('HSK1', 'HSK2', 'HSK3')`);
    const books = await call<
      Array<{ id: number; code: string; status: string }>
    >(api, 'GET', '/admin/cms/courses?kind=textbook', admin);
    let book = books.find((item) => item.code === TEXTBOOK.code);
    book ??= await call<{ id: number; code: string; status: string }>(
      api,
      'POST',
      '/admin/cms/courses',
      admin,
      TEXTBOOK,
    );
    if (book.status !== 'published') {
      await call(api, 'POST', `/admin/cms/courses/${book.id}/publish`, admin);
    }
    await publishCourseUnitLessons(book.id, ['Bài 1 giáo trình placement']);
  } finally {
    await api.dispose();
  }
});

test.afterAll(() => {
  deleteQuestions();
  restoreStrayQuestions();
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

/** Switches the current course to the textbook fixture. */
async function followTextbook(page: Page): Promise<void> {
  // In-page fetch: the production session cookie is `Secure`, which the
  // Playwright request context does not send over http.
  const switched = await page.evaluate(async (courseCode: string) => {
    const response = await fetch('/api/learner/current-course', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ courseCode }),
    });
    return response.status;
  }, TEXTBOOK.code);
  expect(switched).toBe(200);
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

/** Picks one option and sends it; returns the answer response body. */
async function answerOption(
  page: Page,
  option: number,
): Promise<{ data: { status: string } }> {
  const response = page.waitForResponse((r) => r.url().endsWith('/answers'));
  await page.getByRole('radio').nth(option).click();
  await page.locator('.pt-next').click();
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json()) as { data: { status: string } };
}

/** Answers the same option until the attempt is completed. */
async function finishTest(page: Page, option: number): Promise<void> {
  for (let index = 1; index <= 20; index += 1) {
    await expect(page.locator('.pt-count')).toHaveText(
      `Câu ${String(index)} · tối đa 20 câu`,
    );
    if ((await answerOption(page, option)).data.status === 'completed') break;
  }
  await expect(page).toHaveURL(/\/onboarding\/placement\/result$/);
}

/** The mockups: a radar below 1024px, one bar per skill from 1024px. */
async function expectResultLayout(page: Page, info: TestInfo) {
  const radar = page.getByRole('img', { name: 'Tỉ lệ đúng theo kỹ năng' });
  const bars = page.locator('.prx-bars');
  await expect(page.locator('.prx-bar__title')).toBeVisible({
    visible: isWeb(info),
  });
  await expect(radar).toBeVisible({ visible: !isWeb(info) });
  await expect(bars).toBeVisible({ visible: isWeb(info) });
  // The badge on the art names the same level as the heading.
  const level = await page.locator('.prx-hsk').innerText();
  await expect(page.locator('.prx-hero__art')).toHaveText(
    level.replace(' ', ''),
  );
  // Mobile mockup: the art bleeds over the page padding.
  if (!isWeb(info)) {
    const art = await page.locator('.prx-hero__art').boundingBox();
    const screen = await page.locator('.app.prx').boundingBox();
    expect(Math.round(art?.width ?? 0)).toBe(Math.round(screen?.width ?? -1));
  }
}

function activeGoalAndPlan(email: string): string {
  return queryDisposableDb(
    `SELECT l.code || '|' || coalesce(p."generatedFromPlacementId"::text, '-')
       FROM "User" u
       JOIN "UserGoal" g ON g."userId" = u.id AND g."isActive"
       JOIN "Level" l ON l.id = g."targetLevelId"
       JOIN "LearningPlan" p ON p."userId" = u.id AND p.status = 'active'
      WHERE u.email = ${sqlLiteral(email)}`,
  );
}

function latestAttemptId(email: string): string {
  return queryDisposableDb(
    `SELECT max(p.id) FROM "PlacementAttempt" p JOIN "User" u ON u.id = p."userId"
      WHERE u.email = ${sqlLiteral(email)}`,
  );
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
  // Q548: the steps fade in; a loop (the cursor) never ends.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (item) =>
          item.playState !== 'running' ||
          item.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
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

test('onboarding → placement → completed → result → "Để sau", never leaking an answer', async ({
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
  // Q382: the other card follows the goal level (the default is HSK 3).
  await expect(
    page.getByRole('radio', { name: /Lộ trình HSK 3/ }),
  ).toBeVisible();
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
    status = (await answerOption(page, WRONG)).data.status;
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
  await expect(
    page.getByRole('heading', { level: 1, name: /Bạn nên bắt đầu từ HSK 1/ }),
  ).toBeVisible();
  expect(await page.content()).not.toContain(HIDDEN_EXPLANATION);

  const before = activeGoalAndPlan(email);
  await page.getByRole('link', { name: 'Để sau' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(activeGoalAndPlan(email)).toBe(before);
  expect(await readCspViolations(page)).toEqual([]);
  expect(csp).toEqual([]);
});

test('reload resumes the pending question; quitting abandons and returns to /learn', async ({
  page,
}, info) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  await answerOption(page, WRONG);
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

test('the choice and the confirmation follow the theme of the home page (Q548)', async ({
  page,
  baseURL,
  context,
}, info) => {
  await signUpToChoice(page);
  await context.addCookies([
    { name: 'hanlo_theme', value: 'dark', url: baseURL! },
  ]);
  const html = await (await page.reload())!.text();
  expect(html).toMatch(/class="lp2 obn" data-theme="dark"/u);
  const root = page.locator('.lp2.obn');
  await expect(root).toHaveCSS('background-color', 'rgb(10, 26, 28)');
  await shot(page, info, '1-choice-dark');
  if (isWeb(info)) {
    // Not the beige of the old light palette.
    await page.locator('.obc-back').hover();
    await expect(page.locator('.obc-back')).toHaveCSS(
      'border-top-color',
      'rgb(107, 144, 138)',
    );
  }
  await expectAxeClean(page, 'dark choice');
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sẵn sàng bắt đầu!' }),
  ).toBeFocused();
  // A clock, not a disc.
  await expect(page.locator('.obw-tip .icon')).toHaveCSS('fill', 'none');
  await shot(page, info, '2-confirm-dark');
  await expectAxeClean(page, 'dark confirm');

  // Chosen here, kept by the test: no second theme button to look for.
  await page.getByRole('button', { name: 'Chế độ tối' }).click();
  await expect(root).toHaveCSS('background-color', 'rgb(247, 252, 250)');
  await page.getByRole('link', { name: 'Làm bài ngay' }).click();
  await expect(page.locator('.lp2.obn-calm')).toHaveAttribute(
    'data-theme',
    'light',
  );
});

test('the result and the review follow the theme, with their effects only when motion is allowed (Q548)', async ({
  page,
  baseURL,
  context,
}, info) => {
  await context.addCookies([
    { name: 'hanlo_theme', value: 'dark', url: baseURL! },
  ]);
  await registerReadyLearner(page, baseURL, 3);
  await page.goto('/onboarding/placement/test');
  await finishTest(page, WRONG);

  const root = page.locator('.lp2.obn');
  const themeButton = page.getByRole('button', { name: 'Chế độ tối' });
  const overlap = async (selector: string) => {
    const [a, b] = await Promise.all([
      themeButton.boundingBox(),
      page.locator(selector).boundingBox(),
    ]);
    return (
      a!.x < b!.x + b!.width &&
      b!.x < a!.x + a!.width &&
      a!.y < b!.y + b!.height &&
      b!.y < a!.y + a!.height
    );
  };
  const expectTargets = async (state: string) => {
    for (const target of await page
      .locator(':is(a, button):visible:not(nextjs-portal *)')
      .all()) {
      const box = (await target.boundingBox())!;
      expect
        .soft(Math.min(box.width, box.height), `${state} 44px`)
        .toBeGreaterThanOrEqual(43.9);
    }
  };

  /** The gold and the mist of the hero art follow the theme; the face does not. */
  const expectArt = async (gold: string, mist: string) => {
    for (const part of await page.locator('.prx-art__gold').all())
      await expect(part).toHaveCSS('fill', gold);
    const stops = page.locator('.prx-art__mist');
    await expect(stops).toHaveCount(2);
    for (const stop of await stops.all())
      await expect(stop).toHaveCSS('stop-color', mist);
  };

  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveCSS('background-color', 'rgb(10, 26, 28)');
  await expect(page.locator('.prx-art__gold').first()).toBeVisible();
  await expectArt('rgb(217, 168, 85)', 'rgb(38, 71, 74)');
  await expectResultLayout(page, info);
  await expect(page.locator('.prx-art__face')).toHaveCSS(
    'fill',
    'rgb(6, 122, 96)',
  );
  if (isWeb(info)) {
    expect(await overlap('.prx-bar__again')).toBe(false);
  } else {
    await expect(page.locator('.prx-radar__area')).toHaveCSS(
      'stroke',
      'rgb(98, 211, 182)',
    );
  }
  await shot(page, info, '6-result-dark');
  await expectAxeClean(page, 'dark result');
  await expectTargets('result');

  await page.route('**/apply', (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: 'PLACEMENT_GOAL_REQUIRED' } },
    }),
  );
  await page.locator('.prx-main').click();
  await expect(page.locator('.prx-alert')).toBeVisible();
  await expectAxeClean(page, 'dark result with an error');

  // The sheet of this page stays loaded: it must not move the next one.
  await page.getByRole('link', { name: 'Đặt mục tiêu' }).click();
  await expect(page).toHaveURL(/\/onboarding\/goal\?/);
  await expect(page.locator('.prx')).toHaveCount(0);
  const kept = await themeButton.boundingBox();
  await page.reload();
  expect((await themeButton.boundingBox())!.x).toBe(kept!.x);
  await page.goto('/onboarding/placement/result');

  await page.getByRole('link', { name: 'Xem lại từng câu' }).click();
  const verdict = page.locator('.prv-verdict').first();
  await expect(verdict).toHaveText('Sai');
  await expect(verdict).toHaveCSS('color', 'rgb(255, 176, 168)');
  expect(await overlap('.prx-bar__title')).toBe(false);
  await shot(page, info, '8-review-dark');
  await expectAxeClean(page, 'dark review');
  await expectTargets('review');
  await expectNoSidewaysScroll(page, 'dark review');

  // Another theme here holds on the result as well.
  await themeButton.click();
  await expect(root).toHaveCSS('background-color', 'rgb(247, 252, 250)');
  await page.getByRole('link', { name: 'Quay lại kết quả' }).first().click();
  await expect(page.locator('.prx-hero')).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expectArt('rgb(238, 191, 114)', 'rgb(213, 232, 224)');

  const part = page.locator(
    isWeb(info) ? '.prx-bars .progress > span' : '.prx-radar__area',
  );
  await page.reload();
  await expect(part.first()).toHaveCSS(
    'animation-name',
    isWeb(info) ? 'prx-fill' : 'prx-grow',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(part.first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.prx-hero')).toHaveCSS('animation-name', 'none');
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

test('sufficient result → review every question → "Làm lại" starts a new attempt', async ({
  page,
}, info) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  await finishTest(page, WRONG);

  await expect(page.getByText('Đủ tin cậy', { exact: true })).toBeVisible();
  await expect(page.getByText('/8 câu đúng')).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Học từ HSK 1 (thấp hơn mục tiêu HSK 3)',
    }),
  ).toBeVisible();
  await expectResultLayout(page, info);
  await shot(page, info, '6-result-sufficient');
  await expectAxeClean(page, 'sufficient result');
  await expectNoSidewaysScroll(page, 'sufficient result');

  await page.getByRole('link', { name: 'Xem lại từng câu' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/onboarding/placement/review/${latestAttemptId(email)}$`),
  );
  const items = page
    .getByRole('list', { name: 'Các câu đã làm' })
    .locator(':scope > li');
  await expect(items).toHaveCount(8);
  const first = items.first();
  await expect(first.locator('.prv-content')).toContainText(`${MARK} HSK`);
  await expect(first.locator('.prv-verdict')).toHaveText('Sai');
  await expect(first).toContainText('Bạn chọn');
  await expect(first).toContainText('Đáp án đúng');
  await expect(first).toContainText(HIDDEN_EXPLANATION);
  const picture = first.getByRole('img', { name: 'Hình minh hoạ câu 1' });
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await shot(page, info, '8-review');
  await expectAxeClean(page, 'review');
  await expectNoSidewaysScroll(page, 'review');
  // The long list scrolls down to the last question and the link under it.
  const bottomBack = page
    .getByRole('link', { name: 'Quay lại kết quả' })
    .last();
  await bottomBack.scrollIntoViewIfNeeded();
  await expect(bottomBack).toBeInViewport();
  await expect(items.last()).toBeInViewport();
  await bottomBack.click();
  await expect(page).toHaveURL(/\/onboarding\/placement\/result$/);

  await page.getByRole('link', { name: 'Làm lại' }).first().click();
  await expect(page).toHaveURL(/\/onboarding\/placement\/test$/);
  await expect(page.locator('.pt-count')).toHaveText('Câu 1 · tối đa 20 câu');
  expect(attempts(email)).toBe('completed,in_progress');
});

test('provisional result at the ceiling → apply → /learn with the new plan', async ({
  page,
}, info) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  await finishTest(page, RIGHT);

  await expect(
    page.getByRole('heading', { level: 1, name: /Bạn đạt ít nhất HSK 3/ }),
  ).toBeVisible();
  await expect(page.getByText('Kết quả tạm', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Vì sao đây là kết quả tạm' }),
  ).toContainText('cấp cao nhất hiện có câu hỏi');
  await shot(page, info, '7-result-provisional');
  await expectAxeClean(page, 'provisional result');
  await expectNoSidewaysScroll(page, 'provisional result');

  const apply = page.getByRole('button', { name: 'Bắt đầu học HSK 3' });
  // At 390 the last "Tiếp tục" tap leaves the pointer here: read the resting colour, not :hover.
  await page.mouse.move(0, 0);
  await expect(apply).toHaveCSS('background-color', 'rgb(6, 122, 96)');
  await apply.click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(activeGoalAndPlan(email)).toBe(`HSK3|${latestAttemptId(email)}`);
});

test('moving to a textbook course on the result screen: apply is refused and nothing changes (Q384)', async ({
  page,
}, info) => {
  const email = await signUpToChoice(page);
  await openTest(page);
  await finishTest(page, RIGHT);
  const apply = page.getByRole('button', { name: 'Bắt đầu học HSK 3' });
  await expect(apply).toBeVisible();
  const before = activeGoalAndPlan(email);

  // The screen still believes the learner is on a topic course.
  await followTextbook(page);
  await apply.click();

  await expect(page.locator('.prx-alert')).toContainText(
    'Bạn vừa chuyển sang khoá giáo trình nên chưa áp dụng được.',
  );
  await expect(apply).toHaveCount(0);
  await expect(page.getByText(/chỉ để tham khảo/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toBeFocused();
  await shot(page, info, '11-result-switched');
  await expectAxeClean(page, 'switched to textbook');
  await expectNoSidewaysScroll(page, 'switched to textbook');
  expect(activeGoalAndPlan(email)).toBe(before);
});

test('profile entry: a topic learner takes the test and reads the summary', async ({
  page,
  baseURL,
}, info) => {
  await registerReadyLearner(page, baseURL, 3);
  await page.goto('/learn/profile');
  const section = page.getByRole('region', { name: 'Xếp trình độ' });
  await expect(section.getByRole('link', { name: /Xem kết quả/ })).toHaveCount(
    0,
  );
  await section.getByRole('link', { name: /Làm bài xếp trình độ/ }).click();
  await expect(page).toHaveURL(/\/onboarding\/placement\/test$/);
  await finishTest(page, RIGHT);

  await page.goto('/learn/profile');
  const summary = section.getByRole('link', { name: /Xem kết quả/ });
  await expect(summary).toContainText(
    /Ít nhất HSK 3 · Kết quả tạm · \d{2}\/\d{2}\/\d{4}/,
  );
  await expectProfileInsideGutters(page);
  await shot(page, info, '9-profile');
  await expectAxeClean(page, 'profile');
  await expectNoSidewaysScroll(page, 'profile');
  await summary.click();
  await expect(
    page.getByRole('button', { name: 'Bắt đầu học HSK 3' }),
  ).toBeVisible();
});

test('profile entry: a textbook learner gets a result for reference only (Q374)', async ({
  page,
  baseURL,
}, info) => {
  const email = await registerReadyLearner(page, baseURL, 3);
  await followTextbook(page);

  // Never offered in onboarding.
  await page.goto('/onboarding/placement');
  await expect(page).toHaveURL(/\/learn$/);

  await page.goto('/learn/profile');
  await page.getByRole('link', { name: /Làm bài xếp trình độ/ }).click();
  await finishTest(page, WRONG);
  const before = activeGoalAndPlan(email);
  await expect(page.getByText(/chỉ để tham khảo/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Bắt đầu học|Học từ/ }),
  ).toHaveCount(0);
  await shot(page, info, '10-result-textbook');
  await expectAxeClean(page, 'textbook result');
  await expectNoSidewaysScroll(page, 'textbook result');
  await page.getByRole('link', { name: 'Về trang chủ' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect(activeGoalAndPlan(email)).toBe(before);
});
