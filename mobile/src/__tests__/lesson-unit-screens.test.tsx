import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LessonScreen from '../app/lesson/[id]';
import UnitScreen from '../app/unit/[topicId]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams: { value: Record<string, string> } = { value: {} };
const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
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
  useAudioPlayer: () => ({ replace: jest.fn(), play: jest.fn(), pause: jest.fn(), setPlaybackRate: jest.fn() }),
  useAudioPlayerStatus: () => ({ isLoaded: false, playing: false, didJustFinish: false, error: null }),
  setAudioModeAsync: jest.fn(async () => undefined),
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({}),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const quizExercise = (id: number, latestAttempt: object | null = null) => ({
  id,
  type: 'mcq',
  prompt: `几 nghĩa là gì? (${id})`,
  content: { options: [{ id: 'a', text: 'mấy' }, { id: 'b', text: 'đâu' }] },
  orderIndex: id,
  media: null,
  latestAttempt,
});
const attempted = [quizExercise(1, { attemptId: 1 })];
const progress = (status: string) => ({ status, completionPercent: status === 'done' ? 100 : 0 });

const topics = [
  { id: 11, title: 'Gia đình', subtitle: null, type: 'vocabulary', orderIndex: 1, content: [], progress: progress('done'), exercises: [] as ReturnType<typeof quizExercise>[] },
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
    exercises: [quizExercise(1)] as ReturnType<typeof quizExercise>[],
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
    exercises: [] as ReturnType<typeof quizExercise>[],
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
const words = [{ id: 1, topicId: 11, hanzi: '爸爸', pinyin: 'bàba', pinyinTone: null, meanings: [{ vi: 'bố' as string | null }], image: null, audio: { mediaId: 5 } }];

function backend(
  options: {
    keyText?: boolean;
    failComplete?: number;
    /** The first complete is refused for unattempted exercises; the activity then holds these. */
    publishedMeanwhile?: typeof topics;
    topics?: typeof topics;
    words?: typeof words;
  } = {},
) {
  let published: typeof topics | undefined;
  let refuse = options.publishedMeanwhile !== undefined;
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
      if (path.endsWith('/attempts')) return ok({ isCorrect: true, explanation: null }, 201);
      if (path.endsWith('/complete') && refuse) {
        refuse = false;
        published = options.publishedMeanwhile;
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
    if (path === '/learning/lessons/7/activity') return ok(activity(options.keyText ?? true, published ?? options.topics));
    if (path === '/learning/lessons/7') return ok({ words: options.words ?? words });
    if (path === '/learning/lessons/99/activity' || path === '/learning/lessons/99') return new Response('{}', { status: 404 });
    throw new Error(`unexpected ${path}`);
  });
  return { request, writes, release: () => release() };
}

/** The fixture topics with one topic replaced. */
const withTopic = (id: number, change: object, base: typeof topics = topics): typeof topics => base.map((t) => (t.id === id ? { ...t, ...change } : t));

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
  it('has "Báo lỗi nội dung" for this lesson (Q519)', async () => {
    mockParams.value = { id: '7' };
    await show(LessonScreen, backend().request);
    await screen.findByText('Đơn vị học');
    fireEvent.press(screen.getByRole('button', { name: 'Báo lỗi nội dung' }));
    // The lesson takes every category.
    expect(await screen.findAllByRole('radio')).toHaveLength(7);
    // The dialog is inside the page: with the keyboard open, the first tap on its buttons must reach them.
    expect(screen.getByTestId('lesson-body').props.keyboardShouldPersistTaps).toBe('handled');
  });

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
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/unit/[topicId]', params: { topicId: '12', lessonId: '7' } });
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
    const { request, writes, release } = backend({ failComplete: 1, topics: withTopic(12, { exercises: attempted }) });
    await show(UnitScreen, request);
    expect(await screen.findByText('Điểm 1 trên 1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Đã hiểu'));
    expect(await screen.findByText('Bạn đã hoàn thành đơn vị học')).toBeTruthy();
    expect(screen.getByLabelText('Về bài').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => release());
    expect(await screen.findByText('Chưa lưu được tiến độ.')).toBeTruthy();
    expect(writes.filter((w) => w.endsWith('/complete'))).toHaveLength(1);
    // Q430: no celebration before the unit counts as done.
    const dots = () => screen.getByTestId('celebration-dots', { includeHiddenElements: true }).children;
    expect(dots()).toHaveLength(0);

    fireEvent.press(screen.getByLabelText('Thử lại'));
    await waitFor(() => expect(screen.queryByText('Chưa lưu được tiến độ.')).toBeNull());
    await waitFor(() => expect(screen.getByLabelText('Về bài').props.accessibilityState).toMatchObject({ disabled: false }));
    expect(writes.filter((w) => w.endsWith('/complete'))).toHaveLength(2);
    expect(dots()).toHaveLength(12);
    await act(async () => fireEvent.press(screen.getByLabelText('Về bài')));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('runs the unanswered exercises of the unit before saving it', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const { request, writes } = backend();
    await show(UnitScreen, request);
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    fireEvent.press(await screen.findByLabelText('Đã hiểu'));
    expect(await screen.findByText('几 nghĩa là gì? (1)')).toBeTruthy();
    expect(focus).not.toHaveBeenCalled();
    expect(screen.queryByText('Bạn đã hoàn thành đơn vị học')).toBeNull();
    expect(writes).toEqual([]);
    await act(async () => fireEvent.press(screen.getByLabelText('mấy')));
    expect(writes).toEqual(['/learning/exercises/1/attempts']);
    await act(async () => fireEvent.press(screen.getByLabelText('Tiếp tục')));
    expect(await screen.findByText('Bạn đã hoàn thành đơn vị học')).toBeTruthy();
    await waitFor(() => expect(writes).toContain('/learning/topics/12/complete'));
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    expect(writes.indexOf('/learning/exercises/1/attempts')).toBeLessThan(writes.indexOf('/learning/topics/12/complete'));
  });

  it('opens a unit that only has exercises straight on them, writing nothing yet', async () => {
    mockParams.value = { topicId: '11', lessonId: '7' };
    const { request, writes } = backend({ topics: withTopic(11, { progress: progress('not_started'), exercises: [quizExercise(4)] }), words: [] });
    await show(UnitScreen, request);
    expect(await screen.findByText('几 nghĩa là gì? (4)')).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('takes the learner to an exercise published meanwhile when the save is refused (backend 409)', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const { request, writes } = backend({
      topics: withTopic(12, { exercises: attempted }),
      publishedMeanwhile: withTopic(12, { exercises: [...attempted, quizExercise(2)] }),
    });
    await show(UnitScreen, request);
    fireEvent.press(await screen.findByLabelText('Đã hiểu'));
    expect(await screen.findByText('Đơn vị này còn bài tập chưa làm.')).toBeTruthy();
    expect(screen.getByRole('alert').props.accessibilityLiveRegion).toBeUndefined();
    expect(screen.queryByText(/must be attempted/)).toBeNull();
    expect(screen.queryByLabelText('Đơn vị tiếp')).toBeNull();
    await act(async () => fireEvent.press(screen.getByLabelText('Làm bài tập còn thiếu')));
    expect(await screen.findByText('几 nghĩa là gì? (2)')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByLabelText('mấy')));
    expect(writes).toContain('/learning/exercises/2/attempts');
    await act(async () => fireEvent.press(screen.getByLabelText('Tiếp tục')));
    await waitFor(() => expect(writes.filter((w) => w === '/learning/topics/12/complete')).toHaveLength(2));
    expect(screen.queryByText('Đơn vị này còn bài tập chưa làm.')).toBeNull();
  });
});

describe('writes that fail', () => {
  it('says so when the questions published meanwhile cannot be read again', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const api = backend({ topics: withTopic(12, { exercises: attempted }), publishedMeanwhile: withTopic(12, { exercises: [...attempted, quizExercise(2)] }) });
    await show(UnitScreen, api.request);
    fireEvent.press(await screen.findByLabelText('Đã hiểu'));
    await screen.findByLabelText('Làm bài tập còn thiếu');
    api.request.mockImplementation(async () => new Response('{}', { status: 500 }));
    await act(async () => fireEvent.press(screen.getByLabelText('Làm bài tập còn thiếu')));
    expect(await screen.findByText('Chưa mở được bài tập. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.getByLabelText('Làm bài tập còn thiếu').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('opens the consent screen when a save needs consent', async () => {
    mockParams.value = { topicId: '13', lessonId: '7' };
    const api = backend({ topics: withTopic(13, { content: [] }) });
    await show(UnitScreen, api.request);
    await screen.findByLabelText('Đánh dấu đã xong');
    api.request.mockImplementation(async () =>
      new Response(JSON.stringify({ success: false, error: { code: 'CONSENT_REQUIRED', message: 'x' }, meta }), { status: 403 }),
    );
    await act(async () => fireEvent.press(screen.getByLabelText('Đánh dấu đã xong')));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/consent'));
  });
});

describe('"Tiếp tục học" of a lesson without questions', () => {
  it('opens the completion screen once every unit is done', async () => {
    mockParams.value = { id: '7' };
    const done = topics.map((t) => ({ ...t, progress: progress('done'), exercises: [] }));
    await show(LessonScreen, backend({ topics: done }).request);
    await screen.findByText('Đơn vị học');
    await act(async () => fireEvent.press(screen.getByLabelText('Tiếp tục học')));
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/quiz/[lessonId]', params: { lessonId: '7' } });
  });

  it.each([
    ['every question was answered inside the units', withTopic(12, { exercises: attempted }, topics.map((t) => ({ ...t, progress: progress('done'), exercises: [] })))],
    ['the lesson has no unit at all', [] as typeof topics],
  ])('opens it, as an enabled button, when %s', async (_case, list) => {
    mockParams.value = { id: '7' };
    await show(LessonScreen, backend({ topics: list }).request);
    await screen.findByText('Đơn vị học');
    expect(screen.getByLabelText('Tiếp tục học').props.accessibilityState).toMatchObject({ disabled: false });
    await act(async () => fireEvent.press(screen.getByLabelText('Tiếp tục học')));
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/quiz/[lessonId]', params: { lessonId: '7' } });
  });
});

describe('a unit with nothing to show', () => {
  it('is marked done only by "Đánh dấu đã xong"', async () => {
    mockParams.value = { topicId: '13', lessonId: '7' };
    const { request, writes, release } = backend({ topics: withTopic(13, { content: [] }), failComplete: 1 });
    await show(UnitScreen, request);
    expect(await screen.findByText('Đơn vị này chưa có nội dung')).toBeTruthy();
    expect(writes).toEqual([]);
    await act(async () => fireEvent.press(screen.getByLabelText('Đánh dấu đã xong')));
    expect(screen.getByLabelText('Đánh dấu đã xong').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => release());
    expect(await screen.findByText('Chưa lưu được. Bạn thử lại nhé.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByLabelText('Đánh dấu đã xong')));
    expect(await screen.findByText('Đã học xong')).toBeTruthy();
    expect(screen.queryByLabelText('Đánh dấu đã xong')).toBeNull();
    expect(writes.filter((w) => w === '/learning/topics/13/start')).toHaveLength(2);
    expect(writes.filter((w) => w === '/learning/topics/13/complete')).toHaveLength(2);
  });

  it('shows an already done empty unit as done', async () => {
    mockParams.value = { topicId: '13', lessonId: '7' };
    await show(UnitScreen, backend({ topics: withTopic(13, { content: [], progress: progress('done') }) }).request);
    expect(await screen.findByText('Đã học xong')).toBeTruthy();
    expect(screen.queryByLabelText('Đánh dấu đã xong')).toBeNull();
  });

  it('is not an old grammar topic that lists the lesson words (web Q175, Q355)', async () => {
    mockParams.value = { topicId: '12', lessonId: '7' };
    const { request, writes } = backend({
      topics: withTopic(12, { content: [{ type: 'vocabulary_list', value: 'lesson_words' }], exercises: [] }),
      words: [...words, { ...words[0]!, id: 2, topicId: 12, hanzi: '几', pinyin: 'jǐ', meanings: [{ vi: null }] }],
    });
    await show(UnitScreen, request);
    expect(await screen.findByLabelText('2 từ trong bài')).toBeTruthy();
    expect(screen.getByText('爸爸')).toBeTruthy();
    expect(screen.getByText('bố')).toBeTruthy();
    expect(screen.getByText('Chưa có nghĩa tiếng Việt')).toBeTruthy();
    expect(screen.queryByText('Đơn vị này chưa có nội dung')).toBeNull();
    expect(writes).toEqual([]);
    fireEvent.press(screen.getByLabelText('Hoàn thành'));
    await waitFor(() => expect(writes).toContain('/learning/topics/12/complete'));
  });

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
    const list = withTopic(12, { exercises: attempted }, withTopic(13, { orderIndex: 0, progress: progress('done') }));
    await show(UnitScreen, backend({ topics: list }).request);
    fireEvent.press(await screen.findByLabelText('Đã hiểu'));
    await waitFor(() => expect(screen.getByLabelText('Đơn vị tiếp').props.accessibilityState).toMatchObject({ disabled: false }));
    await act(async () => fireEvent.press(screen.getByLabelText('Đơn vị tiếp')));
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/quiz/[lessonId]', params: { lessonId: '7' } });
    // The finished unit leaves the stack first.
    expect(mockRouter.back.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.navigate.mock.invocationCallOrder[0]!);
  });
});
