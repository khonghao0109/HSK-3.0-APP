/** F2 finding (4): a quick double tap on Home opens one screen, not two stacked ones. */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack, router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '../app/home';
import type { LessonUnit } from '../learn/lesson-units';
import { openUnit } from '../ui/lesson-units-list';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const home = {
  nextStep: 'ready',
  greetingName: null,
  dailyGoal: { targetMinutes: 20, minutesToday: 5 },
  streakDays: 3,
  continueLesson: null,
  currentCourse: {
    kind: 'textbook',
    code: 'K4',
    title: 'Giáo trình 4',
    progress: { completedLessons: 1, totalLessons: 10 },
    nextLesson: { lessonId: 2, title: 'Gia đình', slug: 'gd', position: 2, completionPercent: 40 },
  },
};
const session: AuthSession = {
  getStatus: () => 'signed-in',
  subscribe: () => () => undefined,
  restore: jest.fn(),
  login: jest.fn(),
  register: jest.fn(),
  logout: jest.fn(),
  request: async (path: string) =>
    path === '/learning/home' ? new Response(JSON.stringify({ success: true, data: home, meta })) : new Response('{}', { status: 500 }),
};

const open = () =>
  renderRouter(
    {
      _layout: () => (
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <SessionProvider session={session}>
            <Stack />
          </SessionProvider>
        </SafeAreaProvider>
      ),
      home: HomeScreen,
      'lesson/[id]': () => <Text>Màn bài học</Text>,
      'courses/[code]': () => <Text>Màn khoá</Text>,
      'courses/index': () => <Text>Các khoá</Text>,
      'exam/index': () => <Text>Danh sách đề</Text>,
    },
    { initialUrl: '/home' },
  );

describe('a quick double tap on Home', () => {
  it.each([
    ['Học tiếp bài Gia đình', 'Màn bài học'],
    ['Bài 2: Gia đình, xem lộ trình khoá', 'Màn khoá'],
    ['Đổi khoá', 'Các khoá'],
    ['Thi thử', 'Danh sách đề'],
  ])('"%s" opens one screen: one step back is Home', async (label, shown) => {
    await open();
    const button = await screen.findByRole(label === 'Học tiếp bài Gia đình' || label === 'Thi thử' ? 'button' : 'link', { name: label });
    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });
    expect(await screen.findByText(shown)).toBeTruthy();
    await act(async () => router.back());
    expect(screen).toHavePathname('/home');
    expect(router.canGoBack()).toBe(false);
  });
});

describe('the "Khám phá" tiles', () => {
  it('"Thi thử" opens the list of mock exams, without the coming-soon toast', async () => {
    await open();
    await act(async () => void fireEvent.press(await screen.findByRole('button', { name: 'Thi thử' })));
    expect(screen).toHavePathname('/exam');
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });

  it('the other tiles still say the feature is coming', async () => {
    await open();
    await act(async () => void fireEvent.press(await screen.findByRole('button', { name: 'Phát âm' })));
    expect(screen).toHavePathname('/home');
    expect(screen.getByText('Tính năng sắp ra mắt.')).toBeTruthy();
  });
});

describe('the course card with large text', () => {
  it('lets "Đổi khoá" drop under the heading instead of running off the card', async () => {
    await open();
    const link = await screen.findByRole('link', { name: 'Đổi khoá' });
    expect(StyleSheet.flatten(link.parent!.props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(StyleSheet.flatten(screen.getByRole('header', { name: 'Khoá đang học' }).props.style).flexShrink).toBe(1);
  });
});

const unit = (topicId: number | null, kind: LessonUnit['kind']): LessonUnit => ({
  key: kind, kind, topicId, title: 't', meta: 'm', metaIsChinese: false, percent: 0, done: false, locked: false,
});

describe('unit rows', () => {
  const lessonStack = () =>
    renderRouter(
      { _layout: () => <Stack />, 'lesson/[id]': () => <Text>Bài</Text>, 'unit/[topicId]': () => <Text>Đơn vị</Text>, 'quiz/[lessonId]': () => <Text>Kiểm tra</Text> },
      { initialUrl: '/lesson/1' },
    );

  it('tapped twice open one Kiểm tra', async () => {
    await lessonStack();
    await act(async () => {
      openUnit(1, unit(null, 'quiz'));
      openUnit(1, unit(null, 'quiz'));
    });
    await act(async () => router.back());
    expect(screen).toHavePathname('/lesson/1');
    expect(router.canGoBack()).toBe(false);
  });

  it('"Đơn vị tiếp" replaces the finished unit with the next one', async () => {
    await lessonStack();
    await act(async () => openUnit(1, unit(12, 'grammar')));
    await act(async () => {
      router.back();
      openUnit(1, unit(13, 'key_text'));
    });
    expect(screen).toHavePathname('/unit/13');
    await act(async () => router.back());
    expect(screen).toHavePathname('/lesson/1');
    expect(router.canGoBack()).toBe(false);
  });
});
