import type { Page } from '@playwright/test';

/**
 * A Web Audio tone stands in for the microphone, so the real MediaRecorder
 * records it without a device or a permission prompt.
 */
export async function fakeMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const audio = new AudioContext();
        const tone = audio.createOscillator();
        const out = audio.createMediaStreamDestination();
        tone.connect(out);
        tone.start();
        return out.stream;
      },
    });
  });
}

/**
 * Stubs the consent and the assessment of M7.2 1b (one syllable, `verdict`).
 * Returns every write of the page, named for the two routes it answers.
 */
export async function stubPronunciation(
  page: Page,
  verdict: 'correct' | 'wrong',
): Promise<string[]> {
  const writes: string[] = [];
  let granted = false;
  page.on('request', (request) => {
    if (request.method() === 'GET') return;
    if (request.url().endsWith('/consents/optional/pronunciation'))
      writes.push(`PUT consent ${request.postDataJSON().granted}`);
    else if (request.url().endsWith('/pronunciation/assessments'))
      writes.push('POST audio');
    else writes.push(request.url());
  });
  await page.route(
    '**/api/learner/consents/optional/pronunciation',
    async (route) => {
      if (route.request().method() === 'PUT')
        granted = route.request().postDataJSON().granted as boolean;
      await route.fulfill({
        json: { success: true, data: { type: 'pronunciation', granted } },
      });
    },
  );
  await page.route('**/api/learner/pronunciation/assessments', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          wordId: 1,
          experimental: true,
          syllables: [
            {
              hanzi: '家',
              pinyin: 'jiā',
              expectedTone: 1,
              acceptedTones: [1],
              heardTone: verdict === 'correct' ? 1 : 4,
              verdict,
              initialFinal: 'not_scored',
            },
          ],
        },
      },
    }),
  );
  return writes;
}
