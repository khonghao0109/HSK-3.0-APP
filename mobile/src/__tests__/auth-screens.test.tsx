import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import SignInScreen from '../app/sign-in';
import SignUpScreen from '../app/sign-up';
import { ApiError, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-02T00:00:00.000Z' };
const terms = { type: 'terms', version: 'v1', sha256: 'a'.repeat(64), effectiveAt: '2026-12-01T00:00:00.000Z' };

function fakeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    getStatus: () => 'signed-out',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(async () => undefined),
    register: jest.fn(async () => undefined),
    request: jest.fn(),
    logout: jest.fn(),
    ...overrides,
  };
}

function mockLegal(documents: unknown[]) {
  globalThis.fetch = jest.fn(async () =>
    new Response(JSON.stringify({ success: true, data: documents, meta }), { status: 200 }),
  ) as typeof fetch;
}

const wrap = async (session: AuthSession, ui: ReactNode) =>
  render(<SessionProvider session={session}>{ui}</SessionProvider>);

describe('sign-up consent (Q188, like the web)', () => {
  it('shows no checkbox when no legal version is current', async () => {
    mockLegal([]);
    await wrap(fakeSession(), <SignUpScreen />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tạo tài khoản' })).toBeEnabled();
  });

  it('requires the tick and sends acceptedDocuments when a version is current', async () => {
    mockLegal([terms]);
    const session = fakeSession();
    await wrap(session, <SignUpScreen />);
    const checkbox = await screen.findByRole('checkbox');
    expect(screen.getByRole('button', { name: 'Tạo tài khoản' })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Email'), 'new@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'longpass1');
    await fireEvent.press(checkbox);
    await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() =>
      expect(session.register).toHaveBeenCalledWith({
        email: 'new@b.vn',
        password: 'longpass1',
        acceptedDocuments: [{ type: 'terms', version: 'v1', sha256: 'a'.repeat(64) }],
      }),
    );
  });

  it('keeps the legal links out of the checkbox, so a screen reader reaches them (MB-02)', async () => {
    mockLegal([terms]);
    await wrap(fakeSession(), <SignUpScreen />);
    const checkbox = await screen.findByRole('checkbox');
    expect(within(checkbox).queryByRole('link')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Chính sách bảo mật' }));
    expect(router.push).toHaveBeenLastCalledWith('/privacy');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await fireEvent.press(screen.getByText('Tôi đã đọc và đồng ý với ', { normalizer: (text) => text }));
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('on Android says the agreement box turned on, which TalkBack does not read by itself (review M-P6)', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      mockLegal([terms]);
      await wrap(fakeSession(), <SignUpScreen />);
      await fireEvent.press(await screen.findByRole('checkbox'));
      expect(say).toHaveBeenLastCalledWith('Đã chọn');
    } finally {
      Platform.OS = os;
      say.mockRestore();
    }
  });

  it('on Android says the flip made by the agreement sentence, once each time', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      mockLegal([terms]);
      await wrap(fakeSession(), <SignUpScreen />);
      const sentence = await screen.findByText('Tôi đã đọc và đồng ý với ', { normalizer: (text) => text });
      await fireEvent.press(sentence);
      expect(screen.getByRole('checkbox')).toBeChecked();
      expect(say.mock.calls.filter(([text]) => text === 'Đã chọn')).toHaveLength(1);
      await fireEvent.press(sentence);
      expect(screen.getByRole('checkbox')).not.toBeChecked();
      expect(say).toHaveBeenLastCalledWith('Đã bỏ chọn');
      expect(say.mock.calls.filter(([text]) => text === 'Đã bỏ chọn')).toHaveLength(1);
    } finally {
      Platform.OS = os;
      say.mockRestore();
    }
  });

  it('announces a taken email', async () => {
    mockLegal([]);
    const session = fakeSession({
      register: jest.fn(async () => {
        throw new ApiError(409, 'CONFLICT');
      }),
    });
    await wrap(session, <SignUpScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'longpass1');
    await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email này đã được đăng ký.');
  });
});

describe('sign-in errors', () => {
  it('reads out wrong credentials and stays on the screen', async () => {
    const session = fakeSession({
      login: jest.fn(async () => {
        throw new ApiError(401, 'UNAUTHORIZED');
      }),
    });
    await wrap(session, <SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'secret1');
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng.');
  });
});

describe('sign-in: Quên mật khẩu? (Q530)', () => {
  it('opens its screen instead of saying the feature is coming', async () => {
    await wrap(fakeSession(), <SignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Quên mật khẩu?' }));
    expect(router.push).toHaveBeenLastCalledWith('/forgot-password');
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });
});

describe('sign-in: Return before the typing has rendered', () => {
  it('signs in with the password the field holds', async () => {
    const session = fakeSession();
    await wrap(session, <SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    const password = screen.getByLabelText('Mật khẩu');
    await act(async () => password.props.onChangeText('test-passwor'));
    await act(async () => {
      password.props.onChangeText('test-password');
      password.props.onSubmitEditing({ nativeEvent: { text: 'test-password' } });
    });
    expect(session.login).toHaveBeenCalledWith({ email: 'a@b.vn', password: 'test-password' });
  });
});
