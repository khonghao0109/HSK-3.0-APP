import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from '@playwright/test';

import {
  BACKEND,
  backendLogin,
  call,
  PASSWORD,
  readCspViolations,
  watchCsp,
} from './support/learner-fixtures';

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

const videosToArchive = new Set<number>();
const YOUTUBE_ID = 'dQw4w9WgXcQ';

/** A published HSK 1 video with two subtitle lines, made through the admin API. */
async function seedPublishedVideo(api: APIRequestContext, title: string) {
  const token = await backendLogin(api, adminEmail, adminPassword);
  const levels = await call<Array<{ id: number; code: string }>>(
    api,
    'GET',
    '/levels',
    token,
  );
  const metadata = {
    youtubeUrl: `https://youtu.be/${YOUTUBE_ID}`,
    title,
    channel: 'Hán Lộ Daily',
    levelId: levels.find((level) => level.code === 'HSK1')?.id,
    orderIndex: 1,
  };
  const { video } = await call<{ video: { id: number } }>(
    api,
    'POST',
    '/admin/cms/videos',
    token,
    metadata,
  );
  videosToArchive.add(video.id);
  const { revision } = await call<{ revision: { id: number } }>(
    api,
    'POST',
    `/admin/cms/videos/${video.id}/revisions`,
    token,
    {
      ...metadata,
      lines: [
        {
          startMs: 1000,
          endMs: 3000,
          hanzi: '你好',
          pinyin: 'nǐ hǎo',
          meaningVi: 'Xin chào',
        },
        {
          startMs: 5000,
          endMs: 8000,
          hanzi: '谢谢',
          pinyin: 'xièxie',
          meaningVi: 'Cảm ơn',
        },
      ],
    },
  );
  const base = `/admin/cms/videos/${video.id}/revisions/${revision.id}`;
  await call(api, 'POST', `${base}/reviews`, token, { decision: 'approved' });
  await call(api, 'POST', `${base}/publish`, token);
  return video.id;
}

/**
 * Stands in for YouTube without the network: iframe_api inserts
 * www-widgetapi.js with createElement, as the real file does, and the player
 * puts a youtube-nocookie iframe in place of its element. The CSP the browser
 * applies to these URLs is the real one of the page.
 */
async function stubYoutube(page: Page, requests: string[]) {
  page.on('request', (request) => {
    if (/youtube(?:-nocookie)?\.com/u.test(request.url()))
      requests.push(request.url());
  });
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(function(){var s=document.createElement('script');s.src='https://www.youtube.com/s/player/e2e/www-widgetapi.vflset/www-widgetapi.js';s.async=true;var f=document.getElementsByTagName('script')[0];f.parentNode.insertBefore(s,f);})();`,
    }),
  );
  await page.route('https://www.youtube.com/s/player/e2e/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.YT={Player:function(el,o){var f=document.createElement('iframe');f.src=o.host+'/embed/'+o.videoId+'?enablejsapi=1';f.title='YouTube video player';el.replaceWith(f);var t=0,r=1;var p={playVideo:function(){o.events.onStateChange({data:1,target:p})},pauseVideo:function(){o.events.onStateChange({data:2,target:p})},seekTo:function(s){t=s},getCurrentTime:function(){return t},getDuration:function(){return 10},setPlaybackRate:function(x){r=x},getAvailablePlaybackRates:function(){return[0.75,1,1.25]},destroy:function(){}};window.__ytPlayer=p;window.__ytOptions=o;setTimeout(function(){o.events.onReady({target:p})},0);return p}};window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>player</title>',
    }),
  );
}

/**
 * registerReadyLearner, with one WebKit fix for this http test server: WebKit
 * does not send a `Secure` cookie to http://127.0.0.1 (Chromium does), so the
 * session cookie is copied without the flag before onboarding.
 */
async function signInLearner(page: Page, baseURL: string | undefined) {
  const origin = new URL(baseURL ?? 'http://127.0.0.1:3200').origin;
  const register = await page.request.post('/api/learner/session/register', {
    headers: { origin, 'content-type': 'application/json' },
    data: {
      email: `video-${Date.now().toString(36)}@example.test`,
      password: PASSWORD,
    },
  });
  expect(register.status()).toBe(201);
  const context = page.context();
  await context.addCookies(
    (await context.cookies()).map((cookie) => ({ ...cookie, secure: false })),
  );
  await page.goto('/sign-in');
  const status = await page.evaluate(async () => {
    const now = new Date();
    const startDate = [
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const response = await fetch('/api/learner/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learningPurpose: 'hsk_exam',
        targetBand: 1,
        dailyMinutes: 15,
        reminderEnabled: true,
        reminderTime: '07:00',
        startDate,
      }),
    });
    return response.status;
  });
  expect(status).toBe(200);
}

function uniqueTitle(testInfo: TestInfo, base: string) {
  return `${base} ${testInfo.project.name} ${Date.now().toString(36)}`;
}

test.describe('M3.8b — Video học tiếng Trung', () => {
  test.afterEach(async ({ request }) => {
    const token = await backendLogin(request, adminEmail, adminPassword);
    for (const id of videosToArchive)
      await request.post(`${BACKEND}/admin/cms/videos/${id}/archive`, {
        headers: { authorization: `Bearer ${token}` },
      });
    videosToArchive.clear();
  });

  test('danh sách → trình xem; IFrame API chỉ nạp khi bấm phát, CSP không chặn', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    const title = uniqueTitle(testInfo, 'Chào hỏi cơ bản');
    const id = await seedPublishedVideo(request, title);
    await signInLearner(page, baseURL);
    const youtubeRequests: string[] = [];
    await stubYoutube(page, youtubeRequests);
    const csp = await watchCsp(page);

    await page.goto('/learn/videos?level=HSK1');
    await expect(
      page.getByRole('group', { name: 'Lọc video theo cấp HSK' }),
    ).toContainText('HSK 1');
    const card = page.getByRole('link', { name: new RegExp(title, 'u') });
    await expect(card).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).include('main').analyze()).violations,
    ).toEqual([]);
    // The card is a full page load: the player document carries its own CSP.
    const [navigation] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === `/learn/videos/${id}` &&
          response.request().resourceType() === 'document',
      ),
      card.click(),
    ]);
    const policy = navigation.headers()['content-security-policy'];
    expect(policy).toContain('frame-src https://www.youtube-nocookie.com');
    expect(youtubeRequests).toEqual([]);

    await page.getByRole('button', { name: 'Phát video' }).click();
    const frame = page.locator(
      'iframe[src^="https://www.youtube-nocookie.com/embed/"]',
    );
    await expect(frame).toHaveCount(1);
    expect(youtubeRequests[0]).toBe('https://www.youtube.com/iframe_api');
    expect(await readCspViolations(page)).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('phụ đề chạy theo thời gian, giữ câu ở khoảng trống, bấm câu để tua', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    const id = await seedPublishedVideo(
      request,
      uniqueTitle(testInfo, 'Phụ đề'),
    );
    await signInLearner(page, baseURL);
    await stubYoutube(page, []);
    await page.goto(`/learn/videos/${id}`);
    await page.getByRole('button', { name: 'Phát video' }).click();
    const subtitle = page.getByTestId('video-subtitle');
    // The player comes some time after the click: the API script loads first.
    await page.waitForFunction(() => Reflect.has(window, '__ytPlayer'));
    await page.evaluate(() => Reflect.get(window, '__ytPlayer').seekTo(1.5));
    await expect(subtitle).toContainText('你好');
    await page.evaluate(() => Reflect.get(window, '__ytPlayer').seekTo(4));
    await expect(subtitle).toContainText('Xin chào');
    await page.getByRole('button', { name: 'Phát từ câu 2: 谢谢' }).click();
    await expect(subtitle).toContainText('Cảm ơn');
    await expect(
      page.getByRole('region', { name: 'Từ vựng trong video' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(
      // The YouTube player frame is third-party content, not this page's.
      (
        await new AxeBuilder({ page })
          .include('main')
          .exclude('.vid-stage__frame')
          .analyze()
      ).violations,
    ).toEqual([]);
  });
});
