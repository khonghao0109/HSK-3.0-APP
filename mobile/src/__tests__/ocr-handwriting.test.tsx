/** Tab "Viết tay" of Nhận diện chữ (M7.5a, Q419, Q466; mockup ocr.html#viet-tay). The matcher itself: handwriting-*.test. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OcrScreen from '../app/ocr';
import { type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { HANDWRITING_PAUSE_MS, OCR_TEXT } from '../ocr/ocr-model';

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
afterEach(() => jest.restoreAllMocks());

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
    expect(screen.getByLabelText('Xóa nét đã viết')).toBeTruthy();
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
    // Q419: nothing leaves the phone while drawing and recognizing.
    expect(fetched).not.toHaveBeenCalled();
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

  it('"Xóa nét đã viết" clears the pad and the results', async () => {
    await show('viet-tay');
    await stroke(H);
    await press('Xóa nét đã viết');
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
