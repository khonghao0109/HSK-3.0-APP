/** Lesson completion (web /learn/lessons/:id/complete, lesson-complete.html): M7.7b Pha 2c. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import QuizScreen from '../app/quiz/[lessonId]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() {
      return mockRouter;
    },
    useLocalSearchParams: () => ({ lessonId: '7' }),
    useFocusEffect: (effect: () => unknown) => useEffect(() => void effect(), [effect]),
  };
});
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ replace: jest.fn(), play: jest.fn(), pause: jest.fn(), setPlaybackRate: jest.fn() }),
  useAudioPlayerStatus: () => ({ isLoaded: false, playing: false, didJustFinish: false, error: null, currentTime: 0, duration: 0 }),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const mockStatusBar: string[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    mockStatusBar.push(style);
    return null;
  },
}));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const answered = { id: 1, topicId: null, type: 'mcq', prompt: 'Câu 1', content: { options: [{ id: 'a', text: '一' }, { id: 'b', text: '二' }] }, orderIndex: 1, media: null, latestAttempt: { attemptId: 3 } };

const pathLesson = (id: number, position: number, state = 'available') => ({ id, title: `Bài ${id}`, slug: `bai-${id}`, position, state, completionPercent: 0 });
const level = (code: string, lessons: ReturnType<typeof pathLesson>[]) => ({
  id: code === 'HSK1' ? 1 : 2, code, name: code, orderIndex: code === 'HSK1' ? 1 : 2, lessonCount: lessons.length, completedCount: 0, lessons,
});
const path = (levels: ReturnType<typeof level>[]) => ({ nextStep: 'ready', goal: null, levels, nextLesson: null });

function backend({ score = null as number | null, levels = [level('HSK1', [pathLesson(8, 2), pathLesson(7, 1, 'done')])], pathFails = 0 } = {}) {
  const writes: string[] = [];
  let failures = pathFails;
  let done = false;
  const request = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      writes.push(url);
      if (url === '/learning/lessons/7/complete') done = true;
      return ok({}, 201);
    }
    if (url === '/learning/lessons/7/activity') {
      return ok({
        state: done ? 'done' : 'current',
        lesson: { id: 7, title: 'Gia đình', description: null },
        level: { code: 'HSK1' },
        position: 1,
        // The score exists only once the lesson is completed (A.7).
        progress: { status: done ? 'done' : 'learning', completionPercent: done ? 100 : 50, score: done ? score : null },
        topics: [],
        standaloneExercises: [answered],
      });
    }
    if (url === '/learning/path') {
      if (failures > 0) {
        failures -= 1;
        return new Response('{}', { status: 500 });
      }
      return ok(path(levels));
    }
    throw new Error(`unexpected ${url}`);
  });
  return { request, writes };
}

async function show(request: AuthSession['request']) {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SessionProvider session={{ request } as never}>
        <QuizScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));

beforeEach(() => Object.values(mockRouter).forEach((fn) => 'mockClear' in fn && (fn as jest.Mock).mockClear()));

describe('lesson completion', () => {
  it('shows the score the server wrote on completion, rounded, read after the lesson is saved', async () => {
    const api = backend({ score: 66.7 });
    await show(api.request);
    expect(await screen.findByLabelText('Điểm 67%')).toBeTruthy();
    // Q430: the dots are there (motion.test.tsx: how they fly).
    expect(screen.getByTestId('celebration-dots', { includeHiddenElements: true }).children).toHaveLength(12);
    expect(screen.getByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Gia đình' })).toBeTruthy();
    expect(api.writes).toEqual(['/learning/lessons/7/complete']);
  });

  it('keeps the status bar icons dark over the mint result (Q551)', async () => {
    await show(backend().request);
    await screen.findByLabelText('Chưa có điểm');
    expect(mockStatusBar.at(-1)).toBe('auto');
  });

  it('shows a dash when no attempt was scored', async () => {
    await show(backend().request);
    expect(await screen.findByLabelText('Chưa có điểm')).toHaveTextContent('—');
  });

  it('"Bài tiếp theo" opens the next lesson of the same level by position', async () => {
    await show(backend().request);
    await screen.findByLabelText('Chưa có điểm');
    await press('Bài tiếp theo');
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '8', title: 'Bài 8', meta: 'HSK 1 • Bài 2' } });
  });

  it('"Bài tiếp theo" opens a still locked lesson as locked (Q18, Q40)', async () => {
    await show(backend({ levels: [level('HSK1', [pathLesson(7, 1, 'done'), pathLesson(8, 2, 'locked')])] }).request);
    await screen.findByLabelText('Chưa có điểm');
    await press('Bài tiếp theo');
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '8', title: 'Bài 8', meta: 'HSK 1 • Bài 2', locked: '1' } });
  });

  it.each([
    ['the last lesson of its level, even with a higher level', [level('HSK1', [pathLesson(7, 1, 'done')]), level('HSK2', [pathLesson(9, 1)])]],
    ['a lesson outside the path (a textbook lesson has no level)', [level('HSK1', [pathLesson(3, 1)])]],
  ])('after %s the button is "Về lộ trình"', async (_name, levels) => {
    await show(backend({ levels }).request);
    await screen.findByLabelText('Chưa có điểm');
    expect(screen.queryByLabelText('Bài tiếp theo')).toBeNull();
    await press('Về lộ trình');
    expect(mockRouter.replace).toHaveBeenCalledWith('/learn');
  });

  it('"Ôn từ mới" opens the review tab, now that it is built (M7.7c Pha D)', async () => {
    const api = backend();
    await show(api.request);
    await screen.findByLabelText('Chưa có điểm');
    const calls = api.request.mock.calls.length;
    await press('Ôn từ mới');
    expect(mockRouter.replace).toHaveBeenCalledWith('/review');
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
    expect(api.request).toHaveBeenCalledTimes(calls);
  });

  it('keeps the saved lesson and offers a retry when the score cannot be read', async () => {
    const api = backend({ score: 80, pathFails: 1 });
    await show(api.request);
    expect(await screen.findByText('Chưa tải được điểm và bài tiếp theo.')).toBeTruthy();
    expect(screen.getByLabelText('Về bài học')).toBeTruthy();
    await press('Thử lại');
    expect(await screen.findByLabelText('Điểm 80%')).toBeTruthy();
    expect(api.writes).toEqual(['/learning/lessons/7/complete']);
  });
});

describe('lesson completion for screen readers', () => {
  it('moves to "Đã hoàn thành bài học": the pressed button and the saving view are gone', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    await show(backend({ score: 80 }).request);
    await screen.findByLabelText('Điểm 80%');
    expect(focus.mock.lastCall?.[0]).toMatchObject({ props: { children: 'Đã hoàn thành bài học' } });
    focus.mockRestore();
  });

  it('says the score and its failure, which share one place on screen', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show(backend({ score: 80, pathFails: 1 }).request);
    expect(await screen.findByText('Chưa tải được điểm và bài tiếp theo.')).toBeTruthy();
    const region = () => screen.getByTestId('done-summary');
    expect(region().props.accessibilityLiveRegion).toBeUndefined();
    expect(within(region()).getByText('Chưa tải được điểm và bài tiếp theo.')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Chưa tải được điểm và bài tiếp theo.');
    await press('Thử lại');
    await screen.findByLabelText('Điểm 80%');
    expect(within(region()).getByLabelText('Điểm 80%')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('Điểm 80%');
    expect(announce).not.toHaveBeenCalledWith('Đã hoàn thành bài học');
    announce.mockRestore();
  });
});
