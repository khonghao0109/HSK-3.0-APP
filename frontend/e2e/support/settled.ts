import type { Page } from '@playwright/test';

/** Waits for the entrances to end: axe reads a colour mid fade as low contrast. */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (item) =>
          item.playState !== 'running' ||
          item.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
}
