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
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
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
  hanViet: 'học tập' as string | null,
  characters: [
    { hanzi: '学', hanViet: 'học' as string | null, strokeCount: 8 as number | null, radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 } as null | { hanzi: string; hanViet: string; strokeCount: number } },
    { hanzi: '习', hanViet: 'tập' as string | null, strokeCount: 3 as number | null, radical: { hanzi: '乙', hanViet: 'ất', strokeCount: 1 } as null | { hanzi: string; hanViet: string; strokeCount: number } },
  ],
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
  // Giản thể / Phồn thể are radios (M-P5 review): the rest are buttons.
  await act(async () => void fireEvent.press(screen.queryByRole('radio', { name }) ?? screen.getByRole('button', { name })));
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
    // The first meaning, and the Âm Hán Việt.
    expect(screen.getAllByText('học tập')).toHaveLength(2);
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

  it('shows Âm Hán Việt, the radical and the strokes of each character, and opens its Hán tự page (M3.4d)', async () => {
    await show();
    expect(screen.getByLabelText('Âm Hán Việt: học tập')).toBeTruthy();
    expect(screen.getByLabelText('Bộ thủ: 学: 子 (tử) · 3 nét, 习: 乙 (ất) · 1 nét')).toBeTruthy();
    expect(screen.getByLabelText('Số nét: 学: 8 nét, 习: 3 nét')).toBeTruthy();
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'Xem chi tiết Hán tự 习' })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/hanzi/[hanzi]', params: { hanzi: '习' } });
  });

  it('offers no Hán tự page for a character without any data (M3.4d)', async () => {
    word = { ...page, hanViet: null, characters: [page.characters[0]!, { hanzi: '习', hanViet: null, strokeCount: null, radical: null }] };
    await show();
    expect(screen.getAllByRole('link', { name: /Xem chi tiết Hán tự/ })).toHaveLength(1);
    expect(screen.getByLabelText('Số nét: 学: 8 nét')).toBeTruthy();
  });

  it('leaves out a fact without data, and the character when the word has only one (M3.4d)', async () => {
    word = { ...page, hanzi: '学', hanViet: null, characters: [{ ...page.characters[0]!, radical: null }] };
    await show();
    expect(screen.queryByText('Âm Hán Việt')).toBeNull();
    expect(screen.queryByText('Bộ thủ')).toBeNull();
    expect(screen.getByLabelText('Số nét: 8 nét')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Xem chi tiết Hán tự' })).toBeTruthy();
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
    expect(screen.queryByRole('radio', { name: 'Phồn thể' })).toBeNull();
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
    expect(screen.queryByText('Đã lưu 学习 vào sổ từ')).toBeNull();
    await answer(ok({ wordId: 12, saved: true, eventId: 'e', occurredAt: meta.timestamp }, 201));
    expect(screen.getByText('Đã lưu 学习 vào sổ từ')).toBeTruthy();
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
    expect(screen.getByText('Đã bỏ 学习 khỏi sổ từ')).toBeTruthy();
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
describe('"Xem cách viết Hán tự" opens Luyện viết Hán tự (M7.5a, Q465)', () => {
  const opened = () => router.navigate.mock.calls.filter(([to]) => typeof to === 'object' && to.pathname === '/hanzi-writing');

  it('once the menu has left the screen (iOS shows one modal at a time), for the word, reading no strokes here', async () => {
    await show();
    await press('Tuỳ chọn khác');
    await press('Xem cách viết Hán tự');
    expect(opened()).toEqual([]);
    await menuGone();
    expect(opened()).toEqual([[{ pathname: '/hanzi-writing', params: { hanzi: '学习' } }]]);
    expect(calls.some((call) => call.path.startsWith('/dictionary/characters/strokes'))).toBe(false);
  });

  it('at once on Android, which sends no such event', async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    await show();
    await press('Tuỳ chọn khác');
    await press('Xem cách viết Hán tự');
    expect(opened()).toHaveLength(1);
    // Android hands the screen reader its focus a moment later.
    await act(() => jest.advanceTimersByTimeAsync(1000));
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('stops the sound of the word, which the practice screen covers', async () => {
    word = { ...page, audio: { mediaId: 9, mimeType: 'audio/mpeg', duration: 1 } };
    await show();
    await press('Nghe phát âm 学习');
    expect(media.player.play).toHaveBeenCalled();
    media.player.pause.mockClear();
    await askForStrokes();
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

  it('fades the menu in like every dialog (MB-34); a pick 1 ms after it opens still closes it on iOS (measured, RN 0.88)', async () => {
    await show();
    await menu();
    expect(screen.getByTestId('word-menu').props.animationType).toBe('fade');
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

  it('closes the menu on a tap outside', async () => {
    await show();
    await menu();
    await press('Đóng tuỳ chọn');
    expect(screen.queryByRole('button', { name: 'Báo lỗi nội dung' })).toBeNull();
  });

  it('"Báo lỗi nội dung" reports this word, once the menu has left on iOS (Q519)', async () => {
    writes = async () => ok({ alreadyReported: false }, 201);
    await show();
    await menu();
    await press('Báo lỗi nội dung');
    // iOS drops a modal that opens while another is still leaving.
    expect(screen.queryByText('Nội dung bị lỗi')).toBeNull();
    await menuGone();
    expect(screen.getByText(/^学习 \(xué ?xí\)$/)).toBeTruthy();
    await press('Gửi báo lỗi');
    expect(sent().map((call) => [call.path, JSON.parse(String(call.init?.body))])).toEqual([
      ['/content-reports', { targetType: 'word', targetId: 12, category: 'wrong_meaning' }],
    ]);
    expect(screen.getByText('Đã gửi báo lỗi. Chúng tôi sẽ phản hồi trong 2 ngày làm việc.')).toBeTruthy();
    expect(screen.queryByText('Nội dung bị lỗi')).toBeNull();
  });

  it('on Android the report opens at once and nothing under it takes the screen reader', async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    await show();
    await press('Tuỳ chọn khác');
    await press('Báo lỗi nội dung');
    expect(screen.getByText('Nội dung bị lỗi')).toBeTruthy();
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(focus).not.toHaveBeenCalled();
    await press('Huỷ');
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(focus).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
});

describe('Nói (M7.2 Pha 1c)', () => {
  const MIC = 'Ghi âm 学习';
  beforeEach(() => media.reset());

  it('records, plays the model and the take, and offers the tone check for this word', async () => {
    await show();
    expect(media.askPermission).not.toHaveBeenCalled();
    await press(MIC);
    expect(screen.getByText('Đọc to 学习 (xuéxí). Tự dừng sau khoảng 4 giây.')).toBeTruthy();
    expect(screen.getByRole('button', { name: MIC, selected: true })).toBeTruthy();
    await press(MIC);
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
    await press('Giọng mẫu');
    expect(media.speak.mock.calls.map(([text]) => text)).toEqual(['学习']);
    await press('Bạn đọc');
    expect(media.player.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining('recording-1.m4a') });
    expect(sent()).toEqual([]);
    writes = async () => ok({ wordId: 12, experimental: true, syllables: [] });
    const read = request.getMockImplementation();
    request.mockImplementation(async (path, init) => (path === '/users/me/consents' ? ok({ documents: [], optional: [{ type: 'pronunciation', granted: true }] }) : (read ?? request)(path, init)));
    await press('Chấm thanh điệu');
    if (read) request.mockImplementation(read);
    expect(sent().map((call) => [call.method, call.path])).toEqual([['POST', '/pronunciation/assessments']]);
    expect(screen.getByText('Kết quả thanh điệu')).toBeTruthy();
  });

  it('says the take stays on the phone for a word too long to check', async () => {
    word = { ...page, hanzi: '图书馆' };
    await show();
    await press('Ghi âm 图书馆');
    await press('Ghi âm 图书馆');
    expect(screen.queryByText('Chấm thanh điệu')).toBeNull();
    expect(screen.getByText('Bản ghi chỉ nằm trên máy này, không gửi đi và mất khi rời màn hình.')).toBeTruthy();
  });

  it('deletes the take when the page is covered by another screen', async () => {
    await show();
    await press(MIC);
    await press(MIC);
    expect(media.files.size).toBe(1);
    await act(async () => [...mockFocused].forEach((screen_) => screen_.leave()));
    expect(media.files.size).toBe(0);
    expect(screen.queryByText('Đã ghi xong')).toBeNull();
  });

  it('refused, shows how to allow the mic and no step to skip', async () => {
    media.permission = { granted: false, canAskAgain: false };
    await show();
    await press(MIC);
    expect(screen.getByText('Chưa có quyền dùng micro')).toBeTruthy();
    expect(screen.queryByText('Bỏ qua bước này')).toBeNull();
  });

  it('on Android says why before the system asks', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    media.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await show();
    await press(MIC);
    expect(screen.getByText('Cho phép dùng micro')).toBeTruthy();
    expect(media.askPermission).not.toHaveBeenCalled();
    platform.restore();
  });
});
