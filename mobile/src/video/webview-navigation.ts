/**
 * Every navigation of the video WebView (M3.8b C4, TL): the player runs with `originWhitelist={['*']}`, so
 * react-native-webview never opens a URL by itself and this function decides all of them.
 * - allow: the own page (the `baseUrl` root) and, in a frame only, `about:blank` and `https://www.youtube-nocookie.com/embed/…`;
 * - openExternal: a YouTube watch link in the main frame, rebuilt from its checked id (the YouTube logo tap);
 * - block: everything else (other schemes and hosts, look-alikes, userinfo, ad frames), nothing opened.
 */
export type NavigationDecision = 'allow' | 'block' | { openExternal: string };

type Request = { url: string; isTopFrame?: boolean; navigationType?: string };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const EMBED_HOST = 'www.youtube-nocookie.com';
const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be']);

function videoIdOf(url: URL): string | null {
  const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) : url.pathname === '/watch' ? url.searchParams.get('v') : null;
  return id && VIDEO_ID.test(id) ? id : null;
}

/**
 * A YouTube link opens only on a tap: `navigationType === 'click'`, or `tapped` (the learner touched the player just
 * before). The player opens its logo link by script, which iOS reports as `other` (measured on the Simulator, M3.8b
 * C4); Android never says `click`. A redirect or script with no touch stays blocked.
 * A frame is `isTopFrame === false`, which only iOS sends. Android (react-native-webview 14.0.1) passes on
 * `shouldOverrideUrlLoading` without its `isForMainFrame` (RNCWebViewClient.java): the usual blocking call sends neither
 * `isTopFrame` nor `navigationType`, and its fallback when that call cannot be made (remote JS debugging) sends
 * `isTopFrame: true` and `navigationType: 'other'` for every navigation (TopShouldStartLoadWithRequestEvent.kt, which
 * assumes Android raises none for frames). So on Android a frame and the main frame look the same.
 */
export function decideWebViewNavigation(
  { url, isTopFrame, navigationType }: Request,
  { baseUrl, tapped }: { baseUrl: string; tapped: boolean },
): NavigationDecision {
  if (url === 'about:blank') return isTopFrame === false ? 'allow' : 'block';
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'block';
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return 'block';
  const base = new URL(baseUrl);
  if (parsed.hostname === base.hostname) return parsed.pathname === '/' && !parsed.search && isTopFrame !== false ? 'allow' : 'block';
  if (parsed.hostname === EMBED_HOST) return isTopFrame !== true && parsed.pathname.startsWith('/embed/') ? 'allow' : 'block';
  if (YOUTUBE_HOSTS.has(parsed.hostname) && isTopFrame !== false && (tapped || navigationType === 'click')) {
    const id = videoIdOf(parsed);
    if (id) return { openExternal: `https://www.youtube.com/watch?v=${id}` };
  }
  return 'block';
}

/** The player page itself (`about:blank` or the `baseUrl` host): the only page whose messages and main-frame loads count. */
export function isPlayerPage(url: string, baseUrl: string): boolean {
  if (url === 'about:blank') return true;
  try {
    return new URL(url).hostname === new URL(baseUrl).hostname;
  } catch {
    return false;
  }
}

/**
 * H2: a message counts only from the player page. On iOS every frame can post and an about:blank frame inside the
 * embed reports about:blank, so there it is refused; legacy Android reports the page itself as about:blank.
 */
export function isPlayerMessage(url: string, baseUrl: string, os: string): boolean {
  return url === 'about:blank' ? os === 'android' : isPlayerPage(url, baseUrl);
}
