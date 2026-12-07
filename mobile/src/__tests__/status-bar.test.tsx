import { render } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ConsentScreen from '../app/consent';
import CourseDetailScreen from '../app/courses/[code]';
import CoursesScreen from '../app/courses/index';
import HomeScreen from '../app/home';
import LearnPathScreen from '../app/learn';
import LessonScreen from '../app/lesson/[id]';
import QuizScreen from '../app/quiz/[lessonId]';
import OnboardingCourseScreen from '../app/onboarding/course';
import PlacementChoiceScreen from '../app/onboarding/placement/index';
import PlacementResultScreen from '../app/onboarding/placement/result';
import PlacementTestScreen from '../app/onboarding/placement/test/index';
import ProfileTab from '../app/profile';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { OnboardingFrame } from '../onboarding/frame';
import { ComingSoonTab } from '../ui/coming-soon';

const styles: (string | undefined)[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style?: string }) => {
    styles.push(style);
    return null;
  },
}));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ code: 'K4', id: '1', lessonId: '1' }),
  useFocusEffect: () => undefined,
  useNavigation: () => ({ getState: () => ({ index: 0, routes: [] }) }),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ pause: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, error: null }),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(async () => undefined), getAvailableVoicesAsync: jest.fn(async () => []) }));

// Requests never settle: the bar must already be light while the screen is loading.
const session: AuthSession = {
  getStatus: () => 'signed-in',
  subscribe: () => () => undefined,
  restore: jest.fn(),
  login: jest.fn(),
  register: jest.fn(),
  request: () => new Promise<Response>(() => undefined),
  logout: jest.fn(),
};
const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const show = (Screen: ComponentType) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );

beforeEach(() => {
  styles.length = 0;
});

// K4 Android: the root layout's dark status bar left dark icons on the navy app bars.
describe('status bar icons over the navy app bar (K4)', () => {
  const navy: [string, ComponentType][] = [
    ['home', HomeScreen],
    ['learning path', LearnPathScreen],
    ['courses', CoursesScreen],
    ['course detail', CourseDetailScreen],
    ['lesson', LessonScreen],
    ['consent', ConsentScreen],
    ['profile', ProfileTab],
    ['coming-soon tab', () => <ComingSoonTab tab="review" title="Ôn tập" icon="layers" />],
  ];
  it.each(navy)('%s asks for light icons', async (_name, Screen) => {
    await show(Screen);
    expect(styles).toContain('light');
  });

  it('cream screens keep the root dark icons', async () => {
    await show(OnboardingCourseScreen);
    expect(styles).not.toContain('light');
  });
});

describe('status bar icons over the cream Kiểm tra screen (F2)', () => {
  it('are dark while it loads', async () => {
    await show(QuizScreen);
    expect(styles.at(-1)).toBe('dark');
  });
});

// Home keeps its light icons mounted underneath: a cream screen opened above it must ask for dark ones.
describe('status bar icons over the cream onboarding and placement screens', () => {
  const cream: [string, ComponentType][] = [
    ['onboarding frame', () => <OnboardingFrame step={4} title="Bạn muốn bắt đầu thế nào?" back={null} footer={null}><Text>x</Text></OnboardingFrame>],
    ['placement choice', PlacementChoiceScreen],
    ['placement test', PlacementTestScreen],
    ['placement result', PlacementResultScreen],
  ];
  it.each(cream)('%s asks for dark icons', async (_name, Screen) => {
    await show(Screen);
    expect(styles.at(-1)).toBe('dark');
  });
});
