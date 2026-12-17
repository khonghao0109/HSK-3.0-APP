/** speaking_repeat in the activity player (Q531, Q533, Q534): the web's speaking-exercise.spec.tsx on the phone. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import QuizScreen from '../app/quiz/[lessonId]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

type Media = typeof import('../../test-support/fake-media');
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ lessonId: '7' }),
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<Media>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<Media>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-file-system', () => jest.requireActual<Media>('../../test-support/fake-media').expoFileSystem);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { media } = jest.requireActual<Media>('../../test-support/fake-media');

const meta = { requestId: 'r', timestamp: '2026-12-17T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const ex = (id: number, type: string, content: unknown, clip: object | null = null) => ({
  id, topicId: null, type, prompt: `Câu hỏi ${id}`, content, version: 1, orderIndex: id, media: clip, latestAttempt: null,
});
const clip = { id: 9, url: '/x', type: 'audio', mimeType: 'audio/wav', duration: 2 };
const speaking = (content: object = { referenceText: '你好。' }) => ex(1, 'speaking_repeat', content, clip);

let sent: { key: string | null; body: unknown }[] = [];
let results: (object | number)[] = [];
const ungraded = { attemptId: 5, isCorrect: null, score: null, explanation: null };

async function show(exercises: unknown[] = [speaking(), ex(2, 'fill_blank', {})]) {
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/attempts')) {
      sent.push({ key: new Headers(init?.headers).get('Idempotency-Key'), body: JSON.parse(String(init?.body)) });
      const next = (results.length > 1 ? results.shift() : results[0]) ?? ungraded;
      return typeof next === 'number' ? new Response('{}', { status: next }) : ok(next, 201);
    }
    if (path === '/ai/status') return ok({ available: true, tutorEnabled: true, used: 0, limit: 10, remaining: 10, resetsAt: meta.timestamp });
    if (path === '/media/9/access') return ok({ url: '/api/v1/media/9/content?expires=1&signature=s', expiresAt: meta.timestamp });
    if (path === '/learning/lessons/7') return ok({ words: [] });
    return ok({
      state: 'current', lesson: { id: 7, title: 'Gia đình', description: null }, level: { code: 'HSK1' }, position: 1,
      progress: { status: 'learning', completionPercent: 0 }, topics: [], standaloneExercises: exercises,
    });
  });
  const session: AuthSession = {
    getStatus: () => 'signed-in', subscribe: () => () => undefined, restore: jest.fn(), login: jest.fn(), register: jest.fn(), request, logout: jest.fn(),
  };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <SessionProvider session={session}>
        <QuizScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await screen.findByText('Câu hỏi 1');
  return view;
}

const SKIP = 'Không nói được lúc này';
const BLOCKED = 'Không ghi âm được: ứng dụng chưa được phép dùng micro hoặc máy không có micro. Bấm “Không nói được lúc này” để học tiếp.';
const flush = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));
const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const press = async (label: string) => {
  await act(async () => fireEvent.press(screen.getByLabelText(label)));
  await flush();
};
const off = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;
const status = () => screen.getByTestId('speaking-status').props.children as string;
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
const realOS = Platform.OS;

beforeEach(() => {
  jest.useFakeTimers();
  media.reset();
  sent = [];
  results = [ungraded];
});
afterEach(() => {
  Platform.OS = realOS;
  jest.useRealTimers();
});

describe('speaking_repeat', () => {
  it('shows the sample sentence and its audio, with "Tiếp tục" off and the skip on', async () => {
    await show();
    expect(screen.getByText('你好。')).toBeTruthy();
    expect(screen.getByLabelText('Phát câu mẫu')).toBeTruthy();
    expect(status()).toBe('Nghe câu mẫu rồi ghi âm giọng của bạn, tối đa 10 giây.');
    expect(off('Tiếp tục')).toBe(true);
    expect(off(SKIP)).toBe(false);
    await press('Tiếp tục');
    expect(sent).toEqual([]);
    expect(media.askPermission).not.toHaveBeenCalled();
  });

  it('works without a sample sentence; without audio it stays unsupported', async () => {
    await show([speaking({}), ex(2, 'fill_blank', {})]);
    expect(screen.getByLabelText('Ghi âm')).toBeTruthy();
    expect(screen.queryByTestId('speaking-reference')).toBeNull();
    await screen.unmount();
    await show([ex(1, 'speaking_repeat', {}), ex(2, 'fill_blank', {})]).catch(() => undefined);
    expect(screen.getByText('Dạng bài này sắp ra mắt.')).toBeTruthy();
  });

  it('records, says how long every 5 seconds, stops, and replays the take', async () => {
    await show();
    await press('Ghi âm');
    await wait(6000);
    expect(status()).toBe('Đang ghi âm 0:06, tự dừng sau 10 giây.');
    expect(announce.mock.calls.map(([text]) => text)).toEqual(['Đang ghi âm 0:00, tự dừng sau 10 giây.', 'Đang ghi âm 0:05, tự dừng sau 10 giây.']);
    expect(off('Tiếp tục')).toBe(true);
    await press('Dừng ghi');
    expect(status()).toBe('Đã ghi xong 0:06. Bấm “Nghe bạn đọc” để tự so với câu mẫu.');
    expect(announce).toHaveBeenLastCalledWith(status());
    expect(off('Tiếp tục')).toBe(false);
    await press('Nghe bạn đọc');
    expect(media.player.replace).toHaveBeenLastCalledWith({ uri: [...media.files][0] });
    expect(media.player.play).toHaveBeenCalled();
  });

  it('stops by itself after 10 seconds', async () => {
    await show();
    await press('Ghi âm');
    await wait(10_000);
    expect(status()).toMatch(/^Đã ghi xong 0:10\./);
    expect(media.recorderStop).toHaveBeenCalledTimes(1);
  });

  it('"Ghi lại" silences the take that plays and replaces its file', async () => {
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    const [first] = [...media.files];
    await press('Nghe bạn đọc');
    media.player.pause.mockClear();
    await press('Ghi lại');
    expect(media.player.pause).toHaveBeenCalled();
    expect(screen.queryByLabelText('Nghe bạn đọc')).toBeNull();
    expect(off('Tiếp tục')).toBe(false);
    await press('Dừng ghi');
    expect(media.files.size).toBe(1);
    expect(media.files.has(first as string)).toBe(false);
  });

  it.each([
    ['refused', () => (media.permission = { granted: false, canAskAgain: false })],
    ['the recorder fails to open', () => (media.prepareError = true)],
    ['the recorder fails to start', () => (media.recordError = true)],
  ])('keeps the earlier take when recording again is not possible (%s)', async (_why, breakIt) => {
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    const [first] = [...media.files];
    breakIt();
    await press('Ghi lại');
    expect(status()).toBe('Không ghi lại được. Bản ghi trước vẫn còn.');
    expect([...media.files]).toEqual([first]);
    await press('Nghe bạn đọc');
    expect(media.player.replace).toHaveBeenLastCalledWith({ uri: first });
    expect(off('Tiếp tục')).toBe(false);
  });

  it.each([
    ['no permission', () => (media.permission = { granted: false, canAskAgain: false })],
    ['a broken recorder', () => (media.prepareError = true)],
  ])('with %s says why and leaves only the skip', async (_why, breakIt) => {
    breakIt();
    await show();
    await press('Ghi âm');
    expect(status()).toBe(BLOCKED);
    expect(focus).toHaveBeenCalled();
    expect(screen.queryByLabelText('Ghi âm')).toBeNull();
    expect(screen.queryByLabelText('Tiếp tục')).toBeNull();
    await press(SKIP);
    expect(sent.map((s) => s.body)).toEqual([{ answer: { done: true }, durationSeconds: expect.any(Number) }]);
  });

  it('sends only done and shows a neutral result; the note follows the approved line; leaving deletes the take', async () => {
    results = [{ ...ungraded, explanation: '注意声调。' }, ungraded];
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    await press('Tiếp tục');
    expect(sent).toEqual([{ key: expect.stringMatching(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/), body: { answer: { done: true }, durationSeconds: expect.any(Number) } }]);
    expect(screen.getByText('Đã xong')).toBeTruthy();
    expect(screen.getByText('Bài này không chấm điểm.\n注意声调。')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('Đã xong. Bài này không chấm điểm. 注意声调。');
    expect(screen.queryByText(/Chính xác|Chưa đúng/)).toBeNull();
    expect(screen.queryByText('Hỏi AI')).toBeNull();
    expect(screen.queryByLabelText(SKIP)).toBeNull();
    expect(off('Ghi lại')).toBe(true);
    await press('Tiếp tục');
    expect(screen.getByLabelText('Câu 2 trên 2')).toBeTruthy();
    expect(media.files.size).toBe(0);
  });

  it('skips while recording: the microphone is freed', async () => {
    await show();
    await press('Ghi âm');
    await press(SKIP);
    expect(media.recorderStop).toHaveBeenCalled();
    expect(media.audioMode).toHaveBeenLastCalledWith(expect.objectContaining({ allowsRecording: false }));
  });

  it('skips while the permission is still asked: granted later, nothing records', async () => {
    let grant: (held: { granted: boolean; canAskAgain: boolean }) => void = () => undefined;
    media.askPermission.mockReturnValueOnce(new Promise((resolve) => (grant = resolve)));
    await show();
    await press('Ghi âm');
    await press(SKIP);
    await act(async () => grant({ granted: true, canAskAgain: true }));
    await flush();
    expect(media.record).not.toHaveBeenCalled();
    expect(screen.getByText('Đã xong')).toBeTruthy();
  });

  it('after the skip the screen reader goes to "Tiếp tục"; after a failed one it stays, and nothing is said twice', async () => {
    results = [503, ungraded];
    media.permission = { granted: false, canAskAgain: false };
    await show();
    await press('Ghi âm');
    focus.mockClear();
    await press(SKIP);
    expect(screen.getByText('Không gửi được câu trả lời. Vui lòng thử lại.')).toBeTruthy();
    expect(focus).not.toHaveBeenCalled();
    await press(SKIP);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('a failed send after a take does not read the take out again', async () => {
    results = [503];
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    announce.mockClear();
    await press('Tiếp tục');
    expect(announce.mock.calls).toEqual([['Không gửi được câu trả lời. Vui lòng thử lại.']]);
  });

  it('says it again when "Ghi lại" is refused a second time', async () => {
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    media.permission = { granted: false, canAskAgain: false };
    await press('Ghi lại');
    announce.mockClear();
    // As on a phone: the system's answer comes a moment after the press.
    media.askPermission.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(media.permission), 50)));
    await press('Ghi lại');
    await wait(50);
    expect(announce).toHaveBeenLastCalledWith('Không ghi lại được. Bản ghi trước vẫn còn.');
  });

  it('leaves no file when the card is left while "Ghi lại" opens the microphone', async () => {
    await show();
    await press('Ghi âm');
    await press('Dừng ghi');
    let open: () => void = () => undefined;
    media.prepareGate = new Promise((resolve) => (open = resolve));
    await press('Ghi lại');
    await screen.unmount();
    await act(async () => open());
    await flush();
    expect(media.files.size).toBe(0);
  });

  it('retries a failed send with the same key', async () => {
    results = [503, ungraded];
    await show();
    await press(SKIP);
    expect(screen.getByText('Không gửi được câu trả lời. Vui lòng thử lại.')).toBeTruthy();
    await press(SKIP);
    expect(screen.getByText('Đã xong')).toBeTruthy();
    expect(sent).toHaveLength(2);
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });

  it('on Android says why before the system asks; "Để sau" goes back to the card', async () => {
    Platform.OS = 'android';
    media.permission = { granted: false, canAskAgain: true };
    await show();
    await press('Ghi âm');
    expect(screen.getByText('Cho phép dùng micro')).toBeTruthy();
    expect(media.askPermission).not.toHaveBeenCalled();
    await press('Để sau');
    expect(screen.getByLabelText('Ghi âm')).toBeTruthy();
    expect(off(SKIP)).toBe(false);
  });
});
