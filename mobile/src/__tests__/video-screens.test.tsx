/** Video list and player (M3.8b C4; mockups mobile/videos.html, video-player.html; Q472, Q473, Q436). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus, Linking, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import VideoListScreen from '../app/videos/index';
import VideoScreen from '../app/videos/[id]';
import { NetworkError, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { player } from '../theme/tokens';
import { STATE_TEXT } from '../ui/screen-state';

/** Focus as expo-router runs it: the effect on focus, its cleanup on blur; `blur()` / `focus()` move the screen. */
const mockFocus = new Set<{ blur: () => void; focus: () => void }>();
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: jest.fn(() => ({ id: '7' })),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      let cleanup = effect();
      const entry = {
        blur: () => {
          cleanup?.();
          cleanup = undefined;
        },
        focus: () => {
          cleanup = effect();
        },
      };
      mockFocus.add(entry);
      return () => {
        mockFocus.delete(entry);
        cleanup?.();
      };
    }, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { ios: { bundleIdentifier: 'vn.hanlo.app' }, android: { package: 'vn.hanlo.app' } } } }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
jest.mock('../audio/practice-recorder', () => {
  const actual = jest.requireActual<typeof import('../audio/practice-recorder')>('../audio/practice-recorder');
  return { ...actual, usePracticeRecorder: jest.fn(actual.usePracticeRecorder) };
});
/** The native WebView: its props are kept for the test, `injectJavaScript` is recorded. */
type WebViewProps = {
  source: { html: string; baseUrl: string };
  originWhitelist: string[];
  onMessage: (event: { nativeEvent: { data: string; url?: string } }) => void;
  onShouldStartLoadWithRequest: (request: { url: string; isTopFrame?: boolean; navigationType?: string }) => boolean;
  onNavigationStateChange?: (event: { url: string }) => void;
  onLoadStart?: (event: { nativeEvent: { url: string } }) => void;
  onOpenWindow?: unknown;
  onError: () => void;
  onHttpError: () => void;
  onContentProcessDidTerminate: () => void;
  onRenderProcessGone: () => void;
};
const mockWebView: { props: WebViewProps | null; inject: jest.Mock } = { props: null, inject: jest.fn() };
jest.mock('react-native-webview', () => {
  const { createElement, forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const WebView = forwardRef<{ injectJavaScript: jest.Mock }, WebViewProps>((props, ref) => {
    useImperativeHandle(ref, () => ({ injectJavaScript: mockWebView.inject }));
    mockWebView.props = props;
    return createElement('WebView', { testID: 'video-webview' });
  });
  return { __esModule: true, WebView, default: WebView };
});
const { router } = jest.requireMock<{ router: { navigate: jest.Mock } }>('expo-router');
const { usePracticeRecorder } = jest.requireMock<{ usePracticeRecorder: jest.Mock }>('../audio/practice-recorder');

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown, extra: object = {}) => new Response(JSON.stringify({ success: true, data, meta: { ...meta, ...extra } }));
const levels = [
  { id: 1, code: 'HSK1', name: 'HSK 1', orderIndex: 1, minBand: 1, maxBand: 1 },
  { id: 2, code: 'HSK2', name: 'HSK 2', orderIndex: 2, minBand: 2, maxBand: 2 },
  { id: 7, code: 'HSK7_9', name: 'HSK 7–9', orderIndex: 7, minBand: 7, maxBand: 9 },
];
const video = {
  id: 7,
  title: '你好 — Chào hỏi cơ bản',
  channel: 'Hán Lộ Daily',
  description: null,
  youtubeVideoId: 'dQw4w9WgXcQ',
  level: { id: 1, code: 'HSK1', name: 'HSK 1' },
  lineCount: 3,
  subtitleDurationMs: 402_000,
};
const detail = {
  ...video,
  lines: [
    { startMs: 1000, endMs: 2000, hanzi: '你好！', pinyin: 'Nǐ hǎo!', meaningVi: 'Xin chào!' },
    { startMs: 3000, endMs: 4500, hanzi: '我是老师。', pinyin: 'Wǒ shì lǎoshī.', meaningVi: 'Tôi là giáo viên.' },
    { startMs: 5000, endMs: 6000, hanzi: '再见。', pinyin: null, meaningVi: null },
  ],
  words: [
    { hanzi: '你好', wordId: 5, levelCode: 'HSK1', pinyin: 'nǐ hǎo', meaningVi: 'xin chào', occurrences: 1, saved: false },
    { hanzi: '老师', wordId: 6, levelCode: 'HSK2', pinyin: 'lǎoshī', meaningVi: 'giáo viên', occurrences: 1, saved: true },
    { hanzi: '再见呀', wordId: null, levelCode: null, pinyin: null, meaningVi: null, occurrences: 1, saved: false },
  ],
};

type Call = { method: string; path: string; init?: RequestInit };
let calls: Call[] = [];
let reply: (call: Call) => Response | Promise<Response>;
let offline = false;
const routes = (call: Call): Response => {
  if (call.path === '/learning/levels') return ok(levels);
  if (call.path.startsWith('/learning/videos?')) {
    const items = call.path.includes('levelId=2') ? [] : [video];
    return ok(items, { pagination: { page: 1, limit: 100, total: items.length, totalPages: 1 } });
  }
  if (call.path === '/learning/videos/7') return ok(detail);
  if (call.path.endsWith('/save')) {
    return call.method === 'POST'
      ? new Response(JSON.stringify({ success: true, data: { wordId: 5, saved: true, eventId: null, occurredAt: null }, meta }), { status: 201 })
      : ok({ wordId: 6, saved: false });
  }
  return new Response(JSON.stringify({ success: false, error: { code: 'NOT_FOUND', message: 'x' }, meta }), { status: 404 });
};
const session: AuthSession = {
  getStatus: () => 'signed-in',
  subscribe: () => () => undefined,
  restore: jest.fn(),
  login: jest.fn(),
  register: jest.fn(),
  logout: jest.fn(),
  request: async (path: string, init?: RequestInit) => {
    const call = { method: init?.method ?? 'GET', path, init };
    calls.push(call);
    if (offline) throw new NetworkError();
    return reply(call);
  },
};
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => {
  calls = [];
  reply = routes;
  offline = false;
  mockWebView.props = null;
  jest.clearAllMocks();
});

const settle = () => act(async () => undefined);
const blur = async () => {
  await act(async () => mockFocus.forEach((entry) => entry.blur()));
  await settle();
};
const focus = async () => {
  await act(async () => mockFocus.forEach((entry) => entry.focus()));
  await settle();
};
async function show(Screen: ComponentType) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}
const press = async (name: string | RegExp, role: 'button' | 'radio' = 'button') => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await settle();
};

describe('the video list', () => {
  it('has a chip for every public level and "Tất cả", the count, and a card with a Chinese tile and no view count', async () => {
    await show(VideoListScreen);
    const chips = screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel);
    expect(chips).toEqual(['Tất cả', 'HSK 1', 'HSK 2', 'HSK 7–9']);
    expect(screen.getByRole('radio', { name: 'Tất cả' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText('1 video')).toBeTruthy();
    expect(screen.getByText('你好')).toBeTruthy();
    expect(screen.getByText('06:42')).toBeTruthy();
    expect(screen.queryByText(/lượt xem/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tìm video' })).toBeNull();
    expect(calls.map((call) => call.path)).toEqual(['/learning/levels', '/learning/videos?page=1&limit=100']);
  });

  it('opens a video from its card', async () => {
    await show(VideoListScreen);
    await press('你好 — Chào hỏi cơ bản, HSK 1, thời lượng 06:42, Hán Lộ Daily');
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/videos/[id]', params: { id: '7' } });
  });

  it('filters by level, and a level without videos says so with "Xem tất cả video"', async () => {
    await show(VideoListScreen);
    await press('HSK 2', 'radio');
    expect(calls.at(-1)?.path).toBe('/learning/videos?page=1&limit=100&levelId=2');
    expect(screen.getByText('Chưa có video ở cấp này')).toBeTruthy();
    await press('Xem tất cả video');
    expect(calls.at(-1)?.path).toBe('/learning/videos?page=1&limit=100');
    expect(screen.getByText('1 video')).toBeTruthy();
  });

  it.each([
    ['offline', STATE_TEXT.offline],
    ['error', STATE_TEXT.error],
  ])('shows the shared %s state with "Thử lại" (Q436)', async (kind, text) => {
    if (kind === 'offline') offline = true;
    else reply = () => new Response('{}', { status: 500 });
    await show(VideoListScreen);
    expect(screen.getByText(text)).toBeTruthy();
    offline = false;
    reply = routes;
    await press('Thử lại');
    expect(screen.getByText('1 video')).toBeTruthy();
  });
});

describe('the video player', () => {
  // The jest AppState returns no subscription: each player test gets one, removed again after the test.
  const listeners = new Set<(state: AppStateStatus) => void>();
  let appState: jest.SpyInstance | null = null;
  let reduceMotion: jest.SpyInstance | null = null;
  beforeEach(() => {
    // jest-expo's AccessibilityInfo answers nothing; the lines box asks it (Q574).
    reduceMotion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    listeners.clear();
    appState = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  });
  afterEach(() => {
    appState?.mockRestore();
    reduceMotion?.mockRestore();
  });
  const start = async () => {
    await show(VideoScreen);
    await press('Phát video');
  };
  const say = async (data: object | string, url = 'https://vn.hanlo.app/') => {
    await act(async () => mockWebView.props!.onMessage({ nativeEvent: { data: typeof data === 'string' ? data : JSON.stringify(data), url } }));
    await settle();
  };
  const injected = () => mockWebView.inject.mock.calls.map(([script]) => script);

  it('has "Báo lỗi nội dung" for this video (Q519)', async () => {
    await show(VideoScreen);
    await press('Báo lỗi nội dung');
    expect(within(screen.getByTestId('report-dialog')).getByText(detail.title)).toBeTruthy();
    // The dialog is inside the page: with the keyboard open, the first tap on its buttons must reach them.
    expect(screen.getByTestId('video-body').props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('asks Google for nothing before "Phát video"; then runs the checked page at the app origin', async () => {
    await show(VideoScreen);
    expect(screen.queryByTestId('video-webview')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu video' })).toBeNull();
    await press('Phát video');
    const props = mockWebView.props!;
    const all: Record<string, unknown> = props;
    expect(props.source.baseUrl).toBe('https://vn.hanlo.app');
    expect(props.source.html).toContain('"videoId":"dQw4w9WgXcQ"');
    // ['*'] (TL, M3.8b C4): the library opens nothing itself, so the guard below must always be there.
    expect(props.originWhitelist).toEqual(['*']);
    expect(typeof props.onShouldStartLoadWithRequest).toBe('function');
    expect(all.setSupportMultipleWindows).toBe(false);
    expect(all.javaScriptCanOpenWindowsAutomatically).toBe(false);
    expect(all.mixedContentMode).toBe('never');
    expect(all.onOpenWindow).toBeUndefined();
    for (const key of ['allowFileAccess', 'allowFileAccessFromFileURLs', 'allowUniversalAccessFromFileURLs', 'allowingReadAccessToURL']) {
      expect(all[key]).toBeUndefined();
    }
  });

  it('lets every navigation through decideWebViewNavigation and opens only the rebuilt YouTube link', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    await start();
    const guard = mockWebView.props!.onShouldStartLoadWithRequest;
    expect(guard({ url: 'https://vn.hanlo.app.evil.example/', isTopFrame: true })).toBe(false);
    expect(guard({ url: 'https://googleads.g.doubleclick.net/pagead/x', isTopFrame: false })).toBe(false);
    expect(guard({ url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', isTopFrame: false })).toBe(true);
    expect(guard({ url: 'https://vn.hanlo.app/', isTopFrame: true })).toBe(true);
    expect(openURL).not.toHaveBeenCalled();
    // The logo tap: blocked in the WebView, opened outside from the rebuilt URL only.
    expect(guard({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=emb_logo&x=<y>', isTopFrame: true, navigationType: 'click' })).toBe(false);
    expect(openURL.mock.calls).toEqual([['https://www.youtube.com/watch?v=dQw4w9WgXcQ']]);
  });

  it('opens a YouTube link reported as `other` only right after the learner touched the player', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await start();
    const guard = mockWebView.props!.onShouldStartLoadWithRequest;
    // What iOS sends for the logo (measured on the Simulator): top frame, navigationType "other".
    const logo = { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', isTopFrame: true, navigationType: 'other' };
    expect(guard(logo)).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
    fireEvent(screen.getByTestId('video-stage'), 'touchStart');
    now.mockReturnValue(1_000_800);
    expect(guard(logo)).toBe(false);
    expect(openURL.mock.calls).toEqual([['https://www.youtube.com/watch?v=dQw4w9WgXcQ']]);
    now.mockReturnValue(1_003_000);
    expect(guard(logo)).toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('shows the line at the player time, keeps it in a gap, and highlights the chosen line', async () => {
    await start();
    await say({ type: 'time', ms: 1500 });
    expect(screen.getByTestId('subtitle')).toHaveTextContent('你好！Nǐ hǎo!Xin chào!');
    await say({ type: 'time', ms: 2500 });
    expect(screen.getByTestId('subtitle')).toHaveTextContent('你好！Nǐ hǎo!Xin chào!');
    await say({ type: 'time', ms: 3100 });
    expect(screen.getByTestId('subtitle')).toHaveTextContent('我是老师。Wǒ shì lǎoshī.Tôi là giáo viên.');
    const opacity = (text: string) => StyleSheet.flatten(within(screen.getByTestId('subtitle')).getByText(text).props.style).opacity;
    expect(screen.getByRole('radio', { name: 'Hán' }).props.accessibilityState).toMatchObject({ checked: true });
    expect([opacity('我是老师。'), opacity('Wǒ shì lǎoshī.')]).toEqual([undefined, 0.55]);
    await press('Pinyin', 'radio');
    expect(screen.getByRole('radio', { name: 'Pinyin' }).props.accessibilityState).toMatchObject({ checked: true });
    expect([opacity('我是老师。'), opacity('Wǒ shì lǎoshī.')]).toEqual([0.55, undefined]);
  });

  it('highlights the word being read in the hanzi line, with the same text for the screen reader (Q572)', async () => {
    await start();
    const subtitle = () => screen.getByTestId('subtitle');
    const color = (text: string) => StyleSheet.flatten(within(subtitle()).getByText(text).props.style)?.color;
    const hanzi = () => within(subtitle()).getByText('我是老师。');
    // 我是老师。 over 3000–4500 ms, 老师 a word of the video: 我 3000–3375, 是 3375–3750, 老师 3750–4500, 。 no time.
    await say({ type: 'time', ms: 3100 });
    expect([color('我'), color('是'), color('老师'), color('。')]).toEqual([player.textNow, player.textNext, player.textNext, player.textNext]);
    expect(subtitle().props.accessibilityLiveRegion).toBeUndefined();
    await say({ type: 'time', ms: 3800 });
    expect([color('我'), color('是'), color('老师'), color('。')]).toEqual([undefined, undefined, player.textNow, player.textNext]);
    expect(hanzi()).toHaveTextContent('我是老师。', { exact: true });
    // In the gap the line stays without a highlight; a dimmed hanzi line (Pinyin chosen) gets none either.
    await say({ type: 'time', ms: 4600 });
    expect([color('我'), color('老师')]).toEqual([undefined, undefined]);
    await say({ type: 'time', ms: 3800 });
    await press('Pinyin', 'radio');
    expect(within(subtitle()).queryByText('老师')).toBeNull();
    expect(hanzi()).toHaveTextContent('我是老师。', { exact: true });
  });

    it('switches the words between the whole video and the line being played, with the level chips and the count (Q573)', async () => {
    await start();
    // The word rows by their save buttons (the hanzi is also in the subtitle); 再见呀 has none.
    const listed = () => [['你好', 'Lưu 你好 để ôn'], ['老师', 'Đã lưu 老师']].filter(([, name]) => screen.queryByRole('button', { name })).map(([hanzi]) => hanzi);
    const mode = (name: string) => screen.getByRole('radio', { name });
    expect(mode('Cả video').props.accessibilityState).toMatchObject({ checked: true });
    expect(listed()).toEqual(['你好', '老师']);
    expect(screen.getByText('3 từ')).toBeTruthy();
    await act(async () => void fireEvent.press(mode('Câu đang phát')));
    expect(mode('Câu đang phát').props.accessibilityState).toMatchObject({ checked: true });
    expect(listed()).toEqual([]);
    expect(screen.getByText('Chưa phát tới câu nào')).toBeTruthy();
    expect(screen.getByText('0 từ')).toBeTruthy();
    await say({ type: 'time', ms: 1500 });
    expect(listed()).toEqual(['你好']);
    expect(screen.getByText('1 từ')).toBeTruthy();
    // In the gap after a line, its words stay.
    await say({ type: 'time', ms: 2500 });
    expect(listed()).toEqual(['你好']);
    await say({ type: 'time', ms: 3100 });
    expect(listed()).toEqual(['老师']);
    await press('HSK 1', 'radio');
    expect(screen.getByText('Không có từ ở cấp này')).toBeTruthy();
    await press('HSK 2', 'radio');
    expect(listed()).toEqual(['老师']);
    await press('Tất cả', 'radio');
    await say({ type: 'time', ms: 5100 });
    expect(screen.getByText('Câu này không có từ trong danh sách')).toBeTruthy();
    await act(async () => void fireEvent.press(mode('Cả video')));
    expect(listed()).toEqual(['你好', '老师']);
    expect(screen.getByText('3 từ')).toBeTruthy();
  });

    describe('the lines box (Q574)', () => {
    const spies: jest.SpyInstance[] = [];
    const lay = async (reduced: boolean) => {
      reduceMotion?.mockResolvedValue(reduced);
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
      spies.push(scrollTo);
      await start();
      const box = screen.getByTestId('video-lines');
      expect(box.props.nestedScrollEnabled).toBe(true);
      // No layout in jest: the box, its content and the second line get their geometry.
      await act(async () => void fireEvent(box, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 300 } } }));
      await act(async () => void fireEvent(box, 'contentSizeChange', 360, 2000));
      await act(async () => void fireEvent(screen.getByTestId('video-line-1'), 'layout', { nativeEvent: { layout: { x: 0, y: 500, width: 360, height: 40 } } }));
      return { box, scrollTo };
    };
    // Fake timers move Date.now forward only, as React's scheduler needs.
    beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }));
    afterEach(() => {
      jest.useRealTimers();
      spies.splice(0).forEach((spy) => spy.mockRestore());
    });

    it('scrolls only the lines box to centre the line being played, unless the learner just scrolled it', async () => {
      const { box, scrollTo } = await lay(false);
      await say({ type: 'time', ms: 3100 });
      expect(scrollTo.mock.calls).toEqual([[{ y: 370, animated: true }]]);
      // The learner drags the box: the next lines do not move it for 4 s.
      await act(async () => void fireEvent(box, 'scrollBeginDrag'));
      await say({ type: 'time', ms: 1500 });
      await say({ type: 'time', ms: 3100 });
      expect(scrollTo).toHaveBeenCalledTimes(1);
      await act(async () => void jest.advanceTimersByTime(4000));
      await say({ type: 'time', ms: 1500 });
      await say({ type: 'time', ms: 3100 });
      expect(scrollTo.mock.calls.at(-1)).toEqual([{ y: 370, animated: true }]);
    });

    it('jumps instead of sliding when the phone reduces motion', async () => {
      const { scrollTo } = await lay(true);
      await say({ type: 'time', ms: 3100 });
      expect(scrollTo.mock.calls.at(-1)).toEqual([{ y: 370, animated: false }]);
    });
  });

    it('drops a message that does not match the schema', async () => {
    await start();
    await say({ type: 'error', code: 150, url: 'https://evil.example' });
    await say({ type: 'time', ms: '1500' });
    await say('not json');
    expect(screen.queryByText('Chủ video không cho phát video này bên ngoài YouTube.')).toBeNull();
    expect(screen.getByTestId('subtitle')).not.toHaveTextContent(/你好！/);
  });

  it.each([
    ['another host', 'https://evil.example/'],
    ['a look-alike of the app origin', 'https://vn.hanlo.app.evil.example/'],
    ['the embed frame', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['a page with an empty URL', ''],
  ])('drops a message from %s', async (_name, url) => {
    await start();
    await say({ type: 'error', code: 150 }, url);
    await say({ type: 'time', ms: 1500 }, url);
    expect(screen.queryByText('Chủ video không cho phát video này bên ngoài YouTube.')).toBeNull();
    expect(screen.getByTestId('subtitle')).not.toHaveTextContent(/你好！/);
  });

  it.each([
    ['ios', 'https://vn.hanlo.app'],
    ['android', 'https://vn.hanlo.app'],
    // Legacy Android reports the page as about:blank (loadDataWithBaseURL without a history URL).
    ['android', 'about:blank'],
  ] as const)('takes a message from the player page on %s at %s', async (os, url) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    await start();
    await say({ type: 'time', ms: 1500 }, url);
    expect(screen.getByTestId('subtitle')).toHaveTextContent(/^你好！/);
    platform.restore();
  });

  it('drops a message from an about:blank frame on iOS (any frame can post there)', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    await start();
    await say({ type: 'time', ms: 1500 }, 'about:blank');
    expect(screen.getByTestId('subtitle')).not.toHaveTextContent(/你好！/);
    platform.restore();
  });

  describe('the main frame leaving the player page (a navigation Android let through after its 250 ms)', () => {
    const FAILED = 'Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.';
    const goes = async (via: 'onNavigationStateChange' | 'onLoadStart', url: string) => {
      const props = mockWebView.props!;
      await act(async () => (via === 'onLoadStart' ? props.onLoadStart?.({ nativeEvent: { url } }) : props.onNavigationStateChange?.({ url })));
      await settle();
    };
    it.each([
      ['onNavigationStateChange', 'https://evil.example/', true],
      ['onNavigationStateChange', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', true],
      ['onNavigationStateChange', 'https://vn.hanlo.app.evil.example/', true],
      ['onNavigationStateChange', 'https://vn.hanlo.app/', false],
      ['onNavigationStateChange', 'about:blank', false],
      ['onLoadStart', 'https://evil.example/', true],
      ['onLoadStart', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', true],
      ['onLoadStart', 'https://vn.hanlo.app/', false],
      ['onLoadStart', 'about:blank', false],
    ] as const)('%s to %s fails the player: %s', async (via, url, fails) => {
      await start();
      await goes(via, url);
      expect(screen.queryByText(FAILED) !== null).toBe(fails);
      expect(screen.queryByTestId('video-webview') === null).toBe(fails);
    });
  });

  // A1: the first load as measured on the Android emulator (API 37, react-native-webview 14.0.1, 11/12/2026):
  // the page reports the baseUrl with a slash and title about:blank, messages come from the baseUrl without one.
  it('keeps the player through the first load exactly as Android reports it', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    await start();
    const props = mockWebView.props!;
    const loading = { url: 'https://vn.hanlo.app/', title: 'about:blank', canGoBack: false, canGoForward: false, loading: true };
    const loaded = { ...loading, loading: false };
    await act(async () => props.onLoadStart?.({ nativeEvent: loading }));
    await act(async () => props.onNavigationStateChange?.(loading));
    await say({ type: 'ready', rates: [0.75, 1, 1.25] }, 'https://vn.hanlo.app');
    await act(async () => props.onNavigationStateChange?.(loaded));
    await settle();
    expect(screen.queryByText(/Không tải được trình phát/)).toBeNull();
    expect(screen.getByRole('radio', { name: '1,25×' }).props.accessibilityState.disabled).toBe(false);
    platform.restore();
  });

  it('shows the embed refusal (101/150) with a checked "Mở trên YouTube"', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    await start();
    await say({ type: 'error', code: 150 });
    expect(screen.getByText('Chủ video không cho phát video này bên ngoài YouTube.')).toBeTruthy();
    await press('Mở trên YouTube');
    expect(openURL).toHaveBeenCalledWith('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  // Q483, copy approved by PO (Q488), the same sentences as the web.
  it.each([
    [2, 'Video này có thông tin không hợp lệ nên không phát được. Hán Lộ sẽ sửa sớm.'],
    [5, 'Trình phát không phát được video này trên thiết bị của bạn. Hãy mở trên YouTube.'],
    [100, 'Video này đã bị gỡ hoặc chuyển sang riêng tư trên YouTube.'],
    [101, 'Chủ video không cho phát video này bên ngoài YouTube.'],
    [150, 'Chủ video không cho phát video này bên ngoài YouTube.'],
  ])('says what YouTube error %i means, with "Mở trên YouTube" and no "Thử lại"', async (code, text) => {
    await start();
    await say({ type: 'error', code });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(/Kiểm tra kết nối mạng/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Mở trên YouTube' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it.each([153, -1])('keeps the network sentence and "Thử lại" for error %i', async (code) => {
    await start();
    await say({ type: 'error', code });
    expect(screen.getByText('Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });

  it.each(['onError', 'onHttpError', 'onContentProcessDidTerminate', 'onRenderProcessGone'] as const)(
    'leaves the black stage for the failed state with "Thử lại" on %s',
    async (event) => {
      await start();
      await act(async () => mockWebView.props![event]());
      await settle();
      expect(screen.queryByTestId('video-webview')).toBeNull();
      expect(screen.getByText('Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
      await press('Thử lại');
      expect(screen.getByTestId('video-webview')).toBeTruthy();
    },
  );

  describe('waiting for the player', () => {
    beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }));
    afterEach(() => jest.useRealTimers());
    const wait = async (ms: number) => {
      await act(async () => void jest.advanceTimersByTime(ms));
      await settle();
    };

    it('fails when no "ready" comes within 15 s, and "Thử lại" waits again', async () => {
      await start();
      await wait(14_999);
      expect(screen.getByTestId('video-webview')).toBeTruthy();
      await wait(1);
      expect(screen.getByText('Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
      await press('Thử lại');
      await wait(14_999);
      expect(screen.getByTestId('video-webview')).toBeTruthy();
      await wait(1);
      expect(screen.queryByTestId('video-webview')).toBeNull();
    });

    it('does not fail once the player said "ready" in time', async () => {
      await start();
      await wait(10_000);
      await say({ type: 'ready', rates: [1] });
      await wait(60_000);
      expect(screen.getByTestId('video-webview')).toBeTruthy();
      expect(screen.queryByText('Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.')).toBeNull();
    });
  });

  it('seeks to a tapped line, loops the current line, and changes speed only to a rate the video has', async () => {
    await start();
    await say({ type: 'ready', rates: [0.75, 1] });
    expect(screen.getByRole('radio', { name: '1,25×' }).props.accessibilityState).toMatchObject({ disabled: true });
    await press('0,75×', 'radio');
    expect(injected()).toContain('window.hsk && window.hsk.rate(0.75); true;');
    await say({ type: 'rate', rate: 0.75 });
    expect(screen.getByText('Tốc độ 0,75×')).toBeTruthy();

    await press(/^Phát từ câu 2/);
    expect(injected()).toContain('window.hsk && window.hsk.seek(3000); true;');

    await say({ type: 'time', ms: 1200 });
    await press('Lặp câu');
    mockWebView.inject.mockClear();
    await say({ type: 'time', ms: 2100 });
    expect(injected()).toEqual(['window.hsk && window.hsk.seek(1000); true;']);
  });

  it('keeps the speeds off until the player is ready, and "Thử lại" after a failure starts again at 1×', async () => {
    const speed = (name: string) => screen.getByRole('radio', { name }).props.accessibilityState;
    await start();
    await say({ type: 'ready', rates: [0.75, 1, 1.25] });
    await press('1,25×', 'radio');
    await say({ type: 'rate', rate: 1.25 });
    expect(speed('1,25×')).toEqual({ checked: true, disabled: false });
    await act(async () => mockWebView.props!.onError());
    await settle();
    // A failure already puts the speed back to 1×, before "Thử lại".
    expect(['0,75×', '1×', '1,25×'].map(speed)).toEqual([
      { checked: false, disabled: true },
      { checked: true, disabled: true },
      { checked: false, disabled: true },
    ]);
    await press('Thử lại');
    expect(['0,75×', '1×', '1,25×'].map(speed)).toEqual([
      { checked: false, disabled: true },
      { checked: true, disabled: true },
      { checked: false, disabled: true },
    ]);
    expect(screen.getByText('Tốc độ 1×')).toBeTruthy();
    await say({ type: 'ready', rates: [0.75, 1, 1.25] });
    expect(speed('1,25×').disabled).toBe(false);
  });

  describe('Lặp câu', () => {
    const loopOnFirstLine = async () => {
      await start();
      await say({ type: 'ready', rates: [1] });
      await say({ type: 'time', ms: 1200 });
      await press('Lặp câu');
      await say({ type: 'time', ms: 1900 });
      mockWebView.inject.mockClear();
    };
    const looping = () => screen.getByRole('button', { name: 'Lặp câu' }).props.accessibilityState.selected;

    it('ends the loop and keeps the place when the learner scrubs from inside the line to past its end + 1 s', async () => {
      await loopOnFirstLine();
      await say({ type: 'time', ms: 3100 });
      expect(injected()).toEqual([]);
      expect(looping()).toBe(false);
      expect(screen.getByTestId('subtitle')).toHaveTextContent(/^我是老师。/);
      await say({ type: 'time', ms: 4600 });
      expect(injected()).toEqual([]);
    });

    it('goes back to the line start when the time runs past the end by less than 1 s', async () => {
      await loopOnFirstLine();
      await say({ type: 'time', ms: 2900 });
      expect(injected()).toEqual(['window.hsk && window.hsk.seek(1000); true;']);
      expect(looping()).toBe(true);
    });

    it('moves the loop to a tapped line', async () => {
      await loopOnFirstLine();
      await press(/^Phát từ câu 3/);
      expect(injected()).toEqual(['window.hsk && window.hsk.seek(5000); true;']);
      await say({ type: 'time', ms: 5100 });
      await say({ type: 'time', ms: 6100 });
      expect(injected().at(-1)).toBe('window.hsk && window.hsk.seek(5000); true;');
      expect(looping()).toBe(true);
    });

    it('keeps Lặp câu on and pressable when the time goes before the first line, so the loop can be turned off', async () => {
      await loopOnFirstLine();
      await say({ type: 'time', ms: 500 });
      expect(screen.getByRole('button', { name: 'Lặp câu' }).props.accessibilityState.disabled).toBe(false);
      await press('Lặp câu');
      expect(looping()).toBe(false);
    });

    it('turns the lines and Lặp câu off when the player fails after being ready', async () => {
      const disabled = (name: string | RegExp) => screen.getByRole('button', { name }).props.accessibilityState.disabled;
      await start();
      await say({ type: 'ready', rates: [1] });
      await say({ type: 'time', ms: 1200 });
      const props: Record<string, unknown> = mockWebView.props!;
      await act(async () => (props.onError as () => void)());
      await settle();
      expect([disabled(/^Phát từ câu 1/), disabled('Lặp câu')]).toEqual([true, true]);
    });

    it('keeps the lines and Lặp câu off until the player is ready, and Lặp câu off until a line is reached', async () => {
      const disabled = (name: string | RegExp) => screen.getByRole('button', { name }).props.accessibilityState.disabled;
      await show(VideoScreen);
      expect([disabled(/^Phát từ câu 1/), disabled('Lặp câu')]).toEqual([true, true]);
      await press('Phát video');
      expect([disabled(/^Phát từ câu 1/), disabled('Lặp câu')]).toEqual([true, true]);
      await press(/^Phát từ câu 2/);
      expect(injected()).toEqual([]);
      await say({ type: 'ready', rates: [1] });
      expect([disabled(/^Phát từ câu 1/), disabled('Lặp câu')]).toEqual([false, true]);
      await say({ type: 'time', ms: 500 });
      expect(disabled('Lặp câu')).toBe(true);
      await say({ type: 'time', ms: 1000 });
      expect(disabled('Lặp câu')).toBe(false);
    });
  });

  it('saves and unsaves a word with POST and DELETE; a word without wordId has hanzi only', async () => {
    await show(VideoScreen);
    expect(screen.getByRole('button', { name: 'Đã lưu 老师' })).toBeTruthy();
    expect(screen.getByText('再见呀')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu 再见呀 để ôn' })).toBeNull();
    await press('Lưu 你好 để ôn');
    const post = calls.at(-1)!;
    expect([post.method, post.path]).toEqual(['POST', '/dictionary/words/5/save']);
    expect((post.init?.headers as Record<string, string>)['Idempotency-Key']).toMatch(/\S/);
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
    await press('Đã lưu 你好');
    expect([calls.at(-1)!.method, calls.at(-1)!.path]).toEqual(['DELETE', '/dictionary/words/5/save']);
  });

  it('filters words by the levels of the video', async () => {
    await show(VideoScreen);
    const chips = screen.getAllByRole('radio', { name: /^(Tất cả|HSK \d)$/ }).map((chip) => chip.props.accessibilityLabel);
    expect(chips).toEqual(['Tất cả', 'HSK 1', 'HSK 2']);
    await press('HSK 2', 'radio');
    expect(screen.queryByRole('button', { name: 'Lưu 你好 để ôn' })).toBeNull();
    expect(screen.queryByText('再见呀')).toBeNull();
    expect(screen.getByText('老师')).toBeTruthy();
  });

  it('keeps a saved word saved after the level filter hides and shows it again', async () => {
    await show(VideoScreen);
    await press('Lưu 你好 để ôn');
    expect(calls.at(-1)!.method).toBe('POST');
    await press('HSK 2', 'radio');
    expect(screen.queryByRole('button', { name: 'Đã lưu 你好' })).toBeNull();
    await press('Tất cả', 'radio');
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
    await press('Đã lưu 你好');
    expect([calls.at(-1)!.method, calls.at(-1)!.path]).toEqual(['DELETE', '/dictionary/words/5/save']);
  });

  it('shows one Word saved on every row that points to it', async () => {
    const twin = { ...detail.words[0], hanzi: '您好' };
    reply = (call) => (call.path === '/learning/videos/7' ? ok({ ...detail, words: [...detail.words, twin] }) : routes(call));
    await show(VideoScreen);
    await press('Lưu 你好 để ôn');
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đã lưu 您好' })).toBeTruthy();
  });

  it('reverts a failed save even when the level filter hid the row meanwhile', async () => {
    let fail: (response: Response) => void = () => undefined;
    reply = (call) => (call.method === 'POST' ? new Promise<Response>((resolve) => (fail = resolve)) : routes(call));
    await show(VideoScreen);
    await press('Lưu 你好 để ôn');
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
    await press('HSK 2', 'radio');
    await act(async () => fail(new Response('{}', { status: 500 })));
    await settle();
    await press('Tất cả', 'radio');
    expect(screen.getByRole('button', { name: 'Lưu 你好 để ôn' })).toBeTruthy();
  });

  it('reads the video again once on return to the screen, not every word, and shows its saved state', async () => {
    await show(VideoScreen);
    await press('Lưu 你好 để ôn');
    await blur();
    // Unsaved on another screen meanwhile; 老师 was saved there.
    reply = (call) =>
      call.path === '/learning/videos/7' ? ok({ ...detail, words: detail.words.map((word) => ({ ...word, saved: word.wordId === 6 })) }) : routes(call);
    calls = [];
    await focus();
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /learning/videos/7']);
    expect(screen.getByRole('button', { name: 'Lưu 你好 để ôn' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đã lưu 老师' })).toBeTruthy();
  });

  it('keeps a save pressed while the re-read on return is on its way (the older GET does not wipe it)', async () => {
    await show(VideoScreen);
    await blur();
    const answers: ((response: Response) => void)[] = [];
    reply = (call) => (call.path === '/learning/videos/7' ? new Promise<Response>((resolve) => answers.push(resolve)) : routes(call));
    await focus();
    await press('Lưu 你好 để ôn');
    expect(calls.some((call) => call.method === 'POST')).toBe(true);
    await act(async () => answers[0](ok(detail)));
    await settle();
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
  });

  it('reads the video again once the save settles when the save dropped the re-read on return (other screens changed words)', async () => {
    await show(VideoScreen);
    await blur();
    const answers: ((response: Response) => void)[] = [];
    let posted: () => void = () => undefined;
    reply = (call) => {
      if (call.path === '/learning/videos/7') return new Promise<Response>((resolve) => answers.push(resolve));
      if (call.method === 'POST') return new Promise<Response>((resolve) => (posted = () => resolve(routes(call))));
      return routes(call);
    };
    await focus();
    await press('Lưu 你好 để ôn');
    expect(answers).toHaveLength(1);
    await act(async () => posted());
    await settle();
    expect(answers).toHaveLength(2);
    expect(calls.at(-1)).toMatchObject({ method: 'GET', path: '/learning/videos/7' });
    // 老师 was unsaved on another screen while the learner was away.
    await act(async () => answers[1](ok({ ...detail, words: detail.words.map((word) => ({ ...word, saved: word.wordId === 5 })) })));
    await settle();
    expect(screen.getByRole('button', { name: 'Đã lưu 你好' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu 老师 để ôn' })).toBeTruthy();
  });

  it('does not read the video again after a save when no re-read was on its way', async () => {
    await show(VideoScreen);
    calls = [];
    await press('Lưu 你好 để ôn');
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(['POST /dictionary/words/5/save']);
  });

  it('gives each word its own save state when the level filter moves rows', async () => {
    await show(VideoScreen);
    // HSK 2 puts 老师 (saved) in the first row, where 你好 (not saved) was.
    await press('HSK 2', 'radio');
    expect(screen.getByRole('button', { name: 'Đã lưu 老师' })).toBeTruthy();
  });

  describe('leaving the screen or the app', () => {
    const appGoes = async (state: AppStateStatus) => {
      await act(async () => listeners.forEach((listener) => listener(state)));
      await settle();
    };

    it.each(['background', 'inactive'] as const)('pauses the video when the app goes %s, and does not play it again on return', async (state) => {
      await start();
      await say({ type: 'ready', rates: [1] });
      mockWebView.inject.mockClear();
      await appGoes(state);
      expect(injected()).toEqual(['window.hsk && window.hsk.pause(0); true;']);
      await appGoes('active');
      expect(injected()).toEqual(['window.hsk && window.hsk.pause(0); true;']);
    });

    it('pauses the video when the screen loses focus, and does not play it again on return', async () => {
      await start();
      await say({ type: 'ready', rates: [1] });
      expect(injected()).toEqual(['window.hsk && window.hsk.play(0); true;']);
      mockWebView.inject.mockClear();
      await blur();
      expect(injected()).toEqual(['window.hsk && window.hsk.pause(0); true;']);
      await focus();
      expect(injected()).toEqual(['window.hsk && window.hsk.pause(0); true;']);
    });

    it('does not start a player that gets ready while the screen is hidden', async () => {
      await start();
      await blur();
      mockWebView.inject.mockClear();
      await say({ type: 'ready', rates: [1] });
      expect(injected()).not.toContain('window.hsk && window.hsk.play(0); true;');
    });
  });

  it('records shadowing for at most 10 s, pausing the video first, and says scoring comes later', async () => {
    await start();
    expect(usePracticeRecorder).toHaveBeenCalledWith(10_000);
    expect(screen.getByText(/chưa chấm điểm phát âm/)).toBeTruthy();
    await press('Shadowing (ghi âm)');
    expect(injected()).toContain('window.hsk && window.hsk.pause(0); true;');
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
  });
});
