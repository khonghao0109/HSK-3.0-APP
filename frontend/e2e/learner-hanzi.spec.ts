import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  readCspViolations,
  registerReadyLearner,
  watchCsp,
} from './support/learner-fixtures';

// M3.4d: Chi tiết Hán tự against the disposable e2e DB. One character nobody
// else uses, with its radical, Hán Việt and three strokes, and two words.
const CHAR = '淼';
const WORD = { hanzi: '淼茫', vi: 'mênh mông (kiểm thử)' };
const NO_DATA = '茫';
const stroke = (y: number) => `M 200 ${y} L 800 ${y} L 800 ${y + 60} Z`;
const STROKES = {
  strokes: [stroke(700), stroke(450), stroke(200)],
  medians: [700, 450, 200].map((y) => [
    [200, y + 30],
    [800, y + 30],
  ]),
};

function insertWord(hanzi: string, pinyin: string, tone: string, vi: string) {
  return `WITH w AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(hanzi)}, ${sqlLiteral(pinyin)}, ${sqlLiteral(pinyin.replace(/\d/g, ''))}, ${sqlLiteral(tone)}, 'published'::"ContentStatus", true, now(), now())
      RETURNING id),
    m AS (INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "meaningEn", "meaningViNormalized", "meaningEnNormalized", "updatedAt")
      SELECT id, 1, ${sqlLiteral(vi)}, 'e2e', 'e2e', 'e2e', now() FROM w)
    INSERT INTO "WordLevel" ("wordId", "levelId") SELECT w.id, lv.id FROM w, "Level" lv WHERE lv.code = 'HSK1';`;
}

function seed(): number {
  const read = () =>
    queryDisposableDb(
      `SELECT id FROM "Word" WHERE hanzi = ${sqlLiteral(WORD.hanzi)}`,
    );
  if (!read()) {
    queryDisposableDb(
      [
        `INSERT INTO "Radical" (code, hanzi, "hanViet", "strokeCount", "dataSourceId")
          SELECT '85', '水', 'thủy', 4, id FROM "DataSource" WHERE code = 'UNIHAN'
          ON CONFLICT (code) DO NOTHING;`,
        `INSERT INTO "Character" (hanzi, "hanViet", "strokeCount", "strokeData", "radicalId", "dataSourceId", "updatedAt")
          SELECT ${sqlLiteral(CHAR)}, 'diểu', 3, ${sqlLiteral(JSON.stringify(STROKES))}::jsonb, r.id, s.id, now()
          FROM "Radical" r, "DataSource" s WHERE r.code = '85' AND s.code = 'MAKEMEAHANZI_GRAPHICS';`,
        insertWord(CHAR, 'miao3', 'miǎo', 'mênh mang nước'),
        insertWord(WORD.hanzi, 'miao3 mang2', 'miǎománg', WORD.vi),
      ].join('\n'),
    );
  }
  const id = Number(read());
  if (!id) throw new Error('hanzi fixture word missing');
  return id;
}

const hanziUrl = (hanzi: string) =>
  `/learn/dictionary/hanzi/${encodeURIComponent(hanzi)}`;
const board = (page: Page) => page.locator('.hz-board');

test.describe('Chi tiết Hán tự (M3.4d)', () => {
  let wordId: number;
  test.beforeAll(() => {
    wordId = seed();
  });

  test('opens from the word, shows the facts, and lists the word', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto(`/learn/dictionary/${wordId}`);
    // 茫 has no data: one link only, and no Hán Việt of the whole word.
    const link = page
      .getByRole('link', { name: /Xem chi tiết Hán tự/ })
      .filter({ visible: true });
    await expect(link).toHaveCount(1);
    const box = await link.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${hanziUrl(CHAR)}$`));
    await expect(page).toHaveTitle(new RegExp(`^${CHAR} · Chi tiết Hán tự`));
    await expect(
      page.getByRole('heading', { level: 1, name: `Chi tiết Hán tự ${CHAR}` }),
    ).toBeVisible();
    const web = (page.viewportSize()?.width ?? 0) >= 1024;
    // Exactly one copy of the facts shows: the card on web, the header below.
    const facts = page.locator(web ? '.hz-info' : '.hz-head__info');
    await expect(
      page.locator(web ? '.hz-head__info' : '.hz-info'),
    ).toBeHidden();
    for (const text of ['miǎo', 'diểu', '3 nét', 'HSK 1', 'mênh mang nước'])
      await expect(facts.getByText(text, { exact: true })).toBeVisible();
    await expect(
      facts.locator('dd', { hasText: '(thủy) · 4 nét' }),
    ).toBeVisible();
    for (const [text, on] of [
      ['Nét tiếp', web],
      ['Viết lại', web],
      ['Phát hoạt hình', !web],
    ] as const)
      await expect(page.getByRole('button', { name: text })).toBeVisible({
        visible: on,
      });
    for (const part of ['.hz-count', '.hz-hint', '.w-lead', '.hz-side__py'])
      await expect(page.locator(part)).toBeVisible({ visible: web });
    await expect(
      page
        .getByRole('button', { name: /^Luyện tập viết/ })
        .filter({ visible: true }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('button', { name: `Lưu chữ ${CHAR} vào yêu thích` })
        .filter({ visible: true }),
    ).toHaveCount(1);
    if (web)
      expect(
        await page
          .locator('main')
          .evaluate((main) => parseFloat(getComputedStyle(main).paddingLeft)),
      ).toBeGreaterThan(0);
    await expect(page.locator('.src-credit')).toContainText('Make Me a Hanzi');
    await page.locator('.hz-words a', { hasText: WORD.hanzi }).click();
    await expect(page).toHaveURL(new RegExp(`/learn/dictionary/${wordId}$`));
  });

  test('a tap on a stroke moves the board; nothing overflows', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await watchCsp(page);
    await page.goto(hanziUrl(CHAR));
    await expect(board(page)).toHaveAccessibleName(/nét 1 trên 3/);
    await page.getByRole('button', { name: 'Nét 3', exact: true }).click();
    await expect(board(page)).toHaveAccessibleName(/nét 3 trên 3/);
    await expect(board(page).locator('path.is-done')).toHaveCount(2);
    for (const button of await page.locator('.hz-thumb').all()) {
      const box = await button.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const size = page.viewportSize();
    for (const width of [320, size?.width ?? 390]) {
      await page.setViewportSize({ width, height: size?.height ?? 900 });
      const extra = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(extra, `${width}px`).toBeLessThanOrEqual(0);
    }
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('steps through the strokes on web @web', async ({ page, baseURL }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto(hanziUrl(CHAR));
    const next = page.getByRole('button', { name: 'Nét tiếp' });
    await next.click();
    await next.click();
    await expect(board(page)).toHaveAccessibleName(/nét 3 trên 3/);
    await next.click();
    await expect(page.locator('.toast-region[role="status"]')).toHaveText(
      'Đã hết 3 nét của chữ này.',
    );
    await page.getByRole('button', { name: 'Viết lại' }).click();
    await expect(board(page)).toHaveAccessibleName(/nét 1 trên 3/);
    // The previous toast may still be up.
    await expect(page.locator('.toast-region[role="status"]')).toContainText(
      'Đã xoá nét, viết lại từ đầu.',
    );
  });

  test('plays the strokes below 1024px', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await registerReadyLearner(page, baseURL);
    await page.goto(hanziUrl(CHAR));
    await page.getByRole('button', { name: 'Phát hoạt hình' }).click();
    // Q570: the first stroke is drawn along its median, inside the stroke.
    await expect(board(page).locator('clipPath path')).toHaveAttribute(
      'd',
      STROKES.strokes[0] ?? '',
    );
    await expect(board(page).locator('g[clip-path] .hz-anim')).toHaveAttribute(
      'd',
      'M 200 730 L 800 730',
    );
    await expect(page.locator('.toast-region[role="status"]')).toHaveText(
      `Đã phát xong 3 nét của chữ ${CHAR}`,
    );
    await expect(board(page)).toHaveAccessibleName(/nét 3 trên 3/);
    await expect(board(page).locator('.hz-anim')).toHaveCount(0);
  });

  test('an unknown character and a malformed address are 404 pages', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    for (const path of [hanziUrl(NO_DATA), hanziUrl('你好'), hanziUrl('a')]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(
        page.getByRole('heading', { name: 'Không tìm thấy Hán tự' }),
      ).toBeVisible();
    }
  });

  test('a visitor without a session goes to sign-in', async ({ page }) => {
    await page.goto(hanziUrl(CHAR));
    await expect(page).toHaveURL(/\/sign-in/);
  });
});
