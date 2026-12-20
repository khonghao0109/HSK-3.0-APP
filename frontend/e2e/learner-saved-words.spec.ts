import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as playwrightRequest,
  test,
  type Page,
} from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  BACKEND,
  backendLogin,
  PASSWORD,
  readCspViolations,
  registerReadyLearner,
  watchCsp,
} from './support/learner-fixtures';
import { settled } from './support/settled';

// Q481: Sổ từ against the disposable e2e DB. Two published words (HSK 1 and
// HSK 2) are inserted with psql (the Admin CMS has no word API); each test
// saves both for a fresh learner through the backend API. They are made-up
// words (no clash with imported vocabulary on the unique word key) whose
// characters and meanings appear in no other fixture, so they never show up
// as related words or search hits in another learner spec sharing the DB.
const WORDS = [
  {
    hanzi: '鹌鸯',
    level: 'HSK1',
    pinyin: 'an1 yang1',
    normalized: 'an yang',
    tone: 'ānyāng',
    vi: 'chim cút',
    viNormalized: 'chim cut',
  },
  {
    hanzi: '鸳鹑',
    level: 'HSK2',
    pinyin: 'yuan1 chun2',
    normalized: 'yuan chun',
    tone: 'yuānchún',
    vi: 'uyên ương',
    viNormalized: 'uyen uong',
  },
] as const;

const IN_WORDS = WORDS.map((word) => sqlLiteral(word.hanzi)).join(', ');

function fixtureIds(): Record<string, number> {
  // One statement per word, no check-then-insert: parallel workers race on
  // the Word_hanzi_pinyin_pinyinTone_key unique index and the loser inserts
  // nothing, so the word, its meaning and its level are written once and
  // together.
  for (const word of WORDS) {
    queryDisposableDb(`WITH w AS (
        INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", status, "isPure", "publishedAt", "updatedAt")
        VALUES (${sqlLiteral(word.hanzi)}, ${sqlLiteral(word.pinyin)}, ${sqlLiteral(word.normalized)}, ${sqlLiteral(word.tone)},
          'published'::"ContentStatus", true, now(), now())
        ON CONFLICT (hanzi, pinyin, "pinyinTone") DO NOTHING
        RETURNING id),
      m AS (INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "meaningEn", "meaningViNormalized", "meaningEnNormalized", "updatedAt")
        SELECT id, 1, ${sqlLiteral(word.vi)}, 'saved words probe', ${sqlLiteral(word.viNormalized)}, 'saved words probe', now() FROM w)
      INSERT INTO "WordLevel" ("wordId", "levelId")
        SELECT w.id, lv.id FROM w, "Level" lv WHERE lv.code = ${sqlLiteral(word.level)};`);
  }
  const read = queryDisposableDb(
    `SELECT hanzi || '|' || id FROM "Word" WHERE hanzi IN (${IN_WORDS})`,
  );
  const ids: Record<string, number> = Object.fromEntries(
    read
      .split('\n')
      .map((row) => row.split('|'))
      .map(([hanzi, id]) => [hanzi, Number(id)]),
  );
  if (WORDS.some((word) => !ids[word.hanzi])) {
    throw new Error(`saved-words fixture words missing: ${read}`);
  }
  return ids;
}

/** Saves WORDS[0] then WORDS[1], so WORDS[1] is the newest saved word. */
async function saveBoth(email: string, ids: Record<string, number>) {
  const api = await playwrightRequest.newContext();
  const token = await backendLogin(api, email, PASSWORD);
  for (const word of WORDS) {
    const response = await api.post(
      `${BACKEND}/dictionary/words/${ids[word.hanzi]}/save`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          'idempotency-key': `q481-e2e-${crypto.randomUUID()}`,
        },
      },
    );
    expect(response.status(), `save ${word.hanzi}`).toBe(201);
  }
  await api.dispose();
}

function isWeb(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

function rows(page: Page) {
  return page
    .getByRole('list', { name: 'Danh sách từ đã lưu' })
    .getByRole('listitem');
}

async function expectCount(page: Page, total: number) {
  if (isWeb(page)) {
    await expect(page.locator('.sw-headcount')).toHaveText(
      `${total} từ đã lưu`,
    );
  } else {
    await expect(
      page.getByRole('heading', { level: 2, name: `${total} từ` }),
    ).toBeVisible();
  }
}

test.describe('Learner Sổ từ (Q481)', () => {
  let ids: Record<string, number>;

  test.beforeAll(() => {
    ids = fixtureIds();
  });

  test('opens from Tra từ, filters by level, searches and opens a word', async ({
    page,
    baseURL,
  }) => {
    const csp = await watchCsp(page);
    const email = await registerReadyLearner(page, baseURL);
    await saveBoth(email, ids);

    await page.goto('/learn/dictionary');
    await page.locator('a[href="/learn/dictionary/saved"]:visible').click();
    await expect(page).toHaveURL(/\/learn\/dictionary\/saved$/u);
    await expect(page).toHaveTitle('Sổ từ · Hán Lộ');
    await expectCount(page, 2);
    await expect(rows(page)).toHaveCount(2);
    // Newest saved first.
    await expect(rows(page).first()).toContainText(WORDS[1].hanzi);
    await expect(rows(page).nth(1)).toContainText(WORDS[0].hanzi);
    // Q481: no unsave button in the list.
    await expect(
      rows(page).getByRole('button', { name: /bỏ lưu|xoá/iu }),
    ).toHaveCount(0);

    const chips = page.getByRole('group', { name: 'Lọc sổ từ theo cấp HSK' });
    await chips.getByRole('link', { name: 'HSK 2' }).click();
    await expect(page).toHaveURL(/\/learn\/dictionary\/saved\?level=HSK2$/u);
    await expect(chips.getByRole('link', { name: 'HSK 2' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expectCount(page, 1);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText(WORDS[1].hanzi);

    await chips.getByRole('link', { name: 'Tất cả' }).click();
    await expect(page).toHaveURL(/\/learn\/dictionary\/saved$/u);
    const box = page.getByRole('searchbox', { name: 'Tìm trong sổ từ' });
    // Server search: hanzi contains q (A.5).
    await box.fill(WORDS[0].hanzi);
    // No button (mockup WB-07a): Enter submits the one-field GET form.
    await box.press('Enter');
    await expect(page).toHaveURL(/\/learn\/dictionary\/saved\?q=/u);
    await expect(box).toHaveValue(WORDS[0].hanzi);
    await expectCount(page, 1);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText(WORDS[0].hanzi);

    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    expect(
      (await new AxeBuilder({ page }).include('main').analyze()).violations,
    ).toEqual([]);

    await rows(page)
      .first()
      .getByRole('link', { name: new RegExp(WORDS[0].hanzi, 'u') })
      .click();
    const q = encodeURIComponent(WORDS[0].hanzi);
    await expect(page).toHaveURL(
      `/learn/dictionary/${ids[WORDS[0].hanzi]}?from=saved&q=${q}`,
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
      WORDS[0].hanzi,
    );
    if (isWeb(page)) {
      const crumbs = page.getByRole('navigation', { name: 'Đường dẫn' });
      await expect(crumbs.getByRole('link', { name: 'Tra từ' })).toBeVisible();
      await crumbs.getByRole('link', { name: 'Sổ từ' }).click();
    } else {
      await page.locator('a[aria-label="Về sổ từ"]:visible').click();
    }
    // The search the word was opened from.
    await expect(page).toHaveURL(`/learn/dictionary/saved?q=${q}`);
    await expect(rows(page).first()).toBeVisible();
    expect(csp).toEqual([]);
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('after an unsave "Về sổ từ" leads to the same filter, without the word', async ({
    page,
    baseURL,
  }) => {
    const email = await registerReadyLearner(page, baseURL);
    await saveBoth(email, ids);
    await page.goto('/learn/dictionary/saved?level=HSK2');
    await expect(rows(page)).toHaveCount(1);
    await rows(page).first().getByRole('link').click();
    await expect(page).toHaveURL(
      `/learn/dictionary/${ids[WORDS[1].hanzi]}?from=saved&level=HSK2`,
    );
    await page.getByRole('button', { name: 'Đã lưu' }).click();
    await expect(
      page.getByText(`Đã bỏ ${WORDS[1].hanzi} khỏi sổ từ`),
    ).toBeVisible();
    await page.locator('a[aria-label="Về sổ từ"]:visible').click();
    await expect(page).toHaveURL('/learn/dictionary/saved?level=HSK2');
    await expect(page.getByText('Không tìm thấy kết quả')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });

  test('a learner without saved words sees the empty Sổ từ', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/dictionary/saved');
    await expect(page.getByText('Sổ từ đang trống')).toBeVisible();
    await expectCount(page, 0);
    await settled(page);
    expect(
      (await new AxeBuilder({ page }).include('main').analyze()).violations,
    ).toEqual([]);
  });

  test('a visitor without a session goes to sign-in', async ({ page }) => {
    await page.goto('/learn/dictionary/saved');
    await expect(page).toHaveURL(/\/sign-in/u);
  });
});
