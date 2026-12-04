import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import {
  readCspViolations,
  registerReadyLearner,
  seedExamListeningFixture,
  watchCsp,
} from './support/learner-fixtures';

const SHOTS_DIR = process.env.HSK_SHOTS_DIR;
const GRANTED =
  /\/api\/learner\/media\/\d+\/content\?expires=\d+&signature=[a-f0-9]{64}$/u;

/** Phát được ngay (autoplay) hoặc sau một lần bấm "Bắt đầu nghe". */
async function ensurePlaying(page: Page): Promise<void> {
  const start = page.getByRole('button', { name: 'Bắt đầu nghe' });
  await expect
    .poll(
      async () => {
        if (await start.isVisible()) await start.click();
        return page.getByTestId('listening-status').textContent();
      },
      { timeout: 30_000 },
    )
    .toBe('Đang phát phần nghe');
}

const position = (page: Page) =>
  page
    .locator('.ext-listen audio')
    .evaluate((element) => (element as HTMLAudioElement).currentTime);

test('M4.6c: the listening section plays once from the server clock, also after a reload', async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(240_000);
  const fixture = await seedExamListeningFixture(
    `${testInfo.project.name}-${String(Date.now())}`,
  );
  const csp = await watchCsp(page);
  const media: Array<{ url: string; status: number }> = [];
  page.on('response', (response) => {
    if (/\/media\/\d+\/content/u.test(response.url())) {
      media.push({ url: response.url(), status: response.status() });
    }
  });

  await registerReadyLearner(page, baseURL, 3);
  await page.goto(`/learn/exam/${String(fixture.testId)}`);
  await page.getByRole('button', { name: 'Bắt đầu thi' }).click();
  await page.waitForURL(/\/learn\/exam\/attempts\/\d+/u);
  await ensurePlaying(page);
  await expect.poll(() => position(page)).toBeGreaterThan(1);

  // Thời gian trôi rồi tải lại: phát tiếp, không về đầu.
  await page.waitForTimeout(12_000);
  await page.reload();
  await ensurePlaying(page);
  const resumed = await position(page);
  expect(resumed).toBeGreaterThan(12);
  expect(resumed).toBeLessThan(fixture.seconds);

  // Tua bằng mã (như phím media của hệ điều hành) bị kéo về đúng vị trí.
  await page.locator('.ext-listen audio').evaluate((element) => {
    (element as HTMLAudioElement).currentTime = 0;
  });
  await expect.poll(() => position(page)).toBeGreaterThan(12);

  // Không có điều khiển nào của phần nghe; chuyển sang phần Đọc không ngắt.
  const bar = page.getByRole('region', { name: 'Âm thanh Nghe hiểu' });
  await expect(bar.getByRole('button')).toHaveCount(0);
  await expect(page.locator('.ext-listen audio[controls]')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /nghe lại|tạm dừng|tốc độ/iu }),
  ).toHaveCount(0);
  const before = await position(page);
  await page.getByRole('button', { name: 'Câu sau' }).click();
  await page.getByRole('button', { name: 'Câu sau' }).click();
  await expect(bar).toBeVisible();
  await expect.poll(() => position(page)).toBeGreaterThan(before);
  await expect(bar.getByText(/^Còn lại \d{2}:\d{2}$/u)).toBeVisible();

  // Byte audio chỉ đến từ URL do media-grants cấp, và nhảy giữa file dùng Range.
  expect(media.length).toBeGreaterThan(0);
  for (const entry of media) expect(entry.url).toMatch(GRANTED);
  expect(media.map((entry) => entry.status)).toContain(206);

  // Thanh audio luôn trong khung nhìn, không đè hàng đồng hồ/số câu, không đẩy
  // trang cuộn ngang; cả ở màn xem lại trước khi nộp.
  const original = page.viewportSize();
  const barIsClear = async (label: string): Promise<void> => {
    await expect(bar, label).toBeInViewport({ ratio: 1 });
    const audioBar = await bar.boundingBox();
    const status = await page.locator('.ext-status').boundingBox();
    const count = page.locator('.ext-count-btn');
    const lowest = (await count.isVisible())
      ? await count.boundingBox()
      : status;
    if (!audioBar || !status || !lowest) throw new Error(`${label}: no box`);
    const statusBottom = Math.max(
      status.y + status.height,
      lowest.y + lowest.height,
    );
    expect(
      audioBar.y >= statusBottom || audioBar.y + audioBar.height <= status.y,
      `${label}: bar ${String(audioBar.y)} vs status ${String(status.y)}-${String(statusBottom)}`,
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
      label,
    ).toBeLessThanOrEqual(0);
    if (SHOTS_DIR) {
      await page.screenshot({
        path: path.join(
          SHOTS_DIR,
          `listening-${testInfo.project.name}-${label}.png`,
        ),
      });
    }
  };
  for (const [width, height] of [
    [320, 640],
    [768, 900],
    [1024, 768],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await barIsClear(`w${String(width)}`);
  }
  await page.getByRole('button', { name: 'Xem lại', exact: true }).click();
  for (const [width, height] of [
    [390, 844],
    [768, 900],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(bar, `review w${String(width)}`).toBeInViewport({ ratio: 1 });
    if (SHOTS_DIR) {
      await page.screenshot({
        path: path.join(
          SHOTS_DIR,
          `listening-${testInfo.project.name}-review-${String(width)}.png`,
        ),
      });
    }
  }
  if (original) await page.setViewportSize(original);
  expect(await readCspViolations(page)).toEqual([]);
  expect(csp).toEqual([]);
});
