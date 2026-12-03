import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LessonScreen from '../app/lesson/[id]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ id: '7', title: 'Gia đình', meta: 'HSK 1 • Bài 2', locked: '1' }),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const activity = {
  state: 'locked',
  nextAction: 'start_lesson',
  lesson: { id: 7, title: 'Gia đình', description: 'Gọi tên các thành viên trong gia đình.', coverImage: null, slug: 'g', orderIndex: 2, levelId: 1 },
  level: { id: 1, code: 'HSK1', name: 'HSK 1' },
  position: 2,
  sections: {
    vocabulary: { wordCount: 3, topicCount: 1, topicsDone: 0 },
    grammar: { topicCount: 1, topicsDone: 0 },
    practice: { exerciseCount: 2, attempted: 0 },
  },
  progress: { score: null, status: 'not_started', completionPercent: 0, timeSpentSeconds: 0, startedAt: null, completedAt: null, lastActivityAt: null },
  topics: [],
  standaloneExercises: [],
  currentTopic: null,
  currentExercise: null,
};
const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };

function showLocked(request: AuthSession['request']) {
  const session: AuthSession = {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    request,
    logout: jest.fn(),
  };
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>
        <LessonScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never);

// lesson-locked.html + m02.css (.lesson-hero, .lrow, .lesson-cta), numbers from the lesson activity.
describe('locked lesson matches the mockup (M7.7b-UI)', () => {
  it('shows the description, badge and the real row counts from /learning/lessons/:id/activity', async () => {
    const request = jest.fn(async (_path: string) => new Response(JSON.stringify({ success: true, data: activity, meta }), { status: 200 }));
    await showLocked(request);
    expect(await screen.findByText('3 từ mới')).toBeTruthy();
    expect(request.mock.calls[0]?.[0]).toBe('/learning/lessons/7/activity');
    expect(screen.getByText('1 điểm ngữ pháp')).toBeTruthy();
    expect(screen.getByText('2 bài luyện tập')).toBeTruthy();
    expect(screen.getByText('Gọi tên các thành viên trong gia đình.')).toBeTruthy();
    expect(flat(screen.getByTestId('lesson-badge'))).toMatchObject({ height: 20, borderRadius: 6, borderWidth: 1 });
    expect(flat(screen.getByText('HSK 1 • Bài 2')).color).toBe('#1f4f9c');
    expect(flat(screen.getByRole('button', { name: 'Từ vựng, 3 từ mới, đã khoá' }))).toMatchObject({ minHeight: 49, borderRadius: 10 });
    expect(flat(screen.getByRole('button', { name: 'Tiếp tục học' }))).toMatchObject({ minHeight: 44, backgroundColor: '#e2e7ee' });
  });

  it('keeps the rows without numbers when the activity cannot be read (no made-up counts)', async () => {
    await showLocked(jest.fn(async () => {
      throw new Error('offline');
    }));
    expect(await screen.findByRole('button', { name: 'Từ vựng, đã khoá' })).toBeTruthy();
    expect(screen.queryByText(/từ mới/)).toBeNull();
  });
});
