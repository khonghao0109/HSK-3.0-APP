/** Chi tiết từ (mockups word.html + word-full.html, merged as the web page; Q62–Q70, Q196), M7.7c Pha C. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Linking, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WordScreen from '../app/dictionary/[id]';
import { NetworkError, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { STATE_TEXT } from '../ui/screen-state';
import { media } from '../../test-support/fake-media';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: jest.fn(() => ({ id: '12' })),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      let cleanup = effect();
      const screen = {
        leave: () => {
          cleanup?.();
          cleanup = undefined;
        },
        comeBack: () => {
          cleanup = effect();
        },
      };
      mockFocused.add(screen);
      return () => {
        mockFocused.delete(screen);
        screen.leave();
      };
    }, [effect]),
}));
/** The focus effects of the mounted page, so a test can cover it with another screen and uncover it. */
const mockFocused = new Set<{ leave: () => void; comeBack: () => void }>();
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
// The native modal as iOS has it: a closed one stays, empty, until it reports that it left the screen.
// The preset's mock drops it at once, which is the one thing these tests must not assume.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: ({
      testID,
      visible = true,
      animationType,
      onDismiss,
      children,
    }: {
      testID?: string;
      visible?: boolean;
      animationType?: string;
      onDismiss?: () => void;
      children?: string;
    }) => createElement('Modal', { testID, visible, animationType, onDismiss }, visible ? children : null),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router, useLocalSearchParams } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; back: jest.Mock }; useLocalSearchParams: jest.Mock }>('expo-router');
const clipboard = jest.requireMock<{ setStringAsync: jest.Mock }>('expo-clipboard');

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });

const cedict = { name: 'CC-CEDICT', version: '2026-10', license: 'CC BY-SA 4.0', attribution: 'MDBG' };
const page = {
  id: 12,
  hanzi: '学习',
  traditional: '學習' as string | null,
  pinyin: 'xué xí',
  pinyinTone: 'xue2 xi2',
  example: '旧例句。' as string | null,
  meanings: [
    { order: 1, en: 'to study', vi: 'học tập' as string | null, partOfSpeech: 'verb' as string | null, usage: null, note: null },
    { order: 2, en: 'to research', vi: 'nghiên cứu' as string | null, partOfSpeech: null as string | null, usage: null, note: null },
  ],
  levels: [{ code: 'HSK1', name: 'HSK 1' }],
  sources: [cedict],
  audio: null as null | { mediaId: number; mimeType: string; duration: number },
  examples: [{ hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí.', vi: 'Tôi đang học tiếng Trung.', en: 'I study Chinese.', source: cedict, audio: null }],
  related: [{ id: 31, hanzi: '学生', pinyin: 'xué sheng', pinyinTone: 'xue2 sheng5', meanings: [{ en: 'student', vi: 'học sinh' }], level: 'HSK 1' }],
};
const strokeData = {
  characters: ['学', '习'].map((hanzi) => ({
    hanzi,
    strokeCount: 1,
    strokes: ['M 200 450 L 800 450 L 800 550 Z'],
    medians: [
      [
        [200, 500],
        [800, 500],
      ],
    ],
    sourceCode: 'MMAH',
  })),
  sources: [{ code: 'MMAH', name: 'Make Me a Hanzi', version: '1', license: 'Arphic Public License', attribution: 'Dữ liệu nét chữ thử', referenceUrl: null }],
};

type Call = { method: string; path: string; init?: RequestInit };
let calls: Call[] = [];
let word: typeof page;
let saved = false;
/** Replies for writes; undefined answers success at once. */
let writes: ((call: Call) => Promise<Response>) | undefined;
let strokes: () => Response | Promise<Response>;
let offline = false;
const request = jest.fn(async (path: string, init?: RequestInit) => {
  const call = { method: init?.method ?? 'GET', path, init };
  calls.push(call);
  if (offline) throw new NetworkError();
  if (call.method !== 'GET') {
    if (writes) return writes(call);
    saved = call.method === 'POST';
    return saved ? ok({ wordId: 12, saved: true, eventId: null, occurredAt: null }, 201) : ok({ wordId: 12, saved: false });
  }
  if (path === '/dictionary/words/12/save') return ok({ wordId: 12, saved });
  if (path === '/dictionary/words/12') return ok(word);
  if (path.startsWith('/dictionary/characters/strokes')) return strokes();
  if (path === '/media/9/access') return ok({ url: '/api/v1/media/9/content?token=t', expiresAt: meta.timestamp });
  return fail(404, 'WORD_NOT_FOUND');
});
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => {
  calls = [];
  word = page;
  saved = false;
  writes = undefined;
  strokes = () => ok(strokeData);
  offline = false;
  jest.clearAllMocks();
  useLocalSearchParams.mockReturnValue({ id: '12' });
});

const settle = () => act(async () => undefined);
async function show() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <WordScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}
const press = async (name: string | RegExp) => {
  await act(async () => void fireEvent.press(screen.getByRole('button', { name })));
  await settle();
};
const sent = () => calls.filter((call) => call.method !== 'GET');
/** What iOS sends once a closed menu has left the screen; the test renderer never does by itself. */
const menuGone = async () => {
  const closing = screen.queryByTestId('word-menu');
  if (closing && closing.props.visible === false) await act(async () => void fireEvent(closing, 'dismiss'));
  await settle();
};
const askForStrokes = async () => {
  await press('Tuỳ chọn khác');
  await press('Xem cách viết Hán tự');
  await menuGone();
};
const saveButton = () => screen.getByRole('button', { name: /^(Lưu để ôn|Đã lưu)$/ });

describe('what the page shows', () => {
  it('gives every part of the word', async () => {
    await show();
    expect(screen.getByRole('header', { name: '学习' })).toBeTruthy();
    expect(screen.getByText('xuéxí')).toBeTruthy();
    expect(screen.getByText('học tập; nghiên cứu')).toBeTruthy();
    expect(screen.getAllByText('HSK 1').length).toBeGreaterThan(0);
    expect(screen.getByRole('header', { name: 'Nghĩa' })).toBeTruthy();
    expect(screen.getByText('học tập')).toBeTruthy();
    expect(screen.getByText('nghiên cứu')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Từ liên quan' })).toBeTruthy();
    expect(screen.getByText('xuésheng · học sinh')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Ví dụ' })).toBeTruthy();
    expect(screen.getByText('我在学习中文。')).toBeTruthy();
    expect(screen.getByText('Tôi đang học tiếng Trung.')).toBeTruthy();
    // Q65, Q315: no English and no example pinyin.
    expect(screen.queryByText(/to study|I study Chinese|Wǒ zài/)).toBeNull();
    expect(screen.queryByText('旧例句。')).toBeNull();
  });

  it('credits the source of the word and of the examples (Q196)', async () => {
    await show();
    expect(screen.getByTestId('word-source')).toHaveTextContent('Nguồn: CC-CEDICT · MDBG · CC BY-SA 4.0');
    expect(screen.getByTestId('example-source')).toHaveTextContent('Nguồn: CC-CEDICT · MDBG · CC BY-SA 4.0 · Phiên bản 2026-10');
    const openURL = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    await act(async () => void fireEvent.press(screen.getAllByRole('link', { name: 'CC BY-SA 4.0' })[0]!));
    expect(openURL).toHaveBeenCalledWith('https://creativecommons.org/licenses/by-sa/4.0/');
  });

  it('opens a related word', async () => {
    await show();
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: /^学生/ })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '31' } });
  });

  it('switches only the headword to traditional, and offers it only when it differs (Q68)', async () => {
    await show();
    await press('Phồn thể');
    expect(screen.getByRole('header', { name: '學習' })).toBeTruthy();
    expect(screen.getByText('我在学习中文。')).toBeTruthy();
    await press('Giản thể');
    expect(screen.getByRole('header', { name: '学习' })).toBeTruthy();
  });

  it('stacks pinyin, sound and script switch when the text is large (mockup note 37: .word__mid in one column)', async () => {
    const window = Dimensions.get('window');
    const direction = () => StyleSheet.flatten(screen.getByTestId('word-mid').props.style).flexDirection;
    await show();
    expect(direction()).toBe('row');
    await act(async () => Dimensions.set({ window: { width: 402, height: 874, scale: 3, fontScale: 2.35 } }));
    expect(direction()).toBe('column');
    await act(async () => Dimensions.set({ window }));
  });

  it('keeps the meaning number round beside a meaning of several lines (not stretched to its height)', async () => {
    await show();
    expect(StyleSheet.flatten(screen.getByText('1').props.style).alignSelf).toBe('flex-start');
  });

  it('rules the examples off from each other, not from the top of their card (word.html)', async () => {
    word = { ...page, examples: [page.examples[0]!, { ...page.examples[0]!, hanzi: '他学习历史。' }] };
    await show();
    const rule = (hanzi: string) => StyleSheet.flatten(screen.getByText(hanzi).parent!.props.style).borderTopWidth;
    expect(rule('我在学习中文。')).toBeUndefined();
    expect(rule('他学习历史。')).toBe(1);
    expect(StyleSheet.flatten(screen.getByTestId('example-source').props.style).borderTopWidth).toBe(1);
  });

  it('hides what a word does not have', async () => {
    word = { ...page, traditional: null, meanings: [{ ...page.meanings[0]!, vi: null }], examples: [], example: null, related: [] };
    await show();
    expect(screen.getByText('Chưa có nghĩa tiếng Việt')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Phồn thể' })).toBeNull();
    for (const name of ['Nghĩa', 'Từ liên quan', 'Ví dụ']) expect(screen.queryByRole('header', { name })).toBeNull();
    expect(screen.queryByTestId('example-source')).toBeNull();
  });

  it('has no listen button without audio', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Nghe phát âm 学习' })).toBeNull();
  });

  it('plays the headword through a media grant', async () => {
    word = { ...page, audio: { mediaId: 9, mimeType: 'audio/mpeg', duration: 1 } };
    await show();
    await press('Nghe phát âm 学习');
    expect(calls.map((call) => call.path)).toContain('/media/9/access');
  });
});

describe('when it cannot be shown', () => {
  it('says the word is not there, and leads back', async () => {
    useLocalSearchParams.mockReturnValue({ id: '99' });
    await show();
    expect(screen.getByText('Không tìm thấy từ')).toBeTruthy();
    expect(screen.getByText('Từ này không có trong từ điển hoặc chưa được công bố.')).toBeTruthy();
    await press('Về Tra từ');
    expect(router.replace).toHaveBeenCalledWith('/dictionary');
  });

  it.each(['abc', '0', '2147483648'])('does not ask the server for the id %j', async (id) => {
    useLocalSearchParams.mockReturnValue({ id });
    await show();
    expect(screen.getByText('Không tìm thấy từ')).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it('offers "Thử lại" offline', async () => {
    offline = true;
    await show();
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    offline = false;
    await press('Thử lại');
    expect(screen.getByRole('header', { name: '学习' })).toBeTruthy();
  });
});

describe('"Lưu để ôn"', () => {
  const deferred = () => {
    let release!: (reply: Response | Error) => void;
    writes = () =>
      new Promise<Response>((resolve, reject) => {
        release = (reply) => (reply instanceof Error ? reject(reply) : resolve(reply));
      });
    return (reply: Response | Error) => act(async () => release(reply));
  };

  it('turns at once, sends one request however fast it is pressed, and confirms after the server', async () => {
    const answer = deferred();
    await show();
    await act(async () => {
      fireEvent.press(saveButton());
      fireEvent.press(saveButton());
    });
    expect(screen.getByRole('button', { name: 'Đã lưu' }).props.accessibilityState).toMatchObject({ selected: true, busy: true });
    await press('Đã lưu');
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ method: 'POST', path: '/dictionary/words/12/save' });
    expect(screen.queryByText('Đã lưu 学习 vào danh sách ôn tập')).toBeNull();
    await answer(ok({ wordId: 12, saved: true, eventId: 'e', occurredAt: meta.timestamp }, 201));
    expect(screen.getByText('Đã lưu 学习 vào danh sách ôn tập')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đã lưu' }).props.accessibilityState).toMatchObject({ selected: true, busy: false });
  });

  it.each([
    ['offline', new NetworkError()],
    ['refused', fail(500, 'INTERNAL_ERROR')],
    ['throttled', fail(429, 'RATE_LIMITED')],
  ])('goes back and says so when the save is %s', async (_label, reply) => {
    const answer = deferred();
    await show();
    await press('Lưu để ôn');
    expect(screen.getByRole('button', { name: 'Đã lưu' })).toBeTruthy();
    await answer(reply);
    expect(screen.getByRole('button', { name: 'Lưu để ôn' }).props.accessibilityState).toMatchObject({ selected: false, busy: false });
    expect(screen.getByText('Chưa lưu được. Vui lòng thử lại.')).toBeTruthy();
  });

  it('unsaves a saved word, and goes back to saved if that fails', async () => {
    saved = true;
    await show();
    await press('Đã lưu');
    expect(sent()[0]).toMatchObject({ method: 'DELETE' });
    expect(screen.getByText('Đã bỏ 学习 khỏi danh sách ôn tập')).toBeTruthy();
    writes = async () => fail(500, 'INTERNAL_ERROR');
    await press('Lưu để ôn');
    expect(screen.getByRole('button', { name: 'Lưu để ôn' })).toBeTruthy();
    expect(sent()).toHaveLength(2);
  });
});

const leave = () => act(async () => mockFocused.forEach((page) => page.leave()));
const comeBack = async () => {
  await act(async () => mockFocused.forEach((page) => page.comeBack()));
  await settle();
};
function slowStrokes() {
  let release!: (reply: Response) => void;
  strokes = () => new Promise<Response>((resolve) => (release = resolve));
  return async (reply: Response) => {
    await act(async () => release(reply));
    await settle();
  };
}

describe('a read of the strokes that is not quick or does not succeed', () => {
  const ask = askForStrokes;
  beforeEach(() => void jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true));

  it.each([
    ['the server fails', () => fail(500, 'INTERNAL_ERROR')],
    ['it is asked to slow down', () => fail(429, 'RATE_LIMITED')],
    ['there is no network', (): Response => {
      throw new NetworkError();
    }],
  ])('says it could not load them, not that there are none, when %s', async (_label, reply) => {
    strokes = reply;
    await show();
    await ask();
    expect(screen.getByText('Không tải được nét chữ. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.queryByText('Chưa có dữ liệu nét cho từ này.')).toBeNull();
    strokes = () => ok(strokeData);
    await ask();
    expect(screen.getByTestId('write-status')).toBeTruthy();
  });

  it('says it is loading when it takes a while', async () => {
    jest.useFakeTimers();
    const answer = slowStrokes();
    await show();
    await ask();
    expect(screen.queryByText('Đang tải nét chữ…')).toBeNull();
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(screen.getByText('Đang tải nét chữ…')).toBeTruthy();
    await answer(ok(strokeData));
    expect(screen.getByTestId('write-status')).toBeTruthy();
    jest.useRealTimers();
  });

  it('does not open the board over the screen the learner went to, and can be asked again after', async () => {
    const answer = slowStrokes();
    await show();
    await ask();
    await leave();
    await answer(ok(strokeData));
    expect(screen.queryByTestId('write-status')).toBeNull();
    await comeBack();
    expect(screen.queryByTestId('write-status')).toBeNull();
    strokes = () => ok(strokeData);
    await ask();
    expect(screen.getByTestId('write-status')).toBeTruthy();
  });

  it('opens the board only once the menu has left the screen (iOS shows one modal at a time)', async () => {
    await show();
    await press('Tuỳ chọn khác');
    await press('Xem cách viết Hán tự');
    expect(screen.queryByTestId('write-status')).toBeNull();
    await menuGone();
    expect(screen.getByTestId('write-status')).toBeTruthy();
  });

  it('keeps the board back while the menu is open again', async () => {
    const answer = slowStrokes();
    await show();
    await ask();
    await press('Tuỳ chọn khác');
    await answer(ok(strokeData));
    expect(screen.queryByTestId('write-status')).toBeNull();
    await press('Đóng tuỳ chọn');
    await menuGone();
    expect(screen.getByTestId('write-status')).toBeTruthy();
  });

  it('does not wait for the menu on Android, which sends no such event', async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    await show();
    await press('Tuỳ chọn khác');
    await press('Xem cách viết Hán tự');
    expect(screen.getByTestId('write-status')).toBeTruthy();
    // Android hands the screen reader its focus a moment later.
    await act(() => jest.advanceTimersByTimeAsync(1000));
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('says nothing about loading once the learner has left', async () => {
    jest.useFakeTimers();
    const answer = slowStrokes();
    await show();
    await ask();
    await leave();
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(screen.queryByText('Đang tải nét chữ…')).toBeNull();
    await answer(ok(strokeData));
    jest.useRealTimers();
  });

  it('stops a sound started while it was loading', async () => {
    word = { ...page, audio: { mediaId: 9, mimeType: 'audio/mpeg', duration: 1 } };
    const answer = slowStrokes();
    await show();
    await ask();
    await press('Nghe phát âm 学习');
    expect(media.player.play).toHaveBeenCalled();
    media.player.pause.mockClear();
    await answer(ok(strokeData));
    expect(media.player.pause).toHaveBeenCalled();
  });
});

describe('coming back to a word', () => {
  it('reads again whether it is saved (the same word may have been saved further up the stack)', async () => {
    await show();
    expect(saveButton().props.accessibilityState).toMatchObject({ selected: false });
    await leave();
    saved = true;
    await comeBack();
    expect(screen.getByRole('button', { name: 'Đã lưu' })).toBeTruthy();
  });

  it('keeps what it shows when that read fails', async () => {
    saved = true;
    await show();
    await leave();
    offline = true;
    await comeBack();
    expect(screen.getByRole('button', { name: 'Đã lưu' })).toBeTruthy();
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
  });
});

describe('the app bar', () => {
  const menu = () => press('Tuỳ chọn khác');

  it('shows the menu at once, with no fade a quick pick could fall into (.m03-menu has none)', async () => {
    await show();
    await menu();
    expect(screen.getByTestId('word-menu').props.animationType).toBe('none');
  });

  it('says favourites are coming (Q63)', async () => {
    await show();
    await press('Thêm vào yêu thích');
    expect(screen.getByText('Tính năng sắp ra mắt.')).toBeTruthy();
    expect(sent()).toEqual([]);
  });

  it('copies the word with its pinyin (Q67)', async () => {
    await show();
    await menu();
    await press('Sao chép từ');
    expect(clipboard.setStringAsync).toHaveBeenCalledWith('学习 (xuéxí)');
    expect(screen.getByText('Đã sao chép 学习 (xuéxí)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sao chép từ' })).toBeNull();
  });

  it('says when it cannot copy', async () => {
    clipboard.setStringAsync.mockRejectedValueOnce(new Error('denied'));
    await show();
    await menu();
    await press('Sao chép từ');
    expect(screen.getByText('Không sao chép được.')).toBeTruthy();
  });

  it('closes the menu on a tap outside, and says reporting is coming', async () => {
    await show();
    await menu();
    await press('Đóng tuỳ chọn');
    expect(screen.queryByRole('button', { name: 'Báo lỗi nội dung' })).toBeNull();
    await menu();
    await press('Báo lỗi nội dung');
    expect(screen.getByText('Tính năng sắp ra mắt.')).toBeTruthy();
  });

  it('opens the stroke order board, credited (PO 04/12)', async () => {
    // Reduced motion: the strokes stand at once, no animation left running after the test.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await show();
    await askForStrokes();
    expect(calls.map((call) => call.path)).toContain(`/dictionary/characters/strokes?hanzi=${encodeURIComponent('学习')}`);
    expect(screen.getByTestId('write-status')).toBeTruthy();
    expect(screen.getByText(/Dữ liệu nét chữ thử/)).toBeTruthy();
  });

  it('says when the word has no stroke data', async () => {
    strokes = () => ok({ characters: [], sources: [] });
    await show();
    await menu();
    await press('Xem cách viết Hán tự');
    expect(screen.queryByTestId('write-status')).toBeNull();
    expect(screen.getByText('Chưa có dữ liệu nét cho từ này.')).toBeTruthy();
  });
});
