import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, Linking, Platform, StyleSheet } from 'react-native';

import type { WordStrokes } from '../learn/stroke-data';
import { type Point, toBoardPoint } from '../learn/strokes';
import { font } from '../theme/tokens';
import { WritingBoard } from '../ui/writing-board';

// Two strokes per character: a horizontal then a vertical line (data coordinates), as the web spec.
const H: Point[] = [[200, 500], [800, 500]];
const V: Point[] = [[500, 800], [500, 200]];
const twoStrokes = (hanzi: string) => ({
  hanzi,
  strokes: ['M 200 450 L 800 450 L 800 550 Z', 'M 450 800 L 550 800 L 550 200 Z'],
  medians: [H, V],
});
const words = (hanzi: string, sources?: WordStrokes['sources']): WordStrokes => ({
  characters: Array.from(hanzi).map(twoStrokes),
  sources: sources ?? [
    {
      code: 'MMAH',
      name: 'Make Me a Hanzi',
      license: 'Arphic Public License',
      attribution: 'Dữ liệu nét chữ: Make Me a Hanzi',
      referenceUrl: 'https://github.com/skishore/makemeahanzi',
    },
  ],
});

let reduced = false;
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
const openURL = jest.spyOn(Linking, 'openURL');

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  reduced = false;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => reduced);
  openURL.mockImplementation(async () => undefined);
});
afterEach(() => jest.useRealTimers());

const tick = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
const status = () => screen.getByTestId('write-status').props.children;
const message = () => screen.getByTestId('write-message').props.children;
const count = (testID: string) => screen.queryAllByTestId(testID, { includeHiddenElements: true }).length;
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.press(button(name));
const surface = () => screen.getByTestId('write-surface', { includeHiddenElements: true });

async function openBoard(hanzi = '十', data = words(hanzi), pinyin: string | null = 'shí') {
  const onClose = jest.fn();
  const view = await render(<WritingBoard hanzi={hanzi} pinyin={pinyin} data={data} onClose={onClose} />);
  await tick(0);
  // A 512 pt board: one point is two glyph units.
  await act(async () => void surface().props.onLayout({ nativeEvent: { layout: { width: 512, height: 512 } } }));
  return { onClose, view };
}

let clock = 1;
/** A one-finger gesture through the responder handlers, in board points (half the glyph units). */
async function draw(median: Point[]) {
  const [a, b] = median.map(toBoardPoint).map(([x, y]) => [x / 2, y / 2] as const) as [Point, Point];
  const at = (k: number): Point => [a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8];
  // Page coordinates are offset from the board's own, as on a device.
  const event = (k: number, previous: number) => {
    const [x, y] = at(k);
    const [px, py] = at(previous);
    clock += 1;
    return {
      nativeEvent: { locationX: x, locationY: y, pageX: x + 30, pageY: y + 100, touches: [{}] },
      touchHistory: {
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 0,
        mostRecentTimeStamp: clock,
        touchBank: [
          {
            touchActive: true,
            startPageX: a[0] + 30,
            startPageY: a[1] + 100,
            startTimeStamp: 0,
            currentPageX: x + 30,
            currentPageY: y + 100,
            currentTimeStamp: clock,
            previousPageX: px + 30,
            previousPageY: py + 100,
            previousTimeStamp: clock - 1,
          },
        ],
      },
    };
  };
  await act(async () => void surface().props.onResponderGrant(event(0, 0)));
  for (let k = 1; k <= 8; k += 1) await act(async () => void surface().props.onResponderMove(event(k, k - 1)));
  const inked = count('ink');
  await act(async () => void surface().props.onResponderRelease(event(8, 8)));
  return inked;
}
const claims = () => surface().props.onStartShouldSetResponder({ nativeEvent: { touches: [{}] } });

describe('WritingBoard (G2d)', () => {
  // 200 % system text on a small phone: the credits must scroll into view and the close button stay.
  it('scrolls under a fixed close button, but not while the learner is drawing', async () => {
    await openBoard();
    const scroll = () => screen.getByTestId('write-scroll');
    expect(within(scroll()).queryByRole('button', { name: 'Đóng bảng viết' })).toBeNull();
    expect(within(scroll()).getByTestId('write-status')).toBeTruthy();
    expect(scroll().props.scrollEnabled).toBe(true);
    await press('Tự viết');
    expect(scroll().props.scrollEnabled).toBe(false);
    const title = StyleSheet.flatten(screen.getByRole('header', { name: 'Viết 十 shí' }).props.style);
    expect(title.lineHeight / title.fontSize).toBeGreaterThanOrEqual(1.5);
    const tool = StyleSheet.flatten(screen.getByText('Ẩn mẫu').props.style);
    expect(tool.lineHeight / tool.fontSize).toBeGreaterThanOrEqual(1.6);
  });

  // Yoga sizes aspectRatio from the unclamped width: a cap beside it made the grid taller than wide on iOS.
  it('stays square: the width cap sits around the board, not beside its aspect ratio', async () => {
    await openBoard();
    const board = StyleSheet.flatten(screen.getByTestId('write-board').props.style);
    expect(board).toMatchObject({ aspectRatio: 1, width: '100%' });
    expect(board.maxWidth).toBeUndefined();
    const cap = StyleSheet.flatten(screen.getByTestId('write-board').parent?.props.style);
    expect(cap.maxWidth).toBeGreaterThan(0);
    expect(cap.maxWidth).toBeLessThanOrEqual(340);
  });

  it('names the dialog, the board and the buttons, and plays one stroke after another', async () => {
    await openBoard();
    expect(screen.getByRole('header', { name: 'Viết 十 shí' })).toBeTruthy();
    expect(screen.getByLabelText('Lưới chữ điền và chữ 十, 2 nét')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('write-board').props.style)).toMatchObject({ aspectRatio: 1 });
    expect(StyleSheet.flatten(screen.getByText('十').props.style)).toMatchObject({ fontFamily: font.cnSerif, includeFontPadding: false });
    expect(button('Xem viết').props.accessibilityState).toMatchObject({ selected: true });
    expect(button('Tự viết').props.accessibilityState).toMatchObject({ selected: false });
    expect(status()).toBe('Nét 1/2');
    expect([count('ghost'), count('done'), count('anim'), count('hint')]).toEqual([2, 0, 1, 0]);
    expect(claims()).toBe(false);
    await tick(499);
    expect(status()).toBe('Nét 1/2');
    await tick(1);
    expect(status()).toBe('Nét 2/2');
    expect([count('done'), count('anim')]).toEqual([1, 1]);
    await tick(500);
    expect(status()).toBe('Xong 2/2 nét');
    expect([count('done'), count('anim')]).toEqual([2, 0]);
    expect(screen.getByTestId('write-status').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByTestId('write-message').props.accessibilityLiveRegion).toBe('polite');
    await press('Xem viết');
    expect(status()).toBe('Nét 1/2');
  });

  it('animates the dash of the playing stroke for 500 ms inside the clip of that stroke', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await openBoard();
    expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, duration: 500, useNativeDriver: false }));
    expect(count('anim-clip')).toBe(1);
    timing.mockRestore();
  });

  it('writes stroke by stroke with a hint, a message and a shake on a miss', async () => {
    await openBoard();
    const shake = jest.spyOn(Animated, 'sequence');
    await press('Tự viết');
    expect(button('Tự viết').props.accessibilityState).toMatchObject({ selected: true });
    expect(status()).toBe('Nét 1/2');
    expect(message()).toBe('Viết nét 1 trên 2');
    expect([count('hint'), count('anim')]).toEqual([1, 0]);
    expect(claims()).toBe(true);

    expect(await draw(V)).toBe(1); // the second stroke first: wrong order
    expect(count('ink')).toBe(0);
    expect(status()).toBe('Nét 1/2');
    expect(message()).toBe('Chưa khớp, thử lại nét này');
    expect(shake).toHaveBeenCalledTimes(1);

    await draw(H);
    expect(status()).toBe('Nét 2/2');
    expect(message()).toBe('Đúng. Nét 2');
    await draw(V);
    expect(status()).toBe('Xong 2/2 nét');
    expect(message()).toBe('Viết xong chữ');
    expect([count('done'), count('hint')]).toEqual([2, 0]);
    expect(claims()).toBe(false);
    shake.mockRestore();
  });

  it('rejects a tap and drops the ink when the system takes the gesture', async () => {
    await openBoard();
    await press('Tự viết');
    const touch = {
      nativeEvent: { locationX: 100, locationY: 200, touches: [{}] },
      touchHistory: {
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 0,
        mostRecentTimeStamp: 1,
        touchBank: [{ touchActive: true, currentPageX: 100, currentPageY: 200, currentTimeStamp: 1 }],
      },
    };
    await act(async () => void surface().props.onResponderGrant(touch));
    expect(surface().props.onResponderTerminationRequest(touch)).toBe(false);
    await act(async () => void surface().props.onResponderTerminate(touch));
    await act(async () => void surface().props.onResponderRelease(touch));
    expect(message()).toBe('Viết nét 1 trên 2');
    await act(async () => void surface().props.onResponderGrant(touch));
    await act(async () => void surface().props.onResponderRelease(touch));
    expect(message()).toBe('Chưa khớp, thử lại nét này');
  });

  it('moves to the next character of a word by itself after 700 ms', async () => {
    await openBoard('十人');
    await press('Tự viết');
    expect(status()).toBe('Chữ 1/2 · Nét 1/2');
    await draw(H);
    await draw(V);
    expect(status()).toBe('Chữ 1/2 · Xong 2/2 nét');
    expect(message()).toBe('Viết xong chữ 十');
    await tick(699);
    expect(status()).toBe('Chữ 1/2 · Xong 2/2 nét');
    await tick(1);
    expect(status()).toBe('Chữ 2/2 · Nét 1/2');
    expect(message()).toBe('Chữ 2/2. Viết nét 1 trên 2');
    expect(screen.getByLabelText('Lưới chữ điền và chữ 人, 2 nét')).toBeTruthy();
    await draw(H);
    await draw(V);
    expect(message()).toBe('Viết xong chữ');
    await tick(2000);
    expect(status()).toBe('Chữ 2/2 · Xong 2/2 nét');
  });

  it('picks a character of the word with the chips (mockup README: chip chọn chữ), from its first stroke', async () => {
    await openBoard('十人');
    expect(screen.getByLabelText('Chọn chữ trong bài để luyện viết')).toBeTruthy();
    expect(screen.getByRole('button', { name: '十', selected: true })).toBeTruthy();
    await press('Tự viết');
    await draw(H);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: '人' })));
    expect(status()).toBe('Chữ 2/2 · Nét 1/2');
    expect(screen.getByRole('button', { name: '人', selected: true })).toBeTruthy();
    expect(screen.getByLabelText('Lưới chữ điền và chữ 人, 2 nét')).toBeTruthy();
  });

  it('has no chips for a word of one character', async () => {
    await openBoard('十');
    expect(screen.queryByLabelText('Chọn chữ trong bài để luyện viết')).toBeNull();
  });

  it('Tự viết starts the character over; Ẩn mẫu hides the faint glyph', async () => {
    await openBoard();
    await press('Tự viết');
    await draw(H);
    await press('Tự viết');
    expect(status()).toBe('Nét 1/2');
    await press('Ẩn mẫu');
    expect(button('Hiện mẫu').props.accessibilityState).toMatchObject({ selected: true });
    expect(count('ghost')).toBe(0);
    await press('Hiện mẫu');
    expect(count('ghost')).toBe(2);
  });

  it('shows every stroke at once, without animation or shake, when the OS reduces motion', async () => {
    reduced = true;
    const timing = jest.spyOn(Animated, 'timing');
    const shake = jest.spyOn(Animated, 'sequence');
    await openBoard();
    expect(status()).toBe('Xong 2/2 nét');
    expect([count('done'), count('anim')]).toEqual([2, 0]);
    await press('Tự viết');
    await draw(V);
    expect(message()).toBe('Chưa khớp, thử lại nét này');
    expect(timing).not.toHaveBeenCalled();
    expect(shake).not.toHaveBeenCalled();
    timing.mockRestore();
    shake.mockRestore();
  });

  it('announces the status and the message on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await openBoard();
    await press('Tự viết');
    expect(announce).toHaveBeenLastCalledWith('Nét 1/2. Viết nét 1 trên 2');
    await draw(V);
    expect(announce).toHaveBeenLastCalledWith('Nét 1/2. Chưa khớp, thử lại nét này');
    await draw(H);
    expect(announce).toHaveBeenLastCalledWith('Nét 2/2. Đúng. Nét 2');
  });

  it('Q365: Make Me a Hanzi data carries the Arphic credit line and both links', async () => {
    await openBoard('十', words('十', [
      {
        code: 'MAKEMEAHANZI_GRAPHICS',
        name: 'Make Me a Hanzi – dữ liệu nét chữ (graphics.txt)',
        license: 'Arphic Public License',
        attribution: 'không dùng câu này',
        referenceUrl: 'https://github.com/skishore/makemeahanzi',
      },
    ]));
    expect(screen.getByTestId('write-credit')).toHaveTextContent(
      'Dữ liệu nét chữ: Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / UKai, Arphic Public License',
    );
    expect(screen.queryByText(/không dùng câu này/)).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Make Me a Hanzi' }));
    await fireEvent.press(screen.getByRole('link', { name: 'Arphic Public License' }));
    expect(openURL.mock.calls).toEqual([
      ['https://github.com/skishore/makemeahanzi'],
      ['https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/APL/english/ARPHICPL.TXT'],
    ]);
  });

  it('links another source only when it has a referenceUrl (the loader keeps http(s) only)', async () => {
    await openBoard('十', words('十', [
      { code: 'A', name: null, license: null, attribution: 'Có liên kết', referenceUrl: 'https://example.test/a' },
      { code: 'B', name: null, license: null, attribution: 'Nguồn nét', referenceUrl: null },
    ]), null);
    expect(screen.getByRole('header', { name: 'Viết 十' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('Nguồn nét')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Có liên kết' }));
    expect(openURL).toHaveBeenCalledWith('https://example.test/a');
  });

  it('closes from the close button and the system back request', async () => {
    const { onClose } = await openBoard();
    await press('Đóng bảng viết');
    await act(async () => void screen.container.queryAll((node) => node.type === 'Modal')[0]?.props.onRequestClose());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('clears the stroke timer and the next-character timer on unmount', async () => {
    const set = jest.spyOn(globalThis, 'setTimeout');
    const clear = jest.spyOn(globalThis, 'clearTimeout');
    const pending = (ms: number) => set.mock.results.filter((_, i) => set.mock.calls[i]?.[1] === ms).at(-1)?.value;
    const playing = await openBoard('十十');
    const stroke = pending(500);
    expect(stroke).toBeDefined();
    await playing.view.unmount();
    expect(clear).toHaveBeenCalledWith(stroke);

    const { view } = await openBoard('十十');
    await press('Tự viết');
    await draw(H);
    await draw(V);
    const next = pending(700);
    expect(next).toBeDefined();
    await view.unmount();
    expect(clear).toHaveBeenCalledWith(next);
    set.mockRestore();
    clear.mockRestore();
  });
});
