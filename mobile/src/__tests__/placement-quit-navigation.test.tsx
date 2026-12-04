/** Leaving the placement test goes back to where it was entered from (M7.7c-F1): Hồ sơ, or else home. */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack, router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementTestScreen from '../app/onboarding/placement/test';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const attempt = {
  id: 7,
  status: 'in_progress',
  startedAt: meta.timestamp,
  expiresAt: meta.timestamp,
  serverNow: meta.timestamp,
  answeredCount: 0,
  maxQuestions: 20,
  question: { key: 'q1', index: 1, type: 'mcq', skill: 'reading', content: '题目', answers: { options: [{ id: 'o1', text: '喝' }] }, image: null },
};
let offline = false;
const fakeSession = {
  request: async (path: string) => {
    if (offline) throw new NetworkError();
    const data = path.endsWith('/abandon') ? { id: 7, status: 'abandoned' } : attempt;
    return new Response(JSON.stringify({ success: true, data, meta }));
  },
};

const TEST = '/onboarding/placement/test';
const open = (initialUrl: string) =>
  renderRouter(
    {
      _layout: () => (
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <SessionProvider session={fakeSession as never}>
            <Stack />
          </SessionProvider>
        </SafeAreaProvider>
      ),
      home: () => <Text>Trang chủ thử</Text>,
      profile: () => <Text>Hồ sơ thử</Text>,
      'onboarding/placement/index': () => <Text>Xác nhận thử</Text>,
      'onboarding/placement/result': () => <Text>Kết quả thử</Text>,
      'onboarding/placement/test/index': PlacementTestScreen,
    },
    { initialUrl },
  );

const go = async (move: () => void) => {
  await act(async () => move());
  await act(async () => undefined);
};
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await act(async () => undefined);
};
const quit = async () => {
  await press('Thoát bài kiểm tra');
  await press('Thoát');
};

beforeEach(() => (offline = false));

describe('leaving the placement test', () => {
  it('goes back to Hồ sơ when it was opened from there', async () => {
    await open('/profile');
    await go(() => router.push(TEST));
    await quit();
    expect(screen).toHavePathname('/profile');
    expect(router.canGoBack()).toBe(false);
  });

  it('goes back to Hồ sơ after "Làm lại" on a result opened from there', async () => {
    await open('/profile');
    await go(() => router.push('/onboarding/placement/result'));
    await go(() => router.replace(TEST));
    await quit();
    expect(screen).toHavePathname('/profile');
    expect(router.canGoBack()).toBe(false);
  });

  it('goes back to Hồ sơ when the test could not even load', async () => {
    offline = true;
    await open('/profile');
    await go(() => router.push(TEST));
    await press('Thoát bài kiểm tra');
    expect(screen).toHavePathname('/profile');
  });

  it('goes home when it was opened from onboarding, as before', async () => {
    await open('/onboarding/placement');
    await go(() => router.replace(TEST));
    await quit();
    expect(screen).toHavePathname('/home');
  });

  it('goes home when onboarding is still underneath', async () => {
    await open('/onboarding/placement');
    await go(() => router.push(TEST));
    await quit();
    expect(screen).toHavePathname('/home');
  });
});
