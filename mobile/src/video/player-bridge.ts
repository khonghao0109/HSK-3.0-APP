/**
 * The YouTube player of a learner video (M3.8b C4, Q472): an inline page in react-native-webview runs the IFrame
 * Player API on youtube-nocookie. Everything that crosses the WebView edge goes through this file: the page (only a
 * checked video id and JSON-encoded values in it), the navigations it may make, the messages it may send, the
 * commands it is sent, and the one link that leaves the app ("Mở trên YouTube").
 * Docs: https://developers.google.com/youtube/iframe_api_reference
 *       https://developers.google.com/youtube/terms/required-minimum-functionality (client identification)
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { z } from 'zod';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const isVideoId = (id: string) => VIDEO_ID.test(id);

const EMBED_ORIGIN = 'https://www.youtube-nocookie.com';
/** The `error` code the page sends when the IFrame API script did not load; YouTube's own codes are positive. */
export const API_LOAD_FAILED = -1;
const BLOCKED = 'Chủ video không cho phát video này bên ngoài YouTube.';
/**
 * Q483: what a YouTube onError code means for the learner (IFrame API reference, onError), the same sentences as the
 * web; retrying does not help these. Copy approved by PO (Q488).
 */
export const PLAYER_ERROR_TEXT: Readonly<Record<number, string>> = {
  2: 'Video này có thông tin không hợp lệ nên không phát được. Hán Lộ sẽ sửa sớm.',
  5: 'Trình phát không phát được video này trên thiết bị của bạn. Hãy mở trên YouTube.',
  100: 'Video này đã bị gỡ hoặc chuyển sang riêng tư trên YouTube.',
  101: BLOCKED,
  150: BLOCKED,
};

/**
 * The identity YouTube asks a WebView player for: a Referer of `https://<app ID>` set through the `baseUrl` of a
 * local page (RMF "Referer format"), the same value as the player's `origin`. The store ID of this build.
 */
function appOrigin(): string {
  const config = Constants.expoConfig;
  const id = (Platform.OS === 'ios' ? config?.ios?.bundleIdentifier : config?.android?.package)?.toLowerCase() ?? '';
  return `https://${/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(id) ? id : 'vn.hanlo.app'}`;
}
export const PLAYER_ORIGIN = appOrigin();

/** The page, or null for an id that is not one of YouTube's: nothing unchecked is written into it. */
export function playerHtml(videoId: string): string | null {
  if (!isVideoId(videoId)) return null;
  const values = JSON.stringify({ videoId, origin: PLAYER_ORIGIN, host: EMBED_ORIGIN }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#player{width:100%;height:100%}</style></head>
<body><div id="player"></div><script>
var V = ${values}, player = null, timer = null;
function send(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
function tick() { if (player) send({ type: 'time', ms: Math.max(0, Math.round(player.getCurrentTime() * 1000)) }); }
window.onYouTubeIframeAPIReady = function () {
  player = new YT.Player('player', {
    host: V.host, videoId: V.videoId, width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, controls: 1, cc_load_policy: 0, iv_load_policy: 3, hl: 'vi', origin: V.origin },
    events: {
      // shortcut: unloadModule('captions') is not in the IFrame API reference (cc_load_policy only forces captions on; onApiChange only says a module such as captions was loaded); if YouTube drops it, the viewer's caption setting shows again
      onReady: function () { send({ type: 'ready', rates: player.getAvailablePlaybackRates() }); try { player.unloadModule && player.unloadModule('captions'); } catch (e) {} },
      // Captions can load after ready (the video starting, the CC button). getOptions() lists them only while loaded, so the unload's own onApiChange stops here.
      onApiChange: function () { try { if (player.getOptions().indexOf('captions') >= 0) player.unloadModule('captions'); } catch (e) {} },
      onStateChange: function (e) {
        var playing = e.data === 1;
        clearInterval(timer);
        timer = playing ? setInterval(tick, 200) : null;
        tick();
        send({ type: 'state', playing: playing });
      },
      onPlaybackRateChange: function (e) { send({ type: 'rate', rate: e.data }); },
      onError: function (e) { send({ type: 'error', code: e.data }); }
    }
  });
};
window.hsk = {
  play: function () { if (player) player.playVideo(); },
  pause: function () { if (player) player.pauseVideo(); },
  seek: function (ms) { if (player) { player.seekTo(ms / 1000, true); tick(); } },
  rate: function (rate) { if (player) player.setPlaybackRate(rate); }
};
var api = document.createElement('script');
api.src = 'https://www.youtube.com/iframe_api';
api.onerror = function () { send({ type: 'error', code: ${API_LOAD_FAILED} }); };
document.head.appendChild(api);
</script></body></html>`;
}

const ms = z.number().int().nonnegative();
const message = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready'), rates: z.array(z.number().positive()).max(20) }),
  z.strictObject({ type: z.literal('state'), playing: z.boolean() }),
  z.strictObject({ type: z.literal('time'), ms }),
  z.strictObject({ type: z.literal('rate'), rate: z.number().positive() }),
  z.strictObject({ type: z.literal('error'), code: z.number().int() }),
]);
export type PlayerMessage = z.infer<typeof message>;

/** What the page said, or null for anything else (not JSON, unknown type, extra or wrong keys). */
export function parsePlayerMessage(data: string): PlayerMessage | null {
  if (data.length > 2000) return null;
  try {
    const parsed = message.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A command for `injectJavaScript`: finite numbers only, written as JSON. */
export function playerCommand(command: 'play' | 'pause' | 'seek' | 'rate', value = 0): string {
  if (!Number.isFinite(value)) return 'true;';
  return `window.hsk && window.hsk.${command}(${JSON.stringify(value)}); true;`;
}

const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'youtu.be']);

/** The link for "Mở trên YouTube", or null: https on a YouTube host, carrying a valid video id. */
export function youtubeLink(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !YOUTUBE_HOSTS.has(parsed.hostname) || parsed.username || parsed.password || parsed.port) return null;
  const id = parsed.hostname === 'youtu.be' ? parsed.pathname.slice(1) : parsed.pathname === '/watch' ? parsed.searchParams.get('v') : null;
  return id && isVideoId(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}
export const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

/** The line shown at `ms`: the last one started, so a gap keeps the previous line (Q473); -1 before the first. */
export function lineAt(lines: readonly { startMs: number }[], ms: number): number {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].startMs <= ms) {
      found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  return found;
}

/** One piece of a subtitle line with its estimated share of the line's time (Q572). */
export type TimedToken = {
  text: string;
  startMs: number;
  endMs: number;
  /** False for punctuation and spaces: they take no time. */
  isWord: boolean;
};

const HAN = /\p{Script=Han}/u;
const ALNUM = /[\p{L}\p{N}]/u;

/**
 * Q572 (as on the web): the API times whole lines only, so the line's time is shared out by weight. Hanzi are matched
 * longest-first against the video's words (else one by one); a run of digits or Latin letters weighs one hanzi;
 * punctuation and spaces weigh nothing.
 */
export function splitLineTimed(line: { startMs: number; endMs: number; hanzi: string }, words: readonly string[]): TimedToken[] {
  const chars = [...line.hanzi];
  const vocabulary = words
    .map((word) => [...word])
    .filter((word) => word.length > 0)
    .sort((a, b) => b.length - a.length);
  const pieces: { text: string; weight: number }[] = [];
  for (let at = 0; at < chars.length; ) {
    const char = chars[at];
    let length = 1;
    let weight = 1;
    if (HAN.test(char)) {
      const word = vocabulary.find((candidate) => candidate.every((part, offset) => chars[at + offset] === part));
      if (word) length = weight = word.length;
    } else {
      const alnum = ALNUM.test(char);
      const same = (next: string) => !HAN.test(next) && ALNUM.test(next) === alnum;
      while (at + length < chars.length && same(chars[at + length])) length += 1;
      if (!alnum) weight = 0;
    }
    pieces.push({ text: chars.slice(at, at + length).join(''), weight });
    at += length;
  }
  const total = pieces.reduce((sum, piece) => sum + piece.weight, 0);
  const span = Math.max(0, line.endMs - line.startMs);
  const at = (done: number) => line.startMs + (total > 0 ? Math.round((span * done) / total) : 0);
  let done = 0;
  return pieces.map((piece) => {
    const startMs = at(done);
    done += piece.weight;
    return { text: piece.text, startMs, endMs: at(done), isWord: piece.weight > 0 };
  });
}

/** Karaoke state of a token at `ms`; none outside the line (the line kept in a gap is not being read). */
export function tokenStateAt(token: TimedToken, line: { startMs: number; endMs: number }, ms: number): 'past' | 'now' | 'next' | undefined {
  if (ms < line.startMs || ms >= line.endMs) return undefined;
  if (ms >= token.endMs) return 'past';
  return ms >= token.startMs ? 'now' : 'next';
}

/** Q573 "Câu đang phát" (as on the web): the video's words read in the line, in order and once each, by the Q572 split. */
export function sentenceWords<Word extends { hanzi: string }>(line: { startMs: number; endMs: number; hanzi: string }, words: readonly Word[]): Word[] {
  const byHanzi = new Map(words.map((word) => [word.hanzi, word]));
  const found = splitLineTimed(line, [...byHanzi.keys()]).flatMap((token) => {
    const word = token.isWord ? byHanzi.get(token.text) : undefined;
    return word ? [word] : [];
  });
  return [...new Set(found)];
}

/** Q574 (as on the web): after the learner scrolls the lines box, it is not moved for them for this long. */
export const USER_SCROLL_HOLD_MS = 4000;

/** Q574: the box scroll that puts a line in its middle, clamped to what the box can scroll. */
export function centerScrollTop(box: { itemTop: number; itemHeight: number; viewHeight: number; contentHeight: number }): number {
  const max = Math.max(0, box.contentHeight - box.viewHeight);
  const top = box.itemTop + box.itemHeight / 2 - box.viewHeight / 2;
  return Math.round(Math.min(max, Math.max(0, top)));
}

/** Q574: whether the learner scrolled the lines box too recently for it to follow the video. */
export const recentlyScrolled = (lastUserScrollMs: number, nowMs: number) => nowMs - lastUserScrollMs < USER_SCROLL_HOLD_MS;
