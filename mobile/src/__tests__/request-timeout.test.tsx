import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { fetchCurrentLegalDocuments } from '../api/legal';
import SignInScreen from '../app/sign-in';
import { AUTH_MESSAGES } from '../auth/auth-messages';
import { createAuthSession, type TokenStorage } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true, canDismiss: () => false },
  useLocalSearchParams: () => ({}),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

// Never settles unless aborted: what Wi-Fi off or a silently dropped TCP connection looks like.
const hang = jest.fn(
  (_input: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }),
);
const storage: TokenStorage = { getItem: async () => null, setItem: async () => undefined, deleteItem: async () => undefined };
const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('request timeout on screen (M7.7b-UI)', () => {
  it('sign-in shows the network error after 15 s and the button works again', async () => {
    const session = createAuthSession({ baseUrl: 'https://api.test', fetchFn: hang, storage });
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider session={session}>
          <SignInScreen />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'secret1');
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(screen.queryByText(AUTH_MESSAGES.network)).toBeNull();

    await act(() => jest.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText(AUTH_MESSAGES.network)).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Đăng nhập' });
    expect(button.props.accessibilityState?.disabled).toBeFalsy();

    await fireEvent.press(button);
    expect(hang).toHaveBeenCalledTimes(2);
  });

  it('the public legal request also gives up after 15 s', async () => {
    const result = fetchCurrentLegalDocuments('https://api.test', hang);
    const assertion = expect(result).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(15_000);
    await assertion;
  });
});
