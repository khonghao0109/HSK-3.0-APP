import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileTab from '../app/profile';
import SignInScreen from '../app/sign-in';
import SignUpScreen from '../app/sign-up';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

// Records the order of stack operations: a reset must dismiss before it replaces.
const calls: string[] = [];
jest.mock('expo-router', () => ({
  router: {
    canDismiss: () => true,
    dismissAll: () => calls.push('dismissAll'),
    replace: (path: string) => calls.push(`replace ${path}`),
    push: (path: string) => calls.push(`push ${path}`),
    back: () => calls.push('back'),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };

function fakeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(async () => undefined),
    register: jest.fn(async () => undefined),
    // Onboarding lookup fails, so goAfterSignIn falls back to /home.
    request: jest.fn(async () => {
      throw new Error('offline');
    }),
    logout: jest.fn(async () => undefined),
    ...overrides,
  };
}

const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (session: AuthSession, ui: ReactNode) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>{ui}</SessionProvider>
    </SafeAreaProvider>,
  );

beforeEach(() => {
  calls.length = 0;
  globalThis.fetch = jest.fn(async () =>
    new Response(JSON.stringify({ success: true, data: [], meta }), { status: 200 }),
  ) as typeof fetch;
});

// K4 (Android Back): sign-in stacked over welcome, so Back from the next screen showed welcome.
describe('auth transitions start a fresh stack (K4)', () => {
  it('sign-in dismisses welcome/sign-in before going on', async () => {
    await wrap(fakeSession(), <SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'secret1');
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => expect(calls).toEqual(['dismissAll', 'replace /home']));
  });

  it('sign-up dismisses welcome/sign-up before onboarding', async () => {
    await wrap(fakeSession(), <SignUpScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'new@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'longpass1');
    await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() => expect(calls).toEqual(['dismissAll', 'replace /home']));
  });

  it('sign-out dismisses the signed-in screens before welcome', async () => {
    const me = { id: 1, email: 'a@b.vn', name: null, role: 'user', createdAt: meta.timestamp };
    const session = fakeSession({
      request: jest.fn(async () => new Response(JSON.stringify({ success: true, data: me, meta }), { status: 200 })),
    });
    await wrap(session, <ProfileTab />);
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(calls).toEqual(['dismissAll', 'replace /welcome']));
    expect(session.logout).toHaveBeenCalled();
  });
});
