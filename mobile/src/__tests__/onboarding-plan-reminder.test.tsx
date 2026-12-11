import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingPlanScreen from '../app/onboarding/plan';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const session: AuthSession = {
  getStatus: () => 'signed-in',
  subscribe: () => () => undefined,
  restore: jest.fn(),
  login: jest.fn(),
  register: jest.fn(),
  request: jest.fn(async () => new Response(JSON.stringify({ success: true, data: null, meta }), { status: 200 })),
  logout: jest.fn(),
};
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

// Q464 (M2.B7): the reminder line names the email and the chosen time.
describe('onboarding plan reminder line (Q464)', () => {
  it('says the email comes at the chosen time', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider session={session}>
          <OnboardingPlanScreen />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    expect(await screen.findByText('Chúng tôi sẽ nhắc bạn học qua email lúc 19:00.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '07:00' }));
    expect(await screen.findByText('Chúng tôi sẽ nhắc bạn học qua email lúc 07:00.')).toBeTruthy();
    expect(screen.queryByText(/khi tính năng ra mắt/)).toBeNull();
  });
});
