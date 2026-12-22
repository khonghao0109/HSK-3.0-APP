import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { expect, type Page, test, type TestInfo } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  call,
  readCspViolations,
  readyLessonId,
  registerReadyLearner,
  seedExamReviewFixtures,
  watchCsp,
} from './support/learner-fixtures';
import { settled } from './support/settled';

/**
 * M5.6, M5.7 (Q519) on the real backend: a learner reports a word, an admin
 * rejects it, the learner reads the answer and appeals, the admin reviews the
 * appeal. Then the other three places of the button.
 */
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123',
};
const SHOT_DIR = process.env.HSK_SHOTS_DIR;
const WIDTHS = [320, 375, 390, 768, 1024, 1440];

async function shot(page: Page, testInfo: TestInfo, name: string) {
  if (!SHOT_DIR) return;
  await mkdir(SHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SHOT_DIR, `${testInfo.project.name}-${name}.png`),
    animations: 'disabled',
    caret: 'hide',
    fullPage: true,
  });
}

async function audit(page: Page, scope: string) {
  // A dialog fades in (L-F2b1): axe reads a colour mid fade as low contrast.
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .include(scope)
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
}

/** No sideways scroll at any width, and every control of `scope` tall enough. */
async function fits(page: Page, scope: string, minHeight = 44) {
  const size = page.viewportSize();
  // The dialog enters at scale(0.98): a 44px button measures 43 mid entrance.
  await settled(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    const { overflow, small } = await page.evaluate(
      ([selector, least]) => {
        const controls = document
          .querySelector(selector)
          ?.querySelectorAll('button, select, textarea, a.btn, a.adm-btn');
        return {
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          small: [...(controls ?? [])]
            .map((node) => [
              node.textContent?.slice(0, 30) ?? '',
              Math.round(node.getBoundingClientRect().height),
            ])
            .filter(
              ([, height]) => Number(height) > 0 && Number(height) < least,
            ),
        };
      },
      [scope, minHeight] as const,
    );
    expect([width, overflow, small]).toEqual([width, 0, []]);
  }
  if (size) await page.setViewportSize(size);
}

/** A public word of its own, so the queue row holds this run's report only. */
function seedWord(): { id: number; hanzi: string } {
  const hanzi = String.fromCodePoint(
    ...Array.from(
      { length: 2 },
      () => 0x3400 + Math.floor(Math.random() * 0x19c0),
    ),
  );
  const id = queryDisposableDb(`
    WITH w AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(hanzi)}, 'jiè', 'jie', 'published', true, now(), now()) RETURNING id
    ), m AS (
      INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "updatedAt")
      SELECT id, 1, 'cho mượn', now() FROM w
    )
    SELECT id FROM w;`);
  return { id: Number(id.trim()), hanzi };
}

async function adminLogin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/admin/u);
}

test('báo lỗi từ → admin từ chối → người học khiếu nại → admin xem lại', async ({
  page,
  baseURL,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  await watchCsp(page);
  const word = seedWord();
  await registerReadyLearner(page, baseURL);

  // ---- The learner reports ----
  await page.goto(`/learn/dictionary/${word.id}`);
  const more = page
    .getByRole('button', { name: 'Tuỳ chọn khác' })
    .filter({ visible: true });
  await more.click();
  await page
    .getByRole('button', { name: 'Báo lỗi nội dung' })
    .filter({ visible: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Báo lỗi nội dung' });
  await expect(dialog).toContainText(word.hanzi);
  await expect(dialog.getByRole('option')).toHaveCount(6);
  await fits(page, '.privacy-dialog[open]');
  await audit(page, '.privacy-dialog[open]');
  // Focus stays in the dialog.
  for (let press = 0; press < 8; press += 1) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(
        () =>
          document.activeElement === document.body ||
          document.activeElement?.closest('dialog') !== null,
      ),
    ).toBe(true);
  }
  const text = dialog.getByLabel('Mô tả (không bắt buộc)');
  await text.fill('nghĩa đúng phải là "mượn"');
  await shot(page, testInfo, 'bao-loi');

  // A failed send keeps the text.
  await page.route('**/api/learner/content-reports', (route) => route.abort());
  await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Chưa gửi được. Nội dung bạn viết vẫn còn, hãy thử lại.',
  );
  await expect(text).toHaveValue('nghĩa đúng phải là "mượn"');
  await page.unroute('**/api/learner/content-reports');
  await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).click();
  await expect(
    page.getByText(
      'Đã gửi báo lỗi. Chúng tôi sẽ phản hồi trong 2 ngày làm việc.',
    ),
  ).toBeVisible();
  await expect(more).toBeFocused();

  // ---- The admin finds it late, from the dashboard ----
  queryDisposableDb(
    `UPDATE "ContentReport" SET "firstResponseDueAt" = now() - interval '2 days' WHERE "targetType" = 'word' AND "targetId" = ${word.id};`,
  );
  const adminContext = await browser.newContext({
    baseURL,
    viewport: page.viewportSize(),
  });
  const admin = await adminContext.newPage();
  await watchCsp(admin);
  await adminLogin(admin);
  await admin.goto('/admin');
  const link = admin.getByRole('link', { name: 'Báo lỗi nội dung quá hạn' });
  const counted = await link.locator('xpath=ancestor::div[1]/dd').innerText();
  expect(Number(counted)).toBeGreaterThan(0);
  await link.click();
  await expect(admin).toHaveURL(/\/admin\/content-reports\?overdue=true$/u);
  await expect(
    admin.getByRole('heading', {
      level: 1,
      name: 'Báo lỗi nội dung từ người học',
    }),
  ).toBeVisible();
  // The dashboard number is the number of rows here.
  await expect(admin.locator('.adm-pagination__info')).toContainText(
    `của ${counted} kết quả`,
  );
  await expect(admin.getByLabel('Quá hạn')).toBeChecked();
  await audit(admin, 'main');
  // 40px is the control height of the whole admin (admin.css .adm-btn).
  await fits(admin, 'main form', 40);
  await shot(admin, testInfo, 'admin-hang-doi');

  const row = admin
    .getByRole('link', { name: word.hanzi })
    .filter({ visible: true });
  await row.click();
  await expect(admin.getByText('nghĩa đúng phải là "mượn"')).toBeVisible();
  await expect(
    admin.getByRole('link', { name: 'Mở nội dung' }),
  ).toHaveAttribute('href', `/admin/words/${word.id}`);
  await admin.getByRole('button', { name: 'Nhận xử lý' }).click();
  await expect(admin.getByRole('button', { name: 'Nhận xử lý' })).toHaveCount(
    0,
  );
  await audit(admin, 'main');
  await fits(admin, 'main', 40);
  await shot(admin, testInfo, 'admin-chi-tiet');
  await admin.getByRole('button', { name: 'Từ chối' }).click();
  const rejection = admin.getByRole('dialog', { name: 'Từ chối báo lỗi' });
  await rejection
    .getByLabel('Trả lời người học')
    .fill('Từ này nghĩa là "cho mượn".');
  await audit(admin, 'dialog[open]');
  await shot(admin, testInfo, 'admin-tu-choi');
  await rejection.getByRole('button', { name: 'Từ chối' }).click();
  await expect(admin.getByRole('button', { name: 'Từ chối' })).toHaveCount(0);

  // ---- The learner reads the answer and appeals ----
  await page.goto('/learn/profile');
  const mine = page.getByRole('region', { name: 'Yêu cầu hỗ trợ của bạn' });
  await expect(mine).toContainText(`Báo lỗi nội dung - ${word.hanzi}`);
  await expect(mine).toContainText('Không phải lỗi');
  await expect(mine).toContainText('Trả lời: Từ này nghĩa là "cho mượn".');
  await audit(page, 'main');
  await fits(page, '.my-reports');
  // The cards of the profile never cover each other (grid rows on desktop).
  const boxes = await page
    .locator('main.profile > section')
    .evaluateAll((cards) =>
      cards
        .map((card) => card.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
        .map(({ top, bottom }) => [top, bottom] as const),
    );
  expect(boxes.length).toBeGreaterThanOrEqual(3);
  for (const [index, [, bottom]] of boxes.slice(0, -1).entries()) {
    expect(boxes[index + 1]?.[0]).toBeGreaterThanOrEqual(bottom);
  }
  await shot(page, testInfo, 'ho-so');
  await mine.getByRole('button', { name: /^Gửi khiếu nại/u }).click();
  const appeal = page.getByRole('dialog', { name: 'Gửi khiếu nại' });
  await appeal.getByLabel('Lý do khiếu nại').fill('Từ điển khác ghi "mượn".');
  await audit(page, '.privacy-dialog[open]');
  await shot(page, testInfo, 'khieu-nai');
  await appeal.getByRole('button', { name: 'Gửi khiếu nại' }).click();
  await expect(
    page.getByText(
      'Đã gửi khiếu nại. Chúng tôi sẽ xem lại trong 5 ngày làm việc.',
    ),
  ).toBeVisible();
  await expect(mine).toContainText('Đã nhận');
  await expect(mine.getByRole('button')).toHaveCount(0);
  // The opener is gone: the focus goes to the list, not to the page's top.
  await expect(mine.getByRole('list')).toBeFocused();

  // ---- The same admin reviews the appeal, and the page says so ----
  await admin.reload();
  const section = admin.getByRole('region', { name: /^Khiếu nại #/u });
  await expect(section).toContainText('Từ điển khác ghi "mượn".');
  await expect(section).toContainText(
    'Bạn là người đã xử lý báo lỗi này lần đầu.',
  );
  await section.getByRole('button', { name: 'Giải quyết' }).click();
  const resolution = admin.getByRole('dialog', {
    name: 'Giải quyết khiếu nại',
  });
  await resolution.getByLabel(/^Trả lời người học/u).fill('Bạn đúng, đã sửa.');
  await resolution.getByRole('button', { name: 'Giải quyết' }).click();
  await expect(section).toContainText(
    'Người xem lại cũng là người đã xử lý lần đầu.',
  );
  await audit(admin, 'main');
  await shot(admin, testInfo, 'admin-khieu-nai');

  await page.reload();
  await expect(mine).toContainText('Đã giải quyết');
  await expect(mine).toContainText('Trả lời khiếu nại: Bạn đúng, đã sửa.');
  await shot(page, testInfo, 'ho-so-khieu-nai-xong');
  expect(await readCspViolations(page)).toEqual([]);
  expect(await readCspViolations(admin)).toEqual([]);
  await adminContext.close();
});

test('bài học, video, câu hỏi đã nộp có nút; đang làm đề thì không', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  const fixture = await seedExamReviewFixtures(`report-${Date.now()}`);
  await registerReadyLearner(page, baseURL, 1);
  const token = (await page.context().cookies()).find(
    (cookie) => cookie.name === 'hsk_learner_session',
  )?.value;
  const report = async (button: string, category: string) => {
    await page
      .getByRole('button', { name: button, exact: true })
      .filter({ visible: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Báo lỗi nội dung' });
    await dialog.getByLabel('Loại lỗi').selectOption({ label: category });
    await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).click();
    await expect(page.getByText(/^Đã gửi báo lỗi\./u)).toBeVisible();
  };

  await page.goto(`/learn/lessons/${await readyLessonId('HSK1')}`);
  await fits(page, '.report-btn');
  await shot(page, testInfo, 'bai-hoc');
  await report('Báo lỗi nội dung', 'Đáp án sai');

  const videoId = queryDisposableDb(`
    INSERT INTO "Video" ("levelId", "youtubeVideoId", title, "orderIndex", status, "publishedAt", "updatedAt")
    SELECT id, 'dQw4w9WgXcQ', 'Video báo lỗi', 900, 'published', now(), now() FROM "Level" WHERE code = 'HSK1'
    RETURNING id;`)
    .trim()
    .split('\n')[0];
  await page.goto(`/learn/videos/${videoId}`);
  await shot(page, testInfo, 'video');
  await report('Báo lỗi nội dung', 'Âm thanh lỗi');

  const attempt = await call<{ id: number }>(
    request,
    'POST',
    `/exam/tests/${fixture.publishedTestId}/attempts`,
    token,
    { idempotencyKey: randomUUID() },
  );
  await page.goto(`/learn/exam/attempts/${attempt.id}`);
  await expect(page.getByText(fixture.mcqPrompt).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Báo lỗi nội dung/u }),
  ).toHaveCount(0);
  await call(request, 'POST', `/exam/attempts/${attempt.id}/submit`, token, {
    idempotencyKey: randomUUID(),
  });
  await page.goto(`/learn/exam/attempts/${attempt.id}/review`);
  await fits(page, '.exv-main');
  await audit(page, '.exv-main');
  await shot(page, testInfo, 'xem-lai-de');
  await report('Báo lỗi nội dung câu 1', 'Đáp án sai');

  await page.goto('/learn/profile');
  await expect(
    page
      .getByRole('region', { name: 'Yêu cầu hỗ trợ của bạn' })
      .getByRole('listitem'),
  ).toHaveCount(3);
  queryDisposableDb(
    `UPDATE "Video" SET status = 'archived', "deletedAt" = now() WHERE id = ${videoId};`,
  );
});
