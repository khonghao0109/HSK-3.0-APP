import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';

import OAuthReturnScreen from '../app/auth/oauth';
import { oauthErrorMessage } from '../auth/oauth-start';
import SignInScreen from '../app/sign-in';
import SignUpScreen from '../app/sign-up';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams: { code?: string; error?: string } = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `hanlo://${path}` }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));
const mockGoAfterSignIn = jest.fn(async () => undefined);
jest.mock('../learn/onboarding-api', () => ({ goAfterSignIn: (...args: unknown[]) => mockGoAfterSignIn(...(args as [])) }));

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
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
    beginOAuth: jest.fn(async () => 'https://accounts.example/auth'),
    completeOAuth: jest.fn(async () => undefined),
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

beforeEach(() => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  mockGoAfterSignIn.mockClear();
  delete mockParams.code;
  delete mockParams.error;
});
afterEach(() => jest.restoreAllMocks());

// M2.1e (Q451, Q452): Google/Facebook open the system browser; Apple stays "coming soon".
describe('mobile Google/Facebook buttons', () => {
  it('sign-in opens the provider page in the system browser with the app return URL', async () => {
    mockLegal([]);
    const session = fakeSession();
    await wrap(session, <SignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Google' }));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('https://accounts.example/auth'));
    expect(session.beginOAuth).toHaveBeenCalledWith({
      provider: 'google',
      intent: 'signin',
      returnUrl: 'hanlo://auth/oauth',
      acceptedDocuments: undefined,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Apple' }));
    expect(await screen.findByText('Tính năng sắp ra mắt.')).toBeTruthy();
    expect(session.beginOAuth).toHaveBeenCalledTimes(1);
  });

  it('sign-up asks for the consent tick first when a legal version is current (Q451)', async () => {
    mockLegal([terms]);
    const session = fakeSession();
    await wrap(session, <SignUpScreen />);
    await screen.findByRole('checkbox');
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Facebook' }));
    expect(await screen.findByText('Hãy đánh dấu đồng ý Điều khoản và Chính sách trước.')).toBeTruthy();
    expect(session.beginOAuth).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Facebook' }));
    await waitFor(() =>
      expect(session.beginOAuth).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'facebook', intent: 'signup', acceptedDocuments: [{ type: 'terms', version: 'v1', sha256: 'a'.repeat(64) }] }),
      ),
    );
  });
});

describe('hanlo://auth/oauth deep link', () => {
  it('shows the sentence for an error the server page sent back', async () => {
    mockParams.error = 'OAUTH_ACCOUNT_NOT_FOUND';
    const session = fakeSession();
    await wrap(session, <OAuthReturnScreen />);
    expect((await screen.findByRole('alert')).props.children).toBe(oauthErrorMessage('OAUTH_ACCOUNT_NOT_FOUND'));
    expect(oauthErrorMessage('OAUTH_ACCOUNT_NOT_FOUND')).toContain('chưa có trên Hán Lộ');
    expect(session.completeOAuth).not.toHaveBeenCalled();
  });

  it('trades a well-formed code for a session and continues like a sign-in', async () => {
    mockParams.code = 'h'.repeat(43);
    const session = fakeSession();
    await wrap(session, <OAuthReturnScreen />);
    await waitFor(() => expect(mockGoAfterSignIn).toHaveBeenCalledTimes(1));
    expect(session.completeOAuth).toHaveBeenCalledWith('h'.repeat(43));
  });

  it('refuses a malformed code without a request, and shows the failure when the exchange fails', async () => {
    mockParams.code = '../../evil';
    const first = fakeSession();
    const { unmount } = await wrap(first, <OAuthReturnScreen />);
    expect(screen.getByText('Đăng nhập không thành công. Vui lòng thử lại.')).toBeTruthy();
    expect(first.completeOAuth).not.toHaveBeenCalled();
    unmount();

    mockParams.code = 'h'.repeat(43);
    const failing = fakeSession({ completeOAuth: jest.fn(async () => Promise.reject(new Error('400'))) });
    await wrap(failing, <OAuthReturnScreen />);
    expect(await screen.findByText('Đăng nhập không thành công. Vui lòng thử lại.')).toBeTruthy();
    expect(mockGoAfterSignIn).not.toHaveBeenCalled();
  });

});
