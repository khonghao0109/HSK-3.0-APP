import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  readCspViolations,
  registerReadyLearner,
  watchCsp,
} from './support/learner-fixtures';

// M3.3a: the flashcard review session against the disposable e2e DB. Three
// published words are inserted once per DB with psql; each test registers a
// fresh learner and saves them, which creates three due cards (A.5, Q251).
const WORDS = [
  { hanzi: '测试复习一', pinyinTone: 'cèshì fùxí yī', vi: 'ôn tập thử một' },
  { hanzi: '测试复习二', pinyinTone: 'cèshì fùxí èr', vi: 'ôn tập thử hai' },
  { hanzi: '测试复习三', pinyinTone: 'cèshì fùxí sān', vi: 'ôn tập thử ba' },
] as const;

function insertWord(word: (typeof WORDS)[number]): string {
  return `WITH w AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", example, status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(word.hanzi)}, 'ce4 shi4 fu4 xi2', 'ce shi fu xi', ${sqlLiteral(word.pinyinTone)},
        NULL, 'published'::"ContentStatus", true, now(), now())
      RETURNING id),
    m AS (INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "meaningEn", "meaningViNormalized", "meaningEnNormalized", "updatedAt")
      SELECT id, 1, ${sqlLiteral(word.vi)}, 'review probe', ${sqlLiteral(word.vi)}, 'review probe', now() FROM w)
    SELECT id FROM w;`;
}

function wordIds(): number[] {
  const read = () =>
    queryDisposableDb(
      `SELECT id FROM "Word" WHERE hanzi IN (${WORDS.map((w) => sqlLiteral(w.hanzi)).join(', ')}) ORDER BY id`,
    );
  if (!read()) for (const word of WORDS) queryDisposableDb(insertWord(word));
  const ids = read().split('\n').map(Number);
  if (ids.length !== WORDS.length || ids.some((id) => !id)) {
    throw new Error(`review fixture words missing: ${read()}`);
  }
  return ids;
}

/** Q364: gives the first fixture word a ready audio (idempotent per DB). */
function attachAudio(): number {
  const url = sqlLiteral('https://cdn.example.test/e2e-review-audio.mp3');
  const id = Number(
    queryDisposableDb(`WITH m AS (
        INSERT INTO "Media" (url, type, "mimeType", duration, "processingStatus", "storageProvider", "storageKey", "updatedAt")
        VALUES (${url}, 'audio'::"MediaType", 'audio/mpeg', 1, 'ready'::"MediaProcessingStatus", 's3', 'private/e2e-review-audio.mp3', now())
        ON CONFLICT (url) DO UPDATE SET "updatedAt" = now()
        RETURNING id)
      UPDATE "Word" SET "audioId" = (SELECT id FROM m)
      WHERE hanzi = ${sqlLiteral(WORDS[0].hanzi)}
      RETURNING "audioId";`).split('\n')[0], // psql adds "UPDATE 1"
  );
  if (!id) throw new Error('review audio fixture missing');
  return id;
}

/** Saves through the BFF from the page so the Origin check is real. */
async function saveWords(page: Page, ids: number[]): Promise<void> {
  await page.goto('/learn');
  for (const id of ids) {
    const status = await page.evaluate(
      async (wordId) =>
        (
          await fetch(`/api/learner/dictionary/words/${String(wordId)}/save`, {
            method: 'POST',
          })
        ).status,
      id,
    );
    expect(status).toBe(200);
  }
}

// HanziCells: the word is read once from .sr-only; the 田字格 cells are aria-hidden.
const front = (page: Page) => page.locator('.fc-face--front .fc-hz .sr-only');
const flip = (page: Page) =>
  page.getByRole('button', { name: /^Lật (thẻ|lại)/ });
const gradeButton = (page: Page, label: string) =>
  page.getByRole('button', { name: new RegExp(`^${label}, gặp lại sau `) });

async function expectCounter(page: Page, text: string): Promise<void> {
  await expect(
    page
      .getByRole('progressbar', { name: 'Tiến độ phiên ôn tập' })
      .filter({ visible: true }),
  ).toHaveAttribute('aria-valuetext', `Thẻ ${text.split(' / ')[0]} trên 3`);
  await expect(
    page
      .locator('.rv-count .tabular, .fc-top__count')
      .filter({ visible: true }),
  ).toHaveText(text);
}

/** Wait until no finite animation or transition is still running (Q423). */
async function settleAnimations(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.effect?.getComputedTiming().iterations === Infinity ||
          animation.playState !== 'running',
      ),
  );
}

/** Q431: which face is shown, from the a11y attributes and the card angle. */
async function shownFace(page: Page) {
  return page.locator('.fc-turn').evaluate((card) => {
    const face = (side: string) => card.querySelector(`.fc-face--${side}`)!;
    // matrix3d(a, …) of rotateY(θ): a = cos θ, so 1 at the front, -1 at the back.
    const { transform } = getComputedStyle(card);
    const cos =
      transform === 'none'
        ? 1
        : Number(/matrix(?:3d)?\(([^,]+),/u.exec(transform)?.[1]);
    return {
      cos: Math.round(cos),
      frontHidden: face('front').getAttribute('aria-hidden'),
      frontInert: face('front').hasAttribute('inert'),
      backHidden: face('back').getAttribute('aria-hidden'),
      backInert: face('back').hasAttribute('inert'),
    };
  });
}

test.describe('Learner review session (M3.3a)', () => {
  let ids: number[];

  test.beforeAll(() => {
    ids = wordIds();
  });

  test('flips and grades three cards, then shows the summary', async ({
    page,
    baseURL,
  }) => {
    const csp = await watchCsp(page);
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(page).toHaveTitle('Ôn tập · Hán Lộ');

    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await expect(page.getByText('Chạm vào thẻ để lật mặt sau')).toBeVisible();
    // Q346: the front copies the word once, as on the word page (a drag here
    // would flip the card): the cells are selectable, the .sr-only copy not.
    expect(
      await front(page).evaluate((sr) => ({
        sr: getComputedStyle(sr).userSelect,
        cell: getComputedStyle(sr.parentElement!.querySelector('.tzg-cell')!)
          .userSelect,
      })),
    ).toEqual({ sr: 'none', cell: 'auto' });
    const copied = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(
        document.querySelector('.fc-face--front .fc-hz')!,
      );
      const selection = getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      const text = selection.toString();
      selection.removeAllRanges();
      return text;
    });
    expect(copied.trim()).toBe(WORDS[0].hanzi);
    await expectCounter(page, '1 / 3');
    // Q261: a new card's again/hard/good previews are minutes away.
    await expect(gradeButton(page, 'Chưa nhớ')).toHaveAccessibleName(/phút$/);

    await flip(page).click();
    await expect(flip(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.fc-back__vi')).toHaveText(WORDS[0].vi);
    await expect(page.locator('.fc-back__py')).toContainText(
      WORDS[0].pinyinTone,
    );
    await gradeButton(page, 'Chưa nhớ').click();

    await expect(front(page)).toHaveText(WORDS[1].hanzi);
    await expectCounter(page, '2 / 3');
    await flip(page).click();
    await gradeButton(page, 'Tốt').click();

    await expect(front(page)).toHaveText(WORDS[2].hanzi);
    await expectCounter(page, '3 / 3');
    await flip(page).click();
    await page.keyboard.press('4');

    await expect(
      page.getByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeVisible();
    const stat = (title: string) =>
      page.locator('.rv-stat', {
        has: page.getByRole('heading', { name: title, exact: true }),
      });
    await expect(stat('Thẻ đã ôn').locator('b')).toHaveText('3');
    await expect(stat('Nhớ').locator('b')).toHaveText('2');
    await expect(stat('Chưa nhớ').locator('b')).toHaveText('1');
    await expect(page.locator('.rv-meta')).toContainText('Tỷ lệ ghi nhớ 67%');
    await expect(page.locator('.rv-meta')).toContainText(
      /Thời gian \d+ phút \d+ giây/,
    );
    await expect(
      page.getByText('Phiên ôn không cộng XP hay huy hiệu', { exact: false }),
    ).toBeVisible();
    // Q272: back to the review page, which lists this session first.
    await page.getByRole('link', { name: 'Về Ôn tập' }).click();
    await expect(page).toHaveURL(/\/learn\/review$/);
    const history = page.getByRole('table', { name: 'Lịch sử ôn tập' });
    await expect(history.getByRole('row').nth(1)).toContainText('3 thẻ');
    await expect(history.getByRole('row').nth(1)).toContainText('67%');
    expect(await readCspViolations(page)).toEqual(csp);
  });

  test('plays the word audio from the front face without flipping (Q364)', async ({
    page,
    baseURL,
  }, testInfo) => {
    const mediaId = attachAudio();
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);

    const say = page.getByRole('button', {
      name: `Nghe phát âm ${WORDS[0].hanzi}`,
    });
    await expect(say).toBeVisible();
    const box = await say.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: testInfo.outputPath('review-audio-front.png'),
    });

    const access = `/api/learner/media/${String(mediaId)}/access`;
    const clicked = page.waitForRequest((r) => r.url().endsWith(access));
    await say.click();
    await clicked;
    await expect(flip(page)).toHaveAttribute('aria-pressed', 'false');
    await expectCounter(page, '1 / 3');

    for (const key of ['Enter', 'Space']) {
      const pressed = page.waitForRequest((r) => r.url().endsWith(access));
      await say.focus();
      await page.keyboard.press(key);
      await pressed;
      await expect(flip(page)).toHaveAttribute('aria-pressed', 'false');
      await expectCounter(page, '1 / 3');
    }

    await flip(page).click();
    await expect(flip(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(say).toBeHidden();
    await page.screenshot({
      path: testInfo.outputPath('review-audio-back.png'),
    });
  });

  test('does not grade the front face with a key or a click (Q266)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await expect(gradeButton(page, 'Tốt')).toBeDisabled();
    await page.keyboard.press('3');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await expectCounter(page, '1 / 3');
    await flip(page).click();
    await expect(gradeButton(page, 'Tốt')).toBeEnabled();
    await page.keyboard.press('3');
    await expect(front(page)).toHaveText(WORDS[1].hanzi);
  });

  test('opens Ôn tập from the nav and starts a session from Ôn ngay (Q270, Q271)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn');
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .filter({ visible: true })
      .getByRole('link', { name: 'Ôn tập' })
      .click();
    await expect(page).toHaveURL(/\/learn\/review$/);
    const due = page.getByRole('link', {
      name: 'Đến hạn hôm nay: 3 thẻ. Bắt đầu ôn',
    });
    await expect(due).toBeVisible();
    // Q277: below 1024px the page keeps the phone sizes of
    // mobile/review-calendar.html, also at 768px (no tablet step).
    if ((page.viewportSize()?.width ?? 0) < 1024) {
      await expect(due.locator('.rvo-stat__val')).toHaveCSS(
        'font-size',
        '20px',
      );
      await expect(
        page.locator('.rvo-cal__table td:not(.is-out)').first(),
      ).toHaveCSS('height', '18px');
    }
    await expect(
      page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .filter({ visible: true })
        .getByRole('link', { name: 'Ôn tập' }),
    ).toHaveAttribute('aria-current', 'page');
    // M3.6 Pha 2c: the way into Sổ lỗi, and back.
    const mistakes = page.getByRole('link', { name: 'Sổ lỗi', exact: true });
    expect((await mistakes.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
    await mistakes.click();
    await expect(page).toHaveURL(/\/learn\/review\/mistakes$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/learn\/review$/);
    await due.click();
    await expect(page).toHaveURL(/\/learn\/review\/session$/);
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
  });

  test('resumes after a reload without the graded card', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await flip(page).click();
    await gradeButton(page, 'Khó').click();
    await expect(front(page)).toHaveText(WORDS[1].hanzi);

    await page.reload();
    await expect(front(page)).toHaveText(WORDS[1].hanzi);
    await expectCounter(page, '2 / 3');
    await expect(
      page.locator('.fc-hz', { hasText: WORDS[0].hanzi }),
    ).toHaveCount(0);
  });

  test('shows the empty state when nothing is due', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/review/session');
    await expect(page.getByText('Không có thẻ đến hạn')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Lộ trình học' }),
    ).toHaveAttribute('href', '/learn/path');
    await expect(
      page.locator('.rv-body .state').getByRole('link', { name: 'Tra từ' }),
    ).toHaveAttribute('href', '/learn/dictionary');
  });

  test('can be flipped and graded with the keyboard only', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);

    // Tab from the close link passes the settings button (mẫu .uxb-barend,
    // M3.3c) and then reaches the card.
    await page.getByRole('link', { name: 'Đóng phiên ôn tập' }).focus();
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('button', { name: 'Cài đặt ôn tập' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(flip(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(flip(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(flip(page)).toHaveAttribute('aria-pressed', 'false');

    const keys = ['3', '1', '2'] as const;
    for (const [index, word] of WORDS.entries()) {
      await expect(front(page)).toHaveText(word.hanzi);
      await page.keyboard.press('Space');
      await page.keyboard.press(keys[index] ?? '3');
      if (index < WORDS.length - 1) await expect(flip(page)).toBeFocused();
    }
    await expect(
      page.getByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeVisible();
  });

  test('turns the card over in 3D; reduced motion swaps at once (Q431)', async ({
    page,
    baseURL,
  }, testInfo) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await settleAnimations(page);
    expect(await shownFace(page)).toEqual({
      cos: 1,
      frontHidden: null,
      frontInert: false,
      backHidden: 'true',
      backInert: true,
    });

    await flip(page).click();
    // The turn is one 300ms transform transition on the card.
    const turn = await page.locator('.fc-turn').evaluate((card) =>
      card.getAnimations().map((animation) => ({
        property: (animation as CSSTransition).transitionProperty,
        duration: animation.effect?.getComputedTiming().duration,
      })),
    );
    expect(turn).toEqual([{ property: 'transform', duration: 300 }]);
    await settleAnimations(page);
    expect(await shownFace(page)).toEqual({
      cos: -1,
      frontHidden: 'true',
      frontInert: true,
      backHidden: null,
      backInert: false,
    });
    await expect(page.locator('.fc-back__vi')).toBeVisible();

    // W-22: below 1024px a Tab stop scrolls clear of the sticky rating row.
    const padding = await page.evaluate(
      () => getComputedStyle(document.documentElement).scrollPaddingBottom,
    );
    const narrow = (testInfo.project.use.viewport?.width ?? 0) < 1024;
    expect(padding).toBe(narrow ? '78px' : 'auto');

    // After grading, the next card is on its front at once: no turn back
    // from 180° that would show its answer.
    await gradeButton(page, 'Tốt').click();
    await expect(front(page)).toHaveText(WORDS[1].hanzi);
    expect(
      await page.locator('.fc-turn').evaluate((card) => card.getAnimations()),
    ).toHaveLength(0);
    expect(await shownFace(page)).toMatchObject({ cos: 1, backHidden: 'true' });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await flip(page).click();
    expect(
      await page.locator('.fc-turn').evaluate((card) => card.getAnimations()),
    ).toHaveLength(0);
    expect(await shownFace(page)).toMatchObject({
      cos: -1,
      frontHidden: 'true',
    });
  });

  test('keeps a system focus outline in forced colors (W-04)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await page.getByRole('link', { name: 'Đóng phiên ôn tập' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(flip(page)).toBeFocused();
    const outline = (locator: ReturnType<typeof flip>) =>
      locator.evaluate((el) => {
        const style = getComputedStyle(el);
        return `${style.outlineStyle} ${style.outlineWidth}`;
      });
    expect(await outline(flip(page))).toBe('solid 2px');
    await page.keyboard.press('Space');
    // Focus moved by script right after a key press still matches :focus-visible.
    const first = page.locator('.fc-rate__btn').first();
    await first.focus();
    await expect(first).toBeFocused();
    expect(await outline(first)).toBe('solid 2px');
  });

  test('retries only the card graded Chưa nhớ (M3.3c, Q278)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await flip(page).click();
    await gradeButton(page, 'Tốt').click();
    await expect(front(page)).toHaveText(WORDS[1].hanzi);
    await flip(page).click();
    await gradeButton(page, 'Chưa nhớ').click();
    await expect(front(page)).toHaveText(WORDS[2].hanzi);
    await flip(page).click();
    await gradeButton(page, 'Dễ').click();
    await expect(
      page.getByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Ôn lại thẻ chưa nhớ' }).click();
    await expect(front(page)).toHaveText(WORDS[1].hanzi);
    await expect(
      page
        .getByRole('progressbar', { name: 'Tiến độ phiên ôn tập' })
        .filter({ visible: true }),
    ).toHaveAttribute('aria-valuetext', 'Thẻ 1 trên 1');
    await flip(page).click();
    await gradeButton(page, 'Tốt').click();
    await expect(
      page.getByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeVisible();
    // Nothing graded again this time, so the retry is not offered.
    await expect(
      page.getByRole('button', { name: 'Ôn lại thẻ chưa nhớ' }),
    ).toHaveCount(0);
  });

  test('keeps the daily card count after a reload (M3.3c, Q279)', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await saveWords(page, ids);
    await page.goto('/learn/review/session');
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await page.getByRole('button', { name: 'Cài đặt ôn tập' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cài đặt ôn tập' });
    const count = dialog.getByLabel('Số thẻ mỗi ngày');
    await expect(count).toHaveValue('20');
    await count.selectOption('10');
    await dialog.getByRole('button', { name: 'Lưu cài đặt' }).click();
    await expect(dialog.getByRole('status')).toHaveText(
      'Đã lưu cài đặt ôn tập.',
    );
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(front(page)).toHaveText(WORDS[0].hanzi);
    await page.getByRole('button', { name: 'Cài đặt ôn tập' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Cài đặt ôn tập' })
        .getByLabel('Số thẻ mỗi ngày'),
    ).toHaveValue('10');
  });
});
