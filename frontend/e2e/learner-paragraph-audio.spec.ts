import { expect, request as playwrightRequest, test } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import {
  backendLogin,
  call,
  readyLessonId,
  registerReadyLearner,
} from './support/learner-fixtures';

// M2.13g (Q366): a key text without speakers (one `text` block per line) has
// one audio on its first block; the Bài khoá unit shows one "Nghe cả đoạn"
// button above the paragraph. Published through the Admin CMS (the content
// validator runs) on the HSK 7–9 seed lesson. Idempotent per disposable DB.

const ADMIN = {
  email: 'admin.frontend@example.test',
  password: 'FrontendTest-Admin-123',
};
const TITLE = 'Bài khoá đoạn văn e2e M2.13g';
const LINES = [
  '他每天早上六点起床。\nTā měitiān zǎoshang liù diǎn qǐchuáng.\nAnh ấy dậy lúc sáu giờ mỗi sáng.',
  '然后他去公园跑步。\nRánhòu tā qù gōngyuán pǎobù.\nSau đó anh ấy ra công viên chạy bộ.',
];

/** A ready audio Media row (idempotent per DB); the grant needs no bytes,
 * only size, checksum and the stack's storage provider (`memory-test` of MEDIA_STORAGE_PROVIDER=memory, scripts/e2e-stack.sh). */
function paragraphAudio(): number {
  const url = sqlLiteral('https://cdn.example.test/e2e-paragraph-audio.mp3');
  const id = Number(
    queryDisposableDb(`INSERT INTO "Media" (url, type, "mimeType", size, checksum, duration, "processingStatus", "storageProvider", "storageKey", "updatedAt")
      VALUES (${url}, 'audio'::"MediaType", 'audio/mpeg', 1668, repeat('a', 64), 30, 'ready'::"MediaProcessingStatus", 'memory-test', 'private/e2e-paragraph-audio.mp3', now())
      ON CONFLICT (url) DO UPDATE SET "updatedAt" = now()
      RETURNING id;`).split('\n')[0],
  );
  if (!id) throw new Error('paragraph audio fixture missing');
  return id;
}

async function seedParagraph(
  mediaId: number,
): Promise<{ lessonId: number; topicId: number }> {
  const lessonId = await readyLessonId('HSK7_9');
  if (!lessonId) throw new Error('seed has no ready HSK7_9 lesson');
  const api = await playwrightRequest.newContext();
  const read = async () =>
    (
      await call<{ topics: Array<{ id: number; title: string }> }>(
        api,
        'GET',
        `/learning/lessons/${lessonId}`,
      )
    ).topics.find((topic) => topic.title === TITLE)?.id;
  try {
    if (!(await read())) {
      const admin = await backendLogin(api, ADMIN.email, ADMIN.password);
      const draft = await call<{
        topic?: { id: number };
        revision: { id: number };
      }>(api, 'POST', '/admin/cms/topics', admin, {
        lessonId,
        title: TITLE,
        subtitle: null,
        type: 'key_text',
        orderIndex: 51,
        isPremium: false,
        isLocked: false,
        content: [
          { type: 'text', value: LINES[0], audioMediaId: mediaId },
          { type: 'text', value: LINES[1] },
        ],
      });
      const base = `/admin/cms/topics/${draft.topic?.id}/revisions/${draft.revision.id}`;
      await call(api, 'POST', `${base}/reviews`, admin, {
        decision: 'approved',
      });
      await call(api, 'POST', `${base}/publish`, admin);
    }
    const topicId = await read();
    if (!topicId) throw new Error('paragraph topic missing');
    return { lessonId, topicId };
  } finally {
    await api.dispose();
  }
}

test.describe('Paragraph key text audio (M2.13g, Q366)', () => {
  test('one "Nghe cả đoạn" button above the paragraph; it plays only on click', async ({
    page,
    baseURL,
  }, testInfo) => {
    const mediaId = paragraphAudio();
    const { lessonId, topicId } = await seedParagraph(mediaId);
    const access = `/api/learner/media/${String(mediaId)}/access`;
    const grants: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith(access)) grants.push(r.url());
    });
    await registerReadyLearner(page, baseURL);
    await page.goto(`/learn/lessons/${lessonId}/grammar?unit=${topicId}`);
    await expect(
      page.getByRole('heading', { level: 2, name: TITLE }),
    ).toBeVisible();

    const say = page.getByRole('button', { name: 'Nghe cả đoạn' });
    await expect(say).toHaveCount(1);
    await expect(say).toBeVisible();
    const box = await say.boundingBox();
    // 43.9: measured while mo-rise runs, as in learner-grammar-unit.
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(43.9);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.9);
    const paragraphs = page.locator('p.lu-text');
    await expect(paragraphs).toHaveCount(2);
    // The button sits above the paragraph's first line.
    const first = await paragraphs.nth(0).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
      first?.y ?? 0,
    );
    // Never autoplays: no grant before the click.
    expect(grants).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath('paragraph-audio.png'),
      fullPage: true,
    });

    const granted = page.waitForResponse((r) => r.url().endsWith(access));
    await say.click();
    expect((await granted).status()).toBe(200);
  });
});
