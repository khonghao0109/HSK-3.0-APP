/** Tab "Viết tay" of Nhận diện chữ (M7.5a, Q419, Q466; mockup ocr.html#viet-tay). The matcher itself: handwriting-*.test. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Linking, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OcrScreen from '../app/ocr';
import { type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { GOOGLE_HANDWRITING_URL, ONLINE_TIMEOUT_MS } from '../handwriting/google-recognize';
import { HANDWRITING_PAUSE_MS, OCR_TEXT } from '../ocr/ocr-model';
import { STATE_TEXT } from '../ui/screen-state';

const mockParams: { tab?: string } = {};
const mockScreenOptions: { gestureEnabled?: boolean }[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Stack: {
      Screen: ({ options }: { options: { gestureEnabled?: boolean } }) => {
        mockScreenOptions.push(options);
        return null;
      },
    },
    router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => (() => void) | undefined) => useEffect(() => effect(), [effect]),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const mockPermission = jest.fn(async () => ({ granted: true, canAskAgain: true }));
jest.mock('expo-camera', () => ({
  Camera: { getCameraPermissionsAsync: () => mockPermission(), requestCameraPermissionsAsync: jest.fn() },
  CameraView: () => null,
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../ocr/ocr-model', () => ({ ...jest.requireActual('../ocr/ocr-model'), deleteOcrPhoto: jest.fn(), sweepOcrPhotos: jest.fn() }));
const mockRecognize = jest.fn((_strokes: unknown, _top?: number): string[] => ['十', '千', '干']);
jest.mock('../handwriting/recognize', () => ({ handwritingRecognizer: () => ({ recognize: mockRecognize }) }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock } }>('expo-router');

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const request = jest.fn(async (_path: string) => ok([{ id: 4, hanzi: '十', pinyin: 'shí', pinyinTone: 'shi2', meanings: [{ en: 'ten', vi: 'mười' }], level: 'HSK 1' }]));
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const PAD = 'Khung viết tay: dùng ngón tay để viết chữ Hán';

let fetched: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  delete mockParams.tab;
  mockScreenOptions.length = 0;
  jest.replaceProperty(Platform, 'OS', 'ios');
  // Answers nothing real: a request made here would only be counted, never sent.
  fetched = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function show(tab?: string) {
  if (tab) mockParams.tab = tab;
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <OcrScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const at = ([x, y]: [number, number]) => ({ nativeEvent: { locationX: x, locationY: y, pageX: x + 20, pageY: y + 300 } });
/** The writer stops a moment: the screen reads the strokes then. */
const pause = () => act(() => new Promise<void>((done) => setTimeout(done, HANDWRITING_PAUSE_MS + 20)));
/** Finger down at the first point, moved through the rest; lifted unless `lift` is false. */
async function draw(points: [number, number][], lift = true) {
  const pad = screen.getByLabelText(PAD);
  await act(async () => void pad.props.onResponderGrant(at(points[0])));
  for (const point of points.slice(1)) await act(async () => void pad.props.onResponderMove(at(point)));
  if (lift) await act(async () => void pad.props.onResponderRelease(at(points[points.length - 1])));
}
/** One stroke on the pad, then the pause of a writer looking at the results. */
async function stroke(points: [number, number][]) {
  await draw(points);
  await pause();
}
const H: [number, number][] = [[20, 100], [100, 100], [180, 100]];
const V: [number, number][] = [[100, 20], [100, 100], [100, 180]];

describe('the tabs', () => {
  it('are Camera, Viết tay, Hình ảnh, as in the mockup', async () => {
    await show();
    expect(screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel)).toEqual(['Camera', 'Viết tay', 'Hình ảnh']);
  });

  it('opens on Viết tay when asked (the handwriting tool of Tra từ)', async () => {
    await show('viet-tay');
    expect(screen.getByRole('tab', { name: 'Viết tay', selected: true })).toBeTruthy();
    expect(screen.getByLabelText(PAD)).toBeTruthy();
  });
});

describe('on the phone, not only in tests (M7.5a Pha 5, iOS Simulator)', () => {
  it('turns the swipe-back gesture off while the pad is shown, so a left-to-right stroke stays a stroke', async () => {
    await show('viet-tay');
    expect(mockScreenOptions.at(-1)).toEqual({ gestureEnabled: false });
    await press('Camera');
    expect(mockScreenOptions.at(-1)).toEqual({ gestureEnabled: true });
  });

  it('holds the page still while a finger draws: a vertical stroke had scrolled it, and its bounce swallowed the next stroke', async () => {
    await show('viet-tay');
    const pad = screen.getByLabelText(PAD);
    const page = () => screen.getByTestId('ocr-scroll').props.scrollEnabled;
    const at = { nativeEvent: { locationX: 100, locationY: 20, pageX: 120, pageY: 320 } };
    expect(page()).not.toBe(false);
    await act(async () => void pad.props.onResponderGrant(at));
    expect(page()).toBe(false);
    await act(async () => void pad.props.onResponderRelease(at));
    expect(page()).not.toBe(false);
    await act(async () => void pad.props.onResponderGrant(at));
    await act(async () => void pad.props.onResponderTerminate(at));
    expect(page()).not.toBe(false);
  });

  it('reads once the writer pauses, not as the next stroke starts: reading at once held up its touches, and a corner was lost', async () => {
    await show('viet-tay');
    await draw(H);
    await draw(V, false);
    // A slow stroke: the finger stays on the pad longer than a pause.
    await pause();
    expect(mockRecognize).not.toHaveBeenCalled();
    await act(async () => void screen.getByLabelText(PAD).props.onResponderRelease(at(V[2])));
    await pause();
    expect(mockRecognize).toHaveBeenCalledTimes(1);
    expect(mockRecognize).toHaveBeenLastCalledWith([H, V]);
  });

  it('still reads the strokes there are when the next one is cut off', async () => {
    await show('viet-tay');
    await draw(H);
    await draw(V, false);
    await act(async () => void screen.getByLabelText(PAD).props.onResponderTerminate(at(V[2])));
    await pause();
    expect(mockRecognize).toHaveBeenCalledTimes(1);
    expect(mockRecognize).toHaveBeenLastCalledWith([H]);
  });

  it('lets a finger starting on the hint draw on the pad: the hint takes no touch, or the stroke is measured from it', async () => {
    await show('viet-tay');
    const pad = screen.getByLabelText(PAD);
    let node = screen.getByText('Viết một chữ Hán vào đây', { includeHiddenElements: true }).parent;
    const through: unknown[] = [];
    while (node && node !== pad) {
      through.push(node.props.pointerEvents);
      node = node.parent;
    }
    expect(through).toContain('none');
  });

  it('asks nothing about the camera until the Camera tab is opened', async () => {
    await show('viet-tay');
    expect(mockPermission).not.toHaveBeenCalled();
    await press('Camera');
    expect(mockPermission).toHaveBeenCalledTimes(1);
  });
});

// M7.5a Z3 (TL review N4): the matcher runs on Make Me a Hanzi medians, so the tab credits them as Q365 asks.
describe('the credit of the stroke data (Q365)', () => {
  it('shows the Arphic credit line under the pad, with both links', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show('viet-tay');
    expect(screen.getByTestId('write-credit')).toHaveTextContent(
      'Dữ liệu nét chữ: Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / UKai, Arphic Public License',
    );
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'Make Me a Hanzi' })));
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'Arphic Public License' })));
    expect(openURL.mock.calls).toEqual([
      ['https://github.com/skishore/makemeahanzi'],
      ['https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/APL/english/ARPHICPL.TXT'],
    ]);
    openURL.mockRestore();
  });
});

describe('the pad (Q466)', () => {
  it('has the words of Q466 and the tools', async () => {
    await show('viet-tay');
    expect(screen.getByText('Viết một chữ Hán vào đây', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText('Hoàn tác')).toBeTruthy();
    expect(screen.getByLabelText('Xoá nét đã viết')).toBeTruthy();
    expect(screen.getByText(OCR_TEXT.idle)).toBeTruthy();
    expect(OCR_TEXT.idle).toBe('Chưa có kết quả. Hãy chụp, viết hoặc chọn ảnh để nhận diện.');
  });

  it('reads the strokes after each one, all of them, on the phone only', async () => {
    await show('viet-tay');
    await stroke(H);
    await stroke(V);
    expect(mockRecognize).toHaveBeenCalledTimes(2);
    expect(mockRecognize.mock.calls[1][0]).toEqual([H, V]);
    expect(screen.getByRole('radio', { name: 'Chữ 十', checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Chữ 千', checked: false })).toBeTruthy();
    // Q564 (replaces Q419 here): the strokes go to Google only, never to our backend.
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([GOOGLE_HANDWRITING_URL, GOOGLE_HANDWRITING_URL]);
    expect(request).not.toHaveBeenCalled();
  });

  it('"Hoàn tác" takes away the last stroke only, and reads again', async () => {
    await show('viet-tay');
    await stroke(H);
    await stroke(V);
    await press('Hoàn tác');
    await pause();
    expect(mockRecognize).toHaveBeenLastCalledWith([H]);
  });

  it('"Xoá nét đã viết" clears the pad and the results', async () => {
    await show('viet-tay');
    await stroke(H);
    await press('Xoá nét đã viết');
    expect(screen.queryByRole('radio', { name: 'Chữ 十' })).toBeNull();
    expect(screen.getByText(OCR_TEXT.idle)).toBeTruthy();
    expect(screen.getByText('Viết một chữ Hán vào đây', { includeHiddenElements: true })).toBeTruthy();
  });

  it('says so when no character comes near', async () => {
    mockRecognize.mockReturnValueOnce([]);
    await show('viet-tay');
    await stroke(H);
    expect(screen.getByText('Chưa nhận ra chữ này. Hãy viết lại rõ hơn, từng nét một.')).toBeTruthy();
  });

  it('sends only the character picked to the dictionary, and opens its entry', async () => {
    await show('viet-tay');
    await stroke(H);
    await stroke(V);
    await press('Tra cứu từ điển');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(`/dictionary?query=${encodeURIComponent('十')}`);
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '4' } });
  });

  it('"Không vẽ được? Gõ chữ để tra." opens Tra từ', async () => {
    await show('viet-tay');
    await press('Không vẽ được? Gõ chữ để tra.');
    expect(router.navigate).toHaveBeenCalledWith('/dictionary');
  });

  it('gives the handwriting tip of the mockup again (Q466)', async () => {
    await show();
    await press('Hướng dẫn nhận diện');
    expect(screen.getByText('Viết tay: viết từng chữ một, đúng thứ tự nét nếu có thể.')).toBeTruthy();
  });
});

describe('a word, one character after another (Q562)', () => {
  const HINT = 'Chạm chữ đúng để thêm vào từ';
  const row = () => screen.getByTestId('word-text');
  const add = (hanzi: string) => act(async () => void fireEvent.press(screen.getByRole('radio', { name: `Chữ ${hanzi}` })));
  /** Writes one character and taps it among the results. */
  async function write(hanzi: string) {
    mockRecognize.mockReturnValueOnce([hanzi, '千']);
    await stroke(H);
    await add(hanzi);
  }

  it('starts empty, with a hint and nothing to clear', async () => {
    await show('viet-tay');
    expect(row()).toHaveTextContent(HINT);
    expect(screen.getByRole('button', { name: 'Xoá chữ cuối' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Xoá cả từ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tra cứu từ điển' })).toBeDisabled();
  });

  it('adds the character tapped, clears the pad and the results, and takes the next one', async () => {
    await show('viet-tay');
    await write('币');
    expect(row()).toHaveTextContent('币');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('Viết một chữ Hán vào đây', { includeHiddenElements: true })).toBeTruthy();
    await write('安');
    expect(row()).toHaveTextContent('币安');
    // The second character was read from its own strokes only.
    expect(mockRecognize).toHaveBeenLastCalledWith([H]);
    expect(request).not.toHaveBeenCalled();
  });

  it('takes any of the results, not only the first', async () => {
    await show('viet-tay');
    await stroke(H);
    await add('干');
    expect(row()).toHaveTextContent('干');
  });

  it('reads out each character added, once', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await show('viet-tay');
    await write('币');
    await write('安');
    await press('Tra cứu từ điển');
    const added = announce.mock.calls.map(([text]) => text).filter((text) => text.startsWith('Đã thêm'));
    expect(added).toEqual(['Đã thêm 币. Từ: 币', 'Đã thêm 安. Từ: 币安']);
  });

  it('"Xoá chữ cuối" takes the last character off, "Xoá" the whole word, and both are read out', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await show('viet-tay');
    for (const hanzi of ['币', '安', '人']) await write(hanzi);
    await press('Xoá chữ cuối');
    expect(row()).toHaveTextContent('币安');
    expect(announce).toHaveBeenLastCalledWith('Đã xoá 人. Từ: 币安');
    await press('Xoá cả từ');
    expect(row()).toHaveTextContent(HINT);
    expect(announce).toHaveBeenLastCalledWith('Đã xoá cả từ.');
    expect(screen.getByRole('button', { name: 'Xoá chữ cuối' })).toBeDisabled();
  });

  it('takes off a character whole when it is two code units long', async () => {
    await show('viet-tay');
    await write('人');
    await write('𠮷');
    await press('Xoá chữ cuối');
    expect(row()).toHaveTextContent('人');
  });

  it('keeps the strokes on the pad when a character of the word is taken off', async () => {
    await show('viet-tay');
    await write('币');
    await stroke(H);
    await press('Xoá chữ cuối');
    expect(screen.getByRole('radio', { name: 'Chữ 十' })).toBeTruthy();
  });

  it('looks up the whole word and opens its entry', async () => {
    request.mockResolvedValueOnce(ok([
      { id: 7, hanzi: '人民币', pinyin: 'rénmínbì', pinyinTone: 'ren2 min2 bi4', meanings: [{ en: 'RMB', vi: 'nhân dân tệ' }], level: 'HSK 3' },
      { id: 8, hanzi: '人民', pinyin: 'rénmín', pinyinTone: 'ren2 min2', meanings: [{ en: 'people', vi: 'nhân dân' }], level: 'HSK 3' },
    ]));
    await show('viet-tay');
    await write('人');
    await write('民');
    await press('Tra cứu từ điển');
    expect(request.mock.calls.map(([path]) => path)).toEqual([`/dictionary?query=${encodeURIComponent('人民')}`]);
    expect(router.navigate.mock.calls).toEqual([[{ pathname: '/dictionary/[id]', params: { id: '8' } }]]);
  });

  it.each([[['币', '安'], '币安'], [['币'], '币']])('opens the search with %j when the dictionary has no such word', async (written, word) => {
    request.mockResolvedValueOnce(ok([]));
    await show('viet-tay');
    for (const hanzi of written) await write(hanzi);
    await press('Tra cứu từ điển');
    expect(router.navigate.mock.calls).toEqual([[{ pathname: '/dictionary', params: { q: word } }]]);
  });

  it('is left out of a lookup from another tab', async () => {
    await show('viet-tay');
    await write('币');
    await press('Hình ảnh');
    expect(screen.queryByTestId('word-text')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tra cứu từ điển' })).toBeDisabled();
  });

  it('has buttons of at least 44 points', async () => {
    await show('viet-tay');
    for (const name of ['Xoá chữ cuối', 'Xoá cả từ']) {
      const style = StyleSheet.flatten(screen.getByRole('button', { name }).props.style);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('Google first, the phone as the way back (Q564)', () => {
  const NOTICE = 'Nét viết được gửi tới Google để nhận diện; khi không có mạng, app nhận diện ngay trên máy.';
  const google = (candidates: string[]) => new Response(JSON.stringify(['SUCCESS', [['x', candidates, [], {}]]]));
  const results = () => screen.queryAllByRole('radio').map((radio) => radio.props.accessibilityLabel);
  const LOCAL = ['Chữ 十', 'Chữ 千', 'Chữ 干'];
  /** Every request waits until answered; `signal` tells whether the screen gave it up. */
  function holdGoogle() {
    const calls: { signal: AbortSignal; answer: (candidates: string[]) => Promise<void> }[] = [];
    fetched.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((done) => {
          calls.push({ signal: init.signal as AbortSignal, answer: (candidates) => act(async () => done(google(candidates))) });
        }),
    );
    return calls;
  }
  const sent = (call = 0) => JSON.parse(String((fetched.mock.calls[call] as [string, RequestInit])[1].body));

  it('shows Google\'s characters once they come, in place of the phone\'s', async () => {
    fetched.mockImplementation(async () => google(['你', '尔', 'ni']));
    await show('viet-tay');
    await act(async () => void fireEvent(screen.getByTestId('handwriting-frame'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 300 } } }));
    await stroke(H);
    expect(mockRecognize).toHaveBeenCalledTimes(1);
    expect(results()).toEqual(['Chữ 你', 'Chữ 尔']);
    expect(screen.getByRole('radio', { name: 'Chữ 你', checked: true })).toBeTruthy();
    expect(sent().requests[0].writing_guide).toEqual({ writing_area_width: 358, writing_area_height: 300 });
    expect(sent().requests[0].ink).toEqual([[[20, 100, 180], [100, 100, 100]]]);
  });

  it('shows the phone\'s characters at once, while Google has not answered', async () => {
    holdGoogle();
    await show('viet-tay');
    await stroke(H);
    expect(results()).toEqual(LOCAL);
  });

  it.each([
    ['an error', () => fetched.mockImplementation(async () => new Response('', { status: 500 }))],
    ['no network', () => fetched.mockRejectedValue(new TypeError('Network request failed'))],
    ['an odd answer', () => fetched.mockImplementation(async () => new Response('<html></html>'))],
    ['no character', () => fetched.mockImplementation(async () => google(['ni', 'hao']))],
  ])('keeps the phone\'s characters on %s, and says nothing of it', async (_name, answer) => {
    answer();
    await show('viet-tay');
    await stroke(H);
    expect(results()).toEqual(LOCAL);
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
    expect(screen.queryByText(STATE_TEXT.error)).toBeNull();
  });

  it(`keeps the phone's characters when Google takes over ${ONLINE_TIMEOUT_MS} ms`, async () => {
    jest.useFakeTimers();
    const calls = holdGoogle();
    await show('viet-tay');
    await draw(H);
    await act(async () => void jest.advanceTimersByTime(HANDWRITING_PAUSE_MS));
    expect(results()).toEqual(LOCAL);
    await act(async () => void jest.advanceTimersByTime(ONLINE_TIMEOUT_MS));
    expect(calls[0].signal.aborted).toBe(true);
    await calls[0].answer(['你']);
    expect(results()).toEqual(LOCAL);
  });

  it('drops an answer that comes after the next stroke has begun', async () => {
    const calls = holdGoogle();
    await show('viet-tay');
    await stroke(H);
    await draw(V, false);
    expect(calls[0].signal.aborted).toBe(true);
    await calls[0].answer(['你']);
    expect(results()).toEqual(LOCAL);
  });

  it.each([['Hoàn tác'], ['Xoá nét đã viết']])('gives the request up on "%s"', async (button) => {
    const calls = holdGoogle();
    await show('viet-tay');
    await stroke(H);
    await stroke(V);
    await press(button);
    expect(calls[1].signal.aborted).toBe(true);
    await calls[1].answer(['你']);
    expect(results()).not.toContain('Chữ 你');
  });

  it('gives the request up when a result is added to the word, and when the screen is left', async () => {
    const calls = holdGoogle();
    await show('viet-tay');
    await stroke(H);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'Chữ 千' })));
    expect(calls[0].signal.aborted).toBe(true);
    await stroke(H);
    await screen.unmount();
    expect(calls[1].signal.aborted).toBe(true);
  });

  it('asks Google nothing while the pad is empty', async () => {
    await show('viet-tay');
    await pause();
    await stroke(H);
    await press('Hoàn tác');
    await pause();
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('reads the results out once, not again when Google\'s replace the phone\'s', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const calls = holdGoogle();
    await show('viet-tay');
    await stroke(H);
    await calls[0].answer(['你', '尔']);
    expect(results()).toEqual(['Chữ 你', 'Chữ 尔']);
    expect(announce.mock.calls.map(([text]) => text).filter((text) => text.startsWith('Nhận được'))).toEqual(['Nhận được 3 chữ: 十, 千, 干.']);
  });

  it('adds Google\'s character to the word, one after another (Q562)', async () => {
    fetched.mockImplementation(async () => google(['币', '市']));
    await show('viet-tay');
    await stroke(H);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'Chữ 币' })));
    fetched.mockImplementation(async () => google(['安', '女']));
    await stroke(H);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'Chữ 安' })));
    expect(screen.getByTestId('word-text')).toHaveTextContent('币安');
  });

  it('says under the pad that the strokes go to Google, and keeps the credit of the stroke data', async () => {
    await show('viet-tay');
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByTestId('write-credit')).toBeTruthy();
    await press('Camera');
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
