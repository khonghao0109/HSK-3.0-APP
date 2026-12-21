/** The light bar over every screen and the sliding mark of the tab bar (M-F2a; Q551). */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppBar } from '../ui/app-bar';
import { AuthFrame } from '../ui/auth-chrome';
import { BarButton, DictionaryBar } from '../ui/dictionary-bar';
import { TabBar, type TabKey } from '../ui/tab-bar';
import { useReducedMotion } from '../ui/use-reduced-motion';

const asked: (string | undefined)[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style?: string }) => {
    asked.push(style);
    return null;
  },
}));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), back: jest.fn(), canGoBack: () => true } }));
const { router } = jest.requireMock<{ router: { replace: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = (ui: ReactElement) => render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
let timing: jest.SpyInstance;

/** The phone's setting already known, as the root layout makes it. */
async function phone(reduced: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  await renderHook(() => useReducedMotion());
  await act(async () => undefined);
  timing = jest.spyOn(Animated, 'timing');
}

beforeEach(() => {
  asked.length = 0;
  router.replace.mockClear();
});
afterEach(() => jest.restoreAllMocks());

describe('the bar of a screen', () => {
  const bars: [string, ReactElement][] = [
    ['AppBar', <AppBar key="a" title="Khoá học" backLabel="Quay lại" fallback="/home" />],
    ['DictionaryBar', <DictionaryBar key="d" title="Khoá học" onBack={jest.fn()} end={<BarButton icon="settings" label="Cài đặt" onPress={jest.fn()} />} />],
  ];

  it.each(bars)('%s is navy text on the mint canvas, with a line under it', async (_name, bar) => {
    await show(bar);
    const title = screen.getByRole('header', { name: 'Khoá học' });
    expect(flat(title).color).toBe('#0b1c46');
    expect(flat(title.parent as never)).toMatchObject({ backgroundColor: '#f7fcfa', borderBottomWidth: 1, borderBottomColor: '#d5e8e0' });
  });

  it.each([...bars, ['AuthFrame', <AuthFrame key="f" fallback="/welcome"><Text>x</Text></AuthFrame>] as [string, ReactElement]])(
    '%s asks for status bar icons that follow the theme itself',
    async (_name, bar) => {
      await show(bar);
      expect(asked).toEqual(['auto']);
    },
  );
});

describe('the mark of the tab bar', () => {
  const mark = () => flat(screen.getByTestId('tab-mark'));
  // The test window is 750 wide: the row is 480, a tab 96.
  const at = () => (mark().transform as [{ translateX: number }])[0].translateX;
  /** A press replaces the screen: the bar of the next one is a new component. */
  const go = async (from: TabKey, label: string, to: TabKey) => {
    const first = await show(<TabBar current={from} />);
    await fireEvent.press(screen.getByRole('tab', { name: label }));
    await first.unmount();
    timing.mockClear();
    await show(<TabBar current={to} />);
  };

  it('is drawn on the current tab at once when no tab was pressed', async () => {
    await phone(false);
    await show(<TabBar current="dictionary" />);
    expect(mark().width).toBe(96);
    expect(at()).toBe(192);
    expect(timing).not.toHaveBeenCalled();
  });

  it('slides from the tab that was left to the one that was pressed', async () => {
    await phone(false);
    await go('home', 'Ôn tập', 'review');
    expect(router.replace).toHaveBeenCalledWith('/review');
    expect(at()).toBe(0);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 288, duration: 300, useNativeDriver: true }));
  });

  it('slides once: a bar that comes later by another way is drawn in place', async () => {
    await phone(false);
    await go('home', 'Ôn tập', 'review');
    await screen.unmount();
    timing.mockClear();
    await show(<TabBar current="learn" />);
    expect(at()).toBe(96);
    expect(timing).not.toHaveBeenCalled();
  });

  it('is on the new tab at once with reduced motion', async () => {
    await phone(true);
    await go('home', 'Ôn tập', 'review');
    expect(at()).toBe(288);
    expect(timing).not.toHaveBeenCalled();
  });

  it('takes no touch and says nothing', async () => {
    await phone(false);
    await show(<TabBar current="home" />);
    expect(screen.getByTestId('tab-mark').props.pointerEvents).toBe('none');
    expect(screen.getByTestId('tab-mark').props.accessible).not.toBe(true);
  });
});
