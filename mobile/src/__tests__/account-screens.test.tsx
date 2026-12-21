/** Hồ sơ, its settings, the consent gate and the legal texts on the mint canvas (M-P2; Q549, Q551): what rises, what gives under the finger, what waits. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ConsentScreen from '../app/consent';
import NotificationsScreen from '../app/notifications';
import PrivacyScreen from '../app/privacy';
import ProfileTab from '../app/profile';
import { SessionProvider } from '../auth/session-context';
import { useReducedMotion } from '../ui/use-reduced-motion';
import { CONSENTS, fakeSession, ok, profileServer } from '../../test-support/profile-fixtures';

jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, status: 'granted' })),
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const flush = () => act(async () => undefined);
const BLOCKED = ['terms', 'privacy'].map((type) => ({ type, status: 'blocked', version: '1.0', sha256: 'a'.repeat(64), effectiveAt: '2026-12-01T00:00:00.000Z', deadline: null }));
let timing: jest.SpyInstance;
let loop: jest.SpyInstance;
const rises = () => timing.mock.calls.map(([, config]) => config as { duration: number; delay?: number; toValue: number }).filter(({ duration, toValue }) => duration === 200 && toValue === 1);

async function show(ui: ReactNode, reduced: boolean, ...server: Parameters<typeof profileServer>) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  await renderHook(() => useReducedMotion());
  await flush();
  timing = jest.spyOn(Animated, 'timing');
  loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  const shown = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={fakeSession(profileServer(...server).request)}>{ui}</SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  return shown;
}
const plain: Parameters<typeof profileServer>[0] = () => undefined;
const consent: Parameters<typeof profileServer>[0] = (call) => (call.path === CONSENTS ? ok({ documents: BLOCKED, optional: [] }) : undefined);
afterEach(() => jest.restoreAllMocks());

describe('the parts of a screen', () => {
  const screens: [string, ReactNode, number[], Parameters<typeof profileServer>[0]][] = [
    ['Hồ sơ', <ProfileTab key="p" />, [0, 60, 120, 180, 240, 300], plain],
    ['Tùy chọn thông báo', <NotificationsScreen key="n" />, [0], plain],
    ['the consent gate', <ConsentScreen key="c" />, [0, 60, 120, 180, 240], consent],
    ['Chính sách bảo mật', <PrivacyScreen key="l" />, [0], plain],
  ];
  it.each(screens)('%s: they rise one after the other', async (_name, ui, delays, server) => {
    await show(ui, false, server);
    expect(rises().map(({ delay }) => delay).sort((a = 0, b = 0) => a - b)).toEqual(delays);
  });
  it.each(screens)('%s: nothing moves with reduced motion', async (_name, ui, _delays, server) => {
    await show(ui, true, server);
    expect(timing).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
  });
});

it('the title of a tab or a gate stands on the mint bar, without a way back', async () => {
  await show(<ProfileTab />, true);
  const title = screen.getByRole('header', { name: 'Hồ sơ' });
  expect(flat(title).color).toBe('#0b1c46');
  expect(flat(title.parent as never)).toMatchObject({ backgroundColor: '#f7fcfa', borderBottomWidth: 1 });
  expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull();
});

it('a row and an hour give under the finger', async () => {
  await show(<ProfileTab />, false);
  timing.mockClear();
  await fireEvent(screen.getByRole('button', { name: /^Sổ từ\./ }), 'pressIn');
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.97, duration: 150 }));
  await show(<NotificationsScreen />, false);
  timing.mockClear();
  await fireEvent(screen.getByRole('radio', { name: '19:00' }), 'pressIn');
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.97, duration: 150 }));
});

it('a block of Hồ sơ still on its way breathes, as the other skeletons', async () => {
  await show(<ProfileTab />, false, (call) => (call.path === '/auth/me' ? new Promise<Response>(() => undefined) : undefined));
  expect(loop).toHaveBeenCalled();
  expect(screen.getByRole('progressbar')).toBeTruthy();
});

describe('the consent gate', () => {
  it('its long title wraps at large text: nothing stands beside it', async () => {
    await show(<ConsentScreen />, true, consent);
    const title = screen.getByRole('header', { name: 'Điều khoản & quyền riêng tư' });
    expect(title.props.numberOfLines).toBeUndefined();
    expect(title.parent?.children).toHaveLength(1);
  });

  it('draws no line above the first row of the card of rights; Hồ sơ has rows above it', async () => {
    const line = () => flat(screen.getByRole('button', { name: /^Xuất dữ liệu\./ })).borderTopWidth;
    const { unmount } = await show(<ConsentScreen />, true, consent);
    expect(line()).toBeUndefined();
    await unmount();
    await show(<ProfileTab />, true);
    expect(line()).toBe(1);
  });

  const agree = () => screen.getByRole('button', { name: 'Đồng ý và tiếp tục' });
  it('its button says it is off until the box is ticked; pressed, it says why', async () => {
    await show(<ConsentScreen />, true, consent);
    const agree = () => screen.getByRole('button', { name: 'Đồng ý và tiếp tục' });
    expect(agree().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(agree());
    expect(screen.getByText('Tick ô xác nhận để đồng ý.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(agree().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('on Android says the box turned on and off, which TalkBack does not read by itself (review M-P6)', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      await show(<ConsentScreen />, true, consent);
      await fireEvent.press(screen.getByRole('checkbox'));
      expect(say).toHaveBeenLastCalledWith('Đã chọn');
      await fireEvent.press(screen.getByRole('checkbox'));
      expect(say).toHaveBeenLastCalledWith('Đã bỏ chọn');
    } finally {
      Platform.OS = os;
      say.mockRestore();
    }
  });

  it('says it is saving, with a spinner, and takes no second press', async () => {
    const accept = jest.fn(() => new Promise<Response>(() => undefined));
    await show(<ConsentScreen />, true, (call) => (call.path.endsWith('/accept') ? accept() : consent(call)));
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(agree());
    const saving = screen.getByRole('button', { name: 'Đang lưu…' });
    expect(saving.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('button-busy')).toBeTruthy();
    await fireEvent.press(saving);
    expect(accept).toHaveBeenCalledTimes(1);
  });
});

it('Đăng xuất says it is on its way, and takes no second press', async () => {
  await show(<ProfileTab />, true, (call) => (call.path === '/users/me/reminder-device' ? new Promise<Response>(() => undefined) : undefined));
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng xuất' }));
  expect(screen.getByRole('button', { name: 'Đang đăng xuất…' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
});
