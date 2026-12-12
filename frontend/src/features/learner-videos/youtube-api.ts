/**
 * YouTube IFrame Player API on youtube-nocookie (M3.8b, khảo sát §2.1). The
 * script is inserted only when the learner presses play, by this (nonce
 * trusted) bundle, so CSP `'strict-dynamic'` admits it without listing
 * www.youtube.com in `script-src`; the iframe needs `frame-src
 * https://www.youtube-nocookie.com` (proxy.ts, /learn/videos/* only).
 */

export const IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';
export const PLAYER_HOST = 'https://www.youtube-nocookie.com';

/** YouTube `onError` codes: 101/150 = the owner does not allow embedding. */
/** Network or unknown failure: the one case where "Thử lại" can help. */
export const PLAYER_FAILED =
  'Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.';

/**
 * Q483: what each onError code means for the learner (codes from the IFrame API
 * reference, onError). Proposed copy for 2, 5 and 100, waiting for PO review.
 */
export const PLAYER_ERROR_TEXT: Readonly<Record<number, string>> = {
  2: 'Video này có thông tin không hợp lệ nên không phát được. Hán Lộ sẽ sửa sớm.',
  5: 'Trình phát không phát được video này trên thiết bị của bạn. Hãy mở trên YouTube.',
  100: 'Video này đã bị gỡ hoặc chuyển sang riêng tư trên YouTube.',
  101: 'Chủ video không cho phát video này bên ngoài YouTube.',
  150: 'Chủ video không cho phát video này bên ngoài YouTube.',
};

export const PLAYER_STATE = {
  ended: 0,
  playing: 1,
  paused: 2,
  buffering: 3,
} as const;

/** The subset of `YT.Player` the screens call. */
export type YoutubePlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setPlaybackRate(rate: number): void;
  getAvailablePlaybackRates(): number[];
  destroy(): void;
  unloadModule?(module: string): void;
};

export type PlayerEvents = {
  onReady?: (event: { target: YoutubePlayer }) => void;
  onStateChange?: (event: { data: number; target: YoutubePlayer }) => void;
  onPlaybackRateChange?: (event: { data: number }) => void;
  onError?: (event: { data: number }) => void;
  /** Fired when the player loads or unloads a module with API methods (captions among them). */
  onApiChange?: (event: { target: YoutubePlayer }) => void;
};

type YoutubeNamespace = {
  Player: new (
    element: HTMLElement,
    options: ReturnType<typeof playerOptions> & { events: PlayerEvents },
  ) => YoutubePlayer;
};

export function playerOptions(videoId: string, origin: string) {
  return {
    host: PLAYER_HOST,
    videoId,
    playerVars: {
      playsinline: 1,
      rel: 0,
      controls: 1,
      cc_load_policy: 0,
      iv_load_policy: 3,
      hl: 'vi',
      origin,
    },
  };
}

let loading: Promise<YoutubeNamespace> | null = null;

function readyNamespace(): YoutubeNamespace | null {
  const yt: unknown = Reflect.get(window, 'YT');
  return typeof yt === 'object' &&
    yt !== null &&
    typeof Reflect.get(yt, 'Player') === 'function'
    ? (yt as YoutubeNamespace)
    : null;
}

/**
 * iframe_api leaves `YT = { loading: 1 }` before www-widgetapi.js defines
 * `YT.Player`, and never loads that file again while the stub stays: drop it.
 */
function forgetFailedLoad(): void {
  loading = null;
  // iframe_api declares `var YT`, which cannot be deleted; undefined makes its next run build a new stub.
  if (!readyNamespace()) Reflect.set(window, 'YT', undefined);
}

/** Inserts the API script once; a failed load may be retried, a loaded API is reused. */
export function loadYoutubeApi(): Promise<YoutubeNamespace> {
  if (loading) return loading;
  // Already loaded (a retry after a ready timeout): YouTube calls the ready callback only once.
  const ready = readyNamespace();
  if (ready) return Promise.resolve(ready);
  loading = new Promise<YoutubeNamespace>((resolve, reject) => {
    const previous: unknown = Reflect.get(window, 'onYouTubeIframeAPIReady');
    Reflect.set(window, 'onYouTubeIframeAPIReady', () => {
      if (typeof previous === 'function') previous();
      const yt = readyNamespace();
      if (yt) resolve(yt);
      else {
        forgetFailedLoad();
        reject(new Error('iframe_api'));
      }
    });
    const script = document.createElement('script');
    script.src = IFRAME_API_SRC;
    script.async = true;
    script.addEventListener('error', () => {
      forgetFailedLoad();
      reject(new Error('iframe_api'));
    });
    document.head.appendChild(script);
  });
  return loading;
}

/** Forgets a load that timed out, so the next try inserts the script again. */
export function abandonYoutubeApiLoad(): void {
  forgetFailedLoad();
}

export function resetYoutubeApiForTest(): void {
  loading = null;
  Reflect.set(window, 'YT', undefined);
  Reflect.deleteProperty(window, 'onYouTubeIframeAPIReady');
}
