import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LessonScreen from '../app/lesson/[id]';
import UnitScreen from '../app/unit/[topicId]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams: { value: Record<string, string> } = { value: {} };
const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
/** The last focus effect; calling it again is the screen regaining focus. */
const mockFocus: { effect: () => unknown } = { effect: () => undefined };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() {
      return mockRouter;
    },
    useLocalSearchParams: () => mockParams.value,
    useFocusEffect: (effect: () => unknown) =>
      useEffect(() => {
        mockFocus.effect = effect;
        effect();
      }, [effect]),
  };
});
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ replace: jest.fn(), play: jest.fn(), pause: jest.fn() }),
  useAudioPlayerStatus: () => ({ isLoaded: false, playing: false, didJustFinish: false, error: null }),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const progress = (status: string) => ({ status, completionPercent: status === 'done' ? 100 : 0 });

const topics = [
  { id: 11, title: 'Gia đình', subtitle: null, type: 'vocabulary', orderIndex: 1, content: [], progress: progress('done'), exercises: [] },
  {
    id: 12,
    title: 'Câu hỏi với 几',
    subtitle: null,
    type: 'grammar',
    orderIndex: 2,
    content: [
      { type: 'grammar_point', title: 'Hỏi với 几', explanation: 'Dùng 几 để hỏi số lượng nhỏ.', formula: [{ role: 'key', zh: '几', vi: 'Từ hỏi' }], examples: [{ hanzi: '你家有几口人？', pinyin: 'Nǐ jiā yǒu jǐ kǒu rén?', vi: 'Nhà bạn có mấy người?', highlight: '几' }] },
    ],
    progress: progress('not_started'),
    exercises: [{ id: 1, latestAttempt: null }],
  },
  {
    id: 13,
    title: 'Hội thoại',
    subtitle: null,
    type: 'key_text',
    orderIndex: 3,
    content: [
      { type: 'text', value: '我家有四口人。', audio: { mediaId: 9 } },
      { type: 'dialogue', lines: [{ speaker: 'An', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'Xin chào' }, { speaker: 'Bình', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'Chào bạn' }] },
      { type: 'video', value: 'x' },
    ],
    progress: progress('not_started'),
    exercises: [],
  },
];
const activity = (keyText = true, list: typeof topics = topics) => ({
  state: 'current',
  lesson: { id: 7, title: 'Gia đình', description: 'Giới thiệu các thành viên trong gia đình.' },
  level: { code: 'HSK1' },
  position: 3,
  progress: { status: 'learning', completionPercent: 45 },
  topics: keyText ? list : list.filter((t) => t.type !== 'key_text'),
  standaloneExercises: [],
});
const words = [{ id: 1, topicId: 11, hanzi: '爸爸', pinyin: 'bàba', pinyinTone: null, meanings: [{ vi: 'bố' }], image: null, audio: { mediaId: 5 } }];

function backend(options: { keyText?: boolean; failComplete?: number; exercisesRequired?: boolean; topics?: typeof topics; words?: typeof words } = {}) {
  const writes: string[] = [];
  let failures = options.failComplete ?? 0;
  // The first complete waits for the test, so the "saving" state can be seen.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      writes.push(path);
      if (path.endsWith('/complete') && options.exercisesRequired) {
        const error = { code: 'CONFLICT', message: 'All required public topic exercises must be attempted first.' };
        return new Response(JSON.stringify({ success: false, error, meta }), { status: 409 });
      }
      if (path.endsWith('/complete') && failures > 0) {
        failures -= 1;
        await held;
        return new Response('{}', { status: 500 });
      }
      return ok({}, 201);
    }
    if (path === '/learning/lessons/7/activity') return ok(activity(options.keyText ?? true, options.topics));
    if (path === '/learning/lessons/7') return ok({ words: options.words ?? words });
    if (path === '/learning/lessons/99/activity' || path === '/learning/lessons/99') return new Response('{}', { status: 404 });
    throw new Error(`unexpected ${path}`);
  });
  return { request, writes, release: () => release() };
}

/** The fixture topics with one topic replaced. */
const withTopic = (id: number, change: object): typeof topics => topics.map((t) => (t.id === id ? { ...t, ...change } : t));

function show(Screen: () => React.JSX.Element, request: AuthSession['request']) {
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
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <SessionProvider session={session}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

describe('open lesson lists its "Đơn vị học" (lesson-units.html)', () => {
  it('shows the units with their state and opens the first unfinished one from "Tiếp tục học"', async () => {
    mockParams.value = { id: '7' };
    await show(LessonScreen, backend().request);
    expect(await screen.findByText('Đơn vị học')).toBeTruthy();
    expect(screen.getByText('Từ vựng 1')).toBeTruthy();
    expect(screen.getByText('爸爸')).toBeTruthy();
    expect(screen.getByText('Xong')).toBeTruthy();
    expect(screen.getByText('Bài khoá')).toBeTruthy();
    expect(screen.getByLabelText('Kiểm tra, Mở khi xong các đơn vị trên, Đang khoá')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Tiếp tục học'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/unit/[topicId]', params: { topicId: '12', lessonId: '7' } });
  });

  it('never shows Bài khoá when the course hides the key text (Q363)', async () => {
    mockParams.value = { id: '7' };
    await show(LessonScreen, backend({ keyText: false }).request);
    expect(await screen.findByText('Ngữ pháp')).toBeTruthy();
    expect(screen.queryByText('Bài khoá')).toBeNull();
  });

  it('shows lesson-not-found for a missing lesson', async () => {
    mockParams.value = { id: '99' };
    await show(LessonScreen, backend().request);
    expect(await screen.findByText('Không tìm thấy bài học')).toBeTruthy();
  });
});

describe('the lesson screen after coming back to it', () => {
  const activityReads = (request: jest.Mock) => request.mock.calls.filter(([path]) => String(path).endsWith('/activity')).length;

  it('reads the activity again on focus, so a unit finished meanwhile shows "Xong"', async () => {
    mockParams.value = { id: '7' };
    const options: Parameters<typeof backend>[0] = {};
    const { request } = backend(options);
    await show(LessonScreen, request);
    expect(await screen.findByText('Đơn vị học')).toBeTruthy();
    expect(screen.getAllByText('Xong')).toHaveLength(1);
    expect(activityReads(request)).toBe(1);

    options.topics = withTopic(13, { progress: progress('done') });
    await act(async () => void mockFocus.effect());
    await waitFor(() => expect(screen.getAllByText('Xong')).toHaveLength(2));
    expect(activityReads(request)).toBe(2);
  });

  it('keeps the units on screen, with a retry, when that reload fails', async () => {
    mockParams.value = { id: '7' };
    const { request } = backend();
    await show(LessonScreen, request);
    expect(await screen.findByText('Đơn vị học')).toBeTruthy();
    request.mockImplementation(async () => new Response('{}', { status: 500 }));
    await act(async () => void mockFocus.effect());
    expect(await screen.findByLabelText('Thử lại')).toBeTruthy();
    expect(screen.getByText('Đơn vị học')).toBeTruthy();
  });
});

describe('unit screens', () => {
  it('shows a word card with its labelled audio and no listen button for missing audio', async () => {
    mockParams.value = { topicId: '11', lessonId: '7' };
    await show(UnitScreen, backend().request);
    expect(await screen.findByText('爸爸')).toBeTruthy();
    expect(screen.getByText('bàba')).toBeTruthy();
    expect(screen.getByLabelText('Nghe phát âm 爸爸')).toBeTruthy();
    expect(screen.getByLabelText('Bước 1 trên 1')).toBeTruthy();
  });

  it('shows the key text with whole-text audio, speaker initials, and skips unknown blocks', async () => {
    mockParams.value = { topicId: '13', lessonId: '7' };
    await show(UnitScreen, backend().request);
    expect(await screen.findByText('我家有四口人。')).toBeTruthy();
    expect(screen.getByLabelText('Nghe cả đoạn')).toBeTruthy();
    expect(screen.getByLabelText('An')).toBeTruthy();
    expect(screen.getByText('B')).toBeTruthy();
  });

  it('saves the topic once after "Đã hiểu", keeps the exits disabled while saving, and retries a failure', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const { request, writes, release } = backend({ failComplete: 1 });
    await show(UnitScreen, request);
    expect(await screen.findByText('Điểm 1 trên 1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Đã hiểu'));
    expect(await screen.findByText('Bạn đã hoàn thành đơn vị học')).toBeTruthy();
    expect(screen.getByLabelText('Về bài').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => release());
    expect(await screen.findByText('Chưa lưu được tiến độ.')).toBeTruthy();
    expect(writes.filter((w) => w.endsWith('/complete'))).toHaveLength(1);

    fireEvent.press(screen.getByLabelText('Thử lại'));
    await waitFor(() => expect(screen.queryByText('Chưa lưu được tiến độ.')).toBeNull());
    await waitFor(() => expect(screen.getByLabelText('Về bài').props.accessibilityState).toMatchObject({ disabled: false }));
    expect(writes.filter((w) => w.endsWith('/complete'))).toHaveLength(2);
    await act(async () => fireEvent.press(screen.getByLabelText('Về bài')));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('explains a unit with unattempted exercises, offering only the way back (backend 409)', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    await show(UnitScreen, backend({ exercisesRequired: true }).request);
    expect(await screen.findByText('Điểm 1 trên 1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Đã hiểu'));
    expect(await screen.findByText('Đơn vị này còn bài tập. Bài tập trên ứng dụng sẽ có ở bản sau; bạn có thể làm trên web.')).toBeTruthy();
    expect(screen.getByRole('alert').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.queryByText(/must be attempted/)).toBeNull();
    expect(screen.queryByLabelText('Thử lại')).toBeNull();
    expect(screen.queryByLabelText('Đơn vị tiếp')).toBeNull();
    await act(async () => fireEvent.press(screen.getByLabelText('Về bài')));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe('a unit with nothing to show', () => {
  it.each([
    ['a grammar topic without any block this app shows', '12', { topics: withTopic(12, { content: [{ type: 'video', value: 'x' }], exercises: [] }) }],
    ['a vocabulary topic without assigned words', '11', { topics: withTopic(11, { progress: progress('not_started') }), words: [] }],
    ['a key text without paragraphs or dialogue', '13', { topics: withTopic(13, { content: [] }) }],
  ])('says so and writes nothing: %s', async (_case, topicId, options) => {
    mockParams.value = { topicId, lessonId: '7' };
    const { request, writes } = backend(options);
    await show(UnitScreen, request);
    expect(await screen.findByText('Đơn vị này chưa có nội dung')).toBeTruthy();
    expect(screen.getByLabelText('Về bài')).toBeTruthy();
    expect(screen.queryByText('Bạn đã hoàn thành đơn vị học')).toBeNull();
    expect(writes).toEqual([]);
  });

  it('is not an old text-only grammar topic: its text shows and is saved only after "Hoàn thành" (web Q175)', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const { request, writes } = backend({ topics: withTopic(12, { content: [{ type: 'text', value: '几 dùng cho số nhỏ.' }], exercises: [] }) });
    await show(UnitScreen, request);
    expect(await screen.findByText('几 dùng cho số nhỏ.')).toBeTruthy();
    expect(writes).toEqual([]);
    fireEvent.press(screen.getByLabelText('Hoàn thành'));
    await waitFor(() => expect(writes).toContain('/learning/topics/12/complete'));
  });
});

describe('"Đơn vị tiếp" (unit-complete.html)', () => {
  it('leads to Kiểm tra after the last unit before it', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    // Everything else is done and the quiz (this topic's exercise) comes after the grammar unit.
    const list = withTopic(13, { orderIndex: 0, progress: progress('done') });
    await show(UnitScreen, backend({ topics: list }).request);
    fireEvent.press(await screen.findByLabelText('Đã hiểu'));
    await waitFor(() => expect(screen.getByLabelText('Đơn vị tiếp').props.accessibilityState).toMatchObject({ disabled: false }));
    await act(async () => fireEvent.press(screen.getByLabelText('Đơn vị tiếp')));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/quiz/[lessonId]', params: { lessonId: '7' } });
  });
});
