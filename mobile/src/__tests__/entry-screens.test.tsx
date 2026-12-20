/** The way into the app on the mint canvas (M-P1; Q549, Q551): 汉路 is written once, parts rise one after the other, a form says it is sending. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OAuthReturnScreen from '../app/auth/oauth';
import ForgotPasswordScreen from '../app/forgot-password';
import SessionExpiredScreen from '../app/session-expired';
import SignInScreen from '../app/sign-in';
import WelcomeScreen from '../app/welcome';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { useReducedMotion } from '../ui/use-reduced-motion';

const mockParams: { code?: string } = {};
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }, useLocalSearchParams: () => mockParams }));
jest.mock('expo-linking', () => ({ createURL: (to: string) => `hanlo://${to}` }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
const never = () => new Promise<never>(() => undefined);
const session: AuthSession = {
  getStatus: () => 'signed-out',
  subscribe: () => () => undefined,
  restore: jest.fn(never),
  login: jest.fn(never),
  register: jest.fn(never),
  request: jest.fn(never),
  logout: jest.fn(never),
  completeOAuth: jest.fn(never),
};
const show = (ui: ReactNode) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>{ui}</SessionProvider>
    </SafeAreaProvider>,
  );
let timing: jest.SpyInstance;
const rises = () =>
  timing.mock.calls.map(([, config]) => config as { duration: number; delay?: number; useNativeDriver: boolean }).filter((config) => config.useNativeDriver && config.duration === 200);

/** The phone's setting already known, as the root layout makes it. */
async function phone(reduced: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  await renderHook(() => useReducedMotion());
  await act(async () => undefined);
  timing = jest.spyOn(Animated, 'timing');
}
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete mockParams.code;
});

const TOTAL = 5 + 13;
const hidden = { includeHiddenElements: true };
const count = (id: string) => screen.queryAllByTestId(id, hidden).length;

describe('汉路 on the welcome screen', () => {
  it('is written stroke by stroke, once, in under 5 seconds (WCAG 2.2.2)', async () => {
    await phone(false);
    jest.useFakeTimers();
    await show(<WelcomeScreen />);
    expect([count('ink'), count('anim'), count('ghost')]).toEqual([0, 1, TOTAL]);
    await act(async () => void jest.advanceTimersByTime(200));
    expect([count('ink'), count('anim')]).toEqual([1, 1]);
    for (let i = 0; i < TOTAL; i += 1) await act(async () => void jest.advanceTimersByTime(200));
    expect([count('ink'), count('anim'), count('ghost')]).toEqual([TOTAL, 0, 0]);
    const calls = timing.mock.calls.length;
    await act(async () => void jest.advanceTimersByTime(10_000));
    expect(timing.mock.calls).toHaveLength(calls);
  });

  it('is there at once when the phone asks for less motion', async () => {
    await phone(true);
    await show(<WelcomeScreen />);
    expect([count('ink'), count('anim'), count('ghost')]).toEqual([TOTAL, 0, 0]);
    expect(timing).not.toHaveBeenCalled();
  });

  it('says nothing to a screen reader, as the drawing', async () => {
    await phone(true);
    await show(<WelcomeScreen />);
    expect(screen.queryAllByTestId('ink')).toHaveLength(0);
    expect(screen.getByRole('header', { name: 'Hán Lộ' })).toBeTruthy();
  });
});

describe('the parts of a screen', () => {
  const screens: [string, ReactNode, number[]][] = [
    ['welcome', <WelcomeScreen key="w" />, [0, 60, 120]],
    ['sign-in', <SignInScreen key="i" />, [0, 60, 120, 180]],
    ['forgot-password', <ForgotPasswordScreen key="f" />, [0, 60]],
    ['session-expired', <SessionExpiredScreen key="s" />, [0]],
  ];
  it.each(screens)('%s: they rise one after the other', async (_name, ui, delays) => {
    await phone(false);
    await show(ui);
    expect(rises().map(({ delay }) => delay)).toEqual(delays);
  });
  it.each(screens)('%s: nothing moves with reduced motion', async (_name, ui) => {
    await phone(true);
    await show(ui);
    expect(timing).not.toHaveBeenCalled();
  });
});

describe('while a form is being sent', () => {
  it('sign-in: the button is busy, and shows it', async () => {
    await phone(true);
    await show(<SignInScreen />);
    expect(screen.queryByTestId('button-busy')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'secret-1');
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' })));
    expect(screen.getByRole('button', { name: 'Đang đăng nhập…' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('button-busy')).toBeTruthy();
    // Not the 50% of a disabled button: its words are the news.
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Đang đăng nhập…' }).props.style as never)).not.toHaveProperty('opacity');
  });

  it('forgot-password: the words stay, so the sign is all there is', async () => {
    await phone(true);
    let answer: (response: Response) => void = () => undefined;
    globalThis.fetch = jest.fn(() => new Promise((resolve) => (answer = resolve))) as typeof fetch;
    await show(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Gửi liên kết' })));
    expect(screen.getByRole('button', { name: 'Gửi liên kết' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('button-busy')).toBeTruthy();
    // Answered, so that the request leaves no timer behind.
    await act(async () => answer({ ok: true, status: 204 } as Response));
    expect(screen.queryByTestId('button-busy')).toBeNull();
  });

  it('the return from Google or Facebook shows a spinner beside its words', async () => {
    await phone(true);
    mockParams.code = 'h'.repeat(43);
    await show(<OAuthReturnScreen />);
    expect(screen.getByText('Đang đăng nhập…')).toBeTruthy();
    expect(screen.getByTestId('oauth-busy', hidden)).toBeTruthy();
  });
});

it('the session dialog stands on the scrim as the other dialogs do', async () => {
  await phone(true);
  await show(<SessionExpiredScreen />);
  const style = StyleSheet.flatten(screen.getByTestId('session-dialog').props.style) as Record<string, unknown>;
  expect(style).toMatchObject({ backgroundColor: '#ffffff', shadowColor: '#0b3c32', elevation: 8 });
});
