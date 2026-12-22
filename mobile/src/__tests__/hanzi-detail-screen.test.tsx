/** Chi tiết Hán tự (M3.4d; mockup hanzi.html without Cấu trúc and Phân tích cấu tạo, which have no data). */
import { AccessibilityInfo, Animated } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HanziScreen, { STROKE_STEP_MS } from '../app/dictionary/hanzi/[hanzi]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

/** What leaving the screen runs. */
let mockLeave: () => void = () => undefined;
const mockParams: { hanzi?: string } = { hanzi: '好' };
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => () => void) => {
    mockLeave = effect();
  },
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock } }>('expo-router');

const meta = { requestId: 'r', timestamp: '2026-12-12T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const missing = () => new Response(JSON.stringify({ success: false, error: { code: 'CHARACTER_NOT_FOUND', message: 'x' }, meta }), { status: 404 });
const entry = (id: number, pinyinTone: string, vi: string | null, level: string | null) => ({
  id, hanzi: '好', pinyin: 'hao', pinyinTone, meanings: [{ en: 'x', vi }], level, audio: null,
});
const stroke = (y: number) => `M 200 ${y} L 800 ${y} L 800 ${y + 40} Z`;
const HAO = {
  hanzi: '好',
  hanViet: 'hảo, hiếu' as string | null,
  strokeCount: 3 as number | null,
  radical: { hanzi: '女', hanViet: 'nữ', strokeCount: 3 } as { hanzi: string; hanViet: string; strokeCount: number } | null,
  strokes: [stroke(700), stroke(500), stroke(300)] as string[] | null,
  medians: null,
  strokeSource: { code: 'MAKEMEAHANZI_GRAPHICS', name: 'Make Me a Hanzi', version: 'v', license: 'Arphic Public License', attribution: 'x', referenceUrl: null } as object | null,
  entries: [entry(1, 'hao3', 'tốt', 'HSK 1'), entry(2, 'hao4', 'thích', 'HSK 4'), entry(3, 'Hao3', null, null)],
  words: [{ id: 9, hanzi: '你好', pinyin: 'ni hao', pinyinTone: 'ni3 hao3', meanings: [{ en: 'hello', vi: 'xin chào' }], level: 'HSK 1' }],
};
let answer: () => Response = () => ok(HAO);
const request = jest.fn(async (_path: string) => answer());
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

let reduced = false;
beforeEach(() => {
  jest.clearAllMocks();
  reduced = false;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => reduced);
  mockParams.hanzi = '好';
  answer = () => ok(HAO);
});
afterEach(() => jest.useRealTimers());

async function show() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <HanziScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const board = () => screen.getByTestId('hanzi-board').props.accessibilityLabel as string;

describe('Chi tiết Hán tự', () => {
  it('shows every HSK reading, the meaning, the level and the facts', async () => {
    await show();
    expect(request.mock.calls[0]?.[0]).toBe(`/dictionary/characters/${encodeURIComponent('好')}`);
    expect(screen.getByRole('header', { name: '好' })).toBeTruthy();
    expect(screen.getByText('hǎo, hào')).toBeTruthy();
    expect(screen.getByText('tốt; thích')).toBeTruthy();
    expect(screen.getByText('HSK 1')).toBeTruthy();
    expect(screen.getByLabelText('Âm Hán Việt: hảo, hiếu')).toBeTruthy();
    expect(screen.getByLabelText('Bộ thủ: 女 (nữ) · 3 nét')).toBeTruthy();
    expect(screen.getByLabelText('Số nét: 3 nét')).toBeTruthy();
    expect(screen.getByTestId('write-credit')).toBeTruthy();
    expect(screen.queryByText(/Cấu trúc|cấu tạo/)).toBeNull();
  });

  it('a tap on a stroke moves the board to it', async () => {
    await show();
    expect(board()).toBe('Nét 1 trên 3 của chữ 好');
    await press('Nét 2');
    expect(board()).toBe('Nét 2 trên 3 của chữ 好');
    expect(['done', 'now', 'next'].map((state) => screen.getAllByTestId(`hanzi-stroke-${state}`).length)).toEqual([1, 1, 1]);
  });

  it('plays the strokes from the first to the last and then says so', async () => {
    await show();
    await press('Nét 3');
    jest.useFakeTimers();
    await press('Phát hoạt hình');
    expect(board()).toMatch(/^Nét 1/);
    for (const n of [2, 3]) {
      await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
      expect(board()).toMatch(new RegExp(`^Nét ${n}`));
    }
    await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
    expect(screen.getByLabelText('Phát hoạt hình')).toBeTruthy();
    expect(screen.getByText('Đã phát xong 3 nét của chữ 好')).toBeTruthy();
  });

  it('with reduced motion shows every stroke at once; a tap still chooses one', async () => {
    reduced = true;
    await show();
    jest.useFakeTimers();
    await press('Phát hoạt hình');
    expect(board()).toMatch(/^Nét 3/);
    expect(screen.queryByTestId('hanzi-stroke-next')).toBeNull();
    expect(screen.getByLabelText('Phát hoạt hình')).toBeTruthy();
    expect(screen.getByText('Đã phát xong 3 nét của chữ 好')).toBeTruthy();
    await press('Nét 1');
    await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS * 5));
    expect(board()).toMatch(/^Nét 1/);
  });

  it('stops stepping when reduced motion is turned on while the strokes play', async () => {
    // Every listener hears the change: the screen is not the only one asking (its PressScale buttons do too).
    const handlers: ((on: boolean) => void)[] = [];
    const turnOn = (on: boolean) => handlers.forEach((handler) => handler(on));
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((name, handler) => {
      if (name === 'reduceMotionChanged') handlers.push(handler as (on: boolean) => void);
      return { remove: () => undefined } as ReturnType<typeof AccessibilityInfo.addEventListener>;
    });
    await show();
    jest.useFakeTimers();
    await press('Phát hoạt hình');
    expect(board()).toMatch(/^Nét 1/);
    await act(async () => turnOn(true));
    await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
    expect(board()).toMatch(/^Nét 3/);
  });

  it('plays nothing by itself until the OS has answered', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise<boolean>(() => undefined));
    await show();
    await press('Phát hoạt hình');
    expect(board()).toMatch(/^Nét 3/);
  });

  it('stops the strokes when another screen covers it', async () => {
    await show();
    jest.useFakeTimers();
    await press('Phát hoạt hình');
    await act(async () => mockLeave());
    await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS * 5));
    expect(board()).toMatch(/^Nét 1/);
    expect(screen.queryByText(/Đã phát xong/)).toBeNull();
  });

  describe('along the brush path (Q570)', () => {
    // Brush paths of 600 units: a dash of 760 with the round caps.
    const WITH_MEDIANS = { ...HAO, medians: [700, 500, 300].map((y) => [[200, y + 20], [800, y + 20]]) };
    const count = (id: string) => screen.queryAllByTestId(id).length;
    beforeEach(() => {
      answer = () => ok(WITH_MEDIANS);
    });

    it('draws each stroke along its median, clipped to the stroke, for the step of 800 ms', async () => {
      const timing = jest.spyOn(Animated, 'timing');
      await show();
      expect(count('anim')).toBe(0);
      jest.useFakeTimers();
      await press('Phát hoạt hình');
      expect(count('anim-clip')).toBe(1);
      const brush = screen.getByTestId('anim');
      expect(brush.props.d).toBe('M 200 720 L 800 720');
      expect(brush.props.strokeDasharray).toEqual([760, 760]);
      expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, duration: STROKE_STEP_MS, useNativeDriver: false }));
      // The stroke being drawn is not shown whole underneath.
      expect(['done', 'now', 'next'].map((state) => count(`hanzi-stroke-${state}`))).toEqual([0, 0, 3]);
      await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
      expect(screen.getByTestId('anim').props.d).toBe('M 200 520 L 800 520');
      expect(['done', 'now', 'next'].map((state) => count(`hanzi-stroke-${state}`))).toEqual([1, 0, 2]);
      await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
      await act(async () => void jest.advanceTimersByTime(STROKE_STEP_MS));
      expect(count('anim')).toBe(0);
      expect(['done', 'now', 'next'].map((state) => count(`hanzi-stroke-${state}`))).toEqual([2, 1, 0]);
      timing.mockRestore();
    });

    it('"Dừng hoạt hình", a tap on a stroke and leaving stop the drawing', async () => {
      const stop = jest.fn();
      const timing = jest.spyOn(Animated, 'timing').mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() });
      await show();
      jest.useFakeTimers();
      await press('Phát hoạt hình');
      await press('Dừng hoạt hình');
      expect(stop).toHaveBeenCalledTimes(1);
      expect(count('anim')).toBe(0);
      await press('Phát hoạt hình');
      await press('Nét 2');
      expect(stop).toHaveBeenCalledTimes(2);
      expect(count('anim')).toBe(0);
      expect(board()).toMatch(/^Nét 2/);
      await press('Phát hoạt hình');
      await act(async () => void screen.unmount());
      expect(stop).toHaveBeenCalledTimes(3);
      timing.mockRestore();
    });

    it('with reduced motion shows every stroke at once and draws nothing', async () => {
      reduced = true;
      const timing = jest.spyOn(Animated, 'timing');
      await show();
      await press('Phát hoạt hình');
      expect(count('anim')).toBe(0);
      expect(timing).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: STROKE_STEP_MS }));
      expect(board()).toMatch(/^Nét 3/);
      timing.mockRestore();
    });
  });

  it('reads a toast out on iOS', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show();
    await press('Lưu chữ 好 vào yêu thích');
    expect(said).toHaveBeenCalledWith('Tính năng sắp ra mắt.');
  });

  it('"Luyện tập viết" opens the practice screen, a word opens its page', async () => {
    await show();
    await press('Luyện tập viết');
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/hanzi-writing', params: { hanzi: '好' } });
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: /^你好/ })));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/dictionary/[id]', params: { id: '9' } });
  });

  it('leaves out what a character has no data for', async () => {
    answer = () => ok({ ...HAO, hanViet: null, strokeCount: null, radical: null, strokes: null, strokeSource: null, entries: [], words: [] });
    await show();
    expect(screen.getByRole('header', { name: '好' })).toBeTruthy();
    for (const text of ['Âm Hán Việt', 'Bộ thủ', 'Số nét', 'Thứ tự nét', 'Từ chứa chữ 好']) expect(screen.queryByText(text)).toBeNull();
  });

  it('says so for an unknown character, and asks nothing for an address that is not one character', async () => {
    answer = missing;
    await show();
    expect(screen.getByText('Không tìm thấy Hán tự')).toBeTruthy();
    jest.clearAllMocks();
    mockParams.hanzi = '你好';
    await show();
    expect(request).not.toHaveBeenCalled();
  });
});
