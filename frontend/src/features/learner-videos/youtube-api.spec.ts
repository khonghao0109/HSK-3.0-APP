import { afterEach, describe, expect, it } from 'vitest';

import {
  abandonYoutubeApiLoad,
  loadYoutubeApi,
  PLAYER_ERROR_TEXT,
  playerOptions,
  resetYoutubeApiForTest,
} from './youtube-api';

afterEach(() => {
  resetYoutubeApiForTest();
  document.head.innerHTML = '';
});

describe('YouTube IFrame API loader', () => {
  it('inserts the iframe_api script once, only when asked, and resolves on ready', async () => {
    expect(document.querySelector('script[src*="youtube"]')).toBeNull();
    const first = loadYoutubeApi();
    const second = loadYoutubeApi();
    const scripts = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    expect(scripts).toHaveLength(1);
    const player = function Player() {};
    Reflect.set(window, 'YT', { Player: player });
    Reflect.get(window, 'onYouTubeIframeAPIReady')();
    await expect(first).resolves.toMatchObject({ Player: player });
    await expect(second).resolves.toMatchObject({ Player: player });
  });

  it('rejects, and loads again later, when the script fails', async () => {
    const attempt = loadYoutubeApi();
    document
      .querySelector('script[src="https://www.youtube.com/iframe_api"]')
      ?.dispatchEvent(new Event('error'));
    await expect(attempt).rejects.toThrow('iframe_api');
    void loadYoutubeApi().catch(() => undefined);
    expect(
      document.querySelectorAll(
        'script[src="https://www.youtube.com/iframe_api"]',
      ),
    ).toHaveLength(2);
  });

  it('rejects, and loads again later, when the API is ready without a Player', async () => {
    const attempt = loadYoutubeApi();
    Reflect.set(window, 'YT', {});
    Reflect.get(window, 'onYouTubeIframeAPIReady')();
    await expect(attempt).rejects.toThrow('iframe_api');
    void loadYoutubeApi().catch(() => undefined);
    expect(
      document.querySelectorAll(
        'script[src="https://www.youtube.com/iframe_api"]',
      ),
    ).toHaveLength(2);
  });

  it('loads the script again after a load is abandoned (timeout)', () => {
    void loadYoutubeApi();
    abandonYoutubeApiLoad();
    void loadYoutubeApi();
    expect(
      document.querySelectorAll(
        'script[src="https://www.youtube.com/iframe_api"]',
      ),
    ).toHaveLength(2);
  });

  it('retries after www-widgetapi.js failed, though iframe_api left a YT stub', async () => {
    const player = function Player() {};
    // Mirrors YouTube's iframe_api: it skips www-widgetapi.js while YT.loading is set.
    const runIframeApi = (widgetLoads: boolean) => {
      const yt: Record<string, unknown> = Reflect.get(window, 'YT') ?? {
        loading: 0,
        loaded: 0,
      };
      // `var YT` at the top of a classic script: a global that cannot be deleted.
      Object.defineProperty(window, 'YT', {
        value: yt,
        writable: true,
        enumerable: true,
        configurable: false,
      });
      if (yt.loading) return;
      yt.loading = 1;
      if (!widgetLoads) return;
      yt.Player = player;
      Reflect.get(window, 'onYouTubeIframeAPIReady')();
    };
    void loadYoutubeApi();
    runIframeApi(false);
    abandonYoutubeApiLoad();
    const retry = loadYoutubeApi();
    expect(
      document.querySelectorAll(
        'script[src="https://www.youtube.com/iframe_api"]',
      ),
    ).toHaveLength(2);
    runIframeApi(true);
    await expect(
      Promise.race([
        retry,
        new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
      ]),
    ).resolves.toMatchObject({ Player: player });
  });

  it('builds the player on youtube-nocookie with the survey playerVars', () => {
    expect(playerOptions('dQw4w9WgXcQ', 'https://app.example.test')).toEqual({
      host: 'https://www.youtube-nocookie.com',
      videoId: 'dQw4w9WgXcQ',
      playerVars: {
        playsinline: 1,
        rel: 0,
        controls: 1,
        cc_load_policy: 0,
        iv_load_policy: 3,
        hl: 'vi',
        origin: 'https://app.example.test',
      },
    });
    expect(Object.keys(PLAYER_ERROR_TEXT)).toEqual([
      '2',
      '5',
      '100',
      '101',
      '150',
    ]);
  });
});
