import AxeBuilder from '@axe-core/playwright';
import { createHash, randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { settled } from './support/settled';
import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { registerReadyLearner } from './support/learner-fixtures';

/**
 * M5.8 (Q480): the one-click "Tắt nhắc nhở" page through the real BFF and
 * backend. The dispatch row is seeded with the sha256 of a known token, as
 * the reminder job would store it (the token itself is only in the email).
 */

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

function reminderEnabled(email: string): string {
  return queryDisposableDb(
    `SELECT g."reminderEnabled" FROM "UserGoal" g JOIN "User" u ON u.id = g."userId"
     WHERE u.email = ${sqlLiteral(email)} AND g."isActive"`,
  );
}

function seedToken(email: string): string {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  queryDisposableDb(
    `INSERT INTO "StudyReminderDispatch" ("userId", "localDate", channel, "optOutTokenHash", "sentAt")
     SELECT id, CURRENT_DATE, 'email', ${sqlLiteral(hash)}, now() FROM "User" WHERE email = ${sqlLiteral(email)}`,
  );
  return token;
}

async function expectAccessibleNoScroll(page: Page, state: string) {
  await page.mouse.move(0, 0);
  // L-P16: the auth frame fades its card in; axe reads a fading colour as
  // low contrast.
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  expect
    .soft(
      violations.map((v) => v.id),
      `axe ${state}`,
    )
    .toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect.soft(overflow, `horizontal scroll ${state}`).toBeLessThanOrEqual(0);
}

test.describe('Reminder opt-out page (M5.8)', () => {
  test('turns reminders off with the emailed link', async ({
    page,
    baseURL,
  }) => {
    const email = await registerReadyLearner(page, baseURL);
    expect(reminderEnabled(email)).toBe('t');
    const token = seedToken(email);

    await page.goto(`/reminders/off#token=${token}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tắt nhắc nhở học' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/reminders\/off$/u);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
      'content',
      'no-referrer',
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      /noindex/u,
    );
    await expectAccessibleNoScroll(page, 'confirm');
    // L-P16: the mint sign-in frame of /verify-email (Q546), mint button.
    await expect(page.locator('.lp2.au .au-card')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tắt nhắc nhở' }),
    ).toHaveClass(/lp2-btn/u);

    await page.getByRole('button', { name: 'Tắt nhắc nhở' }).click();
    await expect(
      page.getByRole('heading', { name: 'Đã tắt nhắc nhở học' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Mở Hồ sơ để bật lại' }),
    ).toHaveAttribute('href', '/learn/profile?anchor=nhac-hoc#nhac-hoc');
    expect(reminderEnabled(email)).toBe('f');
    await expectAccessibleNoScroll(page, 'done');
  });

  test('shows one error for an unknown token', async ({ browser }) => {
    // A signed-out visitor: the page needs no session.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(
      `/reminders/off#token=${randomBytes(32).toString('base64url')}`,
    );
    await page.getByRole('button', { name: 'Tắt nhắc nhở' }).click();
    await expect(
      page.getByRole('heading', { name: 'Liên kết không còn hiệu lực' }),
    ).toBeVisible();
    await expectAccessibleNoScroll(page, 'invalid');
    await context.close();
  });
});
