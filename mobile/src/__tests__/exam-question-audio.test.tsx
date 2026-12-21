/** The clip of one question or group in the exam room (Q123; web exam-take.tsx; api.md A.9d media-grants), M7.7c Pha F. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, BackHandler, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamRoomScreen from '../app/exam/attempt/[attemptId]';
import { SessionProvider } from '../auth/session-context';
import { examServer, grantsView, group, media as mediaRef, ok, question, section, STARTED_AT } from '../../test-support/exam-fixtures';
import { media } from '../../test-support/fake-media';

/** Every focus effect of the mounted screen with its pending cleanup: `cover` / `uncover` run them as a blur and a focus do. */
const mockFocus = new Set<{ effect: () => void | (() => void); cleanup: void | (() => void) }>();
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ attemptId: '41' }),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      const entry = { effect, cleanup: effect() };
      mockFocus.add(entry);
      return () => {
        mockFocus.delete(entry);
        if (entry.cleanup) entry.cleanup();
      };
    }, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('expo-secure-store', () => ({ setItemAsync: jest.fn(async () => undefined), getItemAsync: jest.fn(async () => null), deleteItemAsync: jest.fn(async () => undefined) }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

type Server = ReturnType<typeof examServer>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const appListeners: ((state: AppStateStatus) => void)[] = [];
let announce: jest.SpyInstance;
const ERROR = 'Không tải được âm thanh.';
const clipUrl = (mediaId: number) => new RegExp(`^https://api\\.test/api/v1/media/${mediaId}/content\\?expires=\\d+&signature=(ab){32}$`);

/**
 * q1 has its own clip 801, q2 hears the clip 802 of its group, q3 and q4 have none. With `sectionFile`
 * the Listening section also has its one mp3 (501, Q387).
 */
const paper = (sectionFile = false) => [
  section(
    1,
    'listening',
    [group('s1-g1', [question(1, 'mcq', { audio: mediaRef(801, 'audio', { durationMs: 4_000 }) }), question(2)], { audio: mediaRef(802, 'audio', { durationMs: 9_000 }) }), group('s1-g2', [question(3)])],
    sectionFile ? { audio: mediaRef(501) } : {},
  ),
  section(2, 'reading', [group('s2-g1', [question(4)])]),
];
const clips = (over: Parameters<typeof examServer>[0] = {}) => examServer({ sections: paper(), ...over });

/** Lets pending replies land and moves the jest clocks (timers, `Date.now`, `performance.now`) by `ms`. */
const pass = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const toApp = (state: AppStateStatus) => act(async () => void (appListeners.forEach((listener) => listener(state)), await jest.advanceTimersByTimeAsync(0)));
/** What the player of the clip says. */
const clip = (patch: Parameters<typeof media.setClipStatus>[0]) => act(async () => void (media.setClipStatus(patch), await jest.advanceTimersByTimeAsync(0)));
const cover = () =>
  act(async () => {
    for (const entry of mockFocus) {
      if (entry.cleanup) entry.cleanup();
      entry.cleanup = undefined;
    }
    await jest.advanceTimersByTimeAsync(0);
  });
const uncover = () =>
  act(async () => {
    for (const entry of mockFocus) entry.cleanup = entry.effect();
    await jest.advanceTimersByTimeAsync(0);
  });

async function open(server: Server) {
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: server.request } as never}>
        <ExamRoomScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await pass();
  return view;
}
async function press(name: string) {
  await act(async () => void fireEvent.press(button(name)));
  await pass();
}
// The speeds are radios (a press says the new state on TalkBack); the other controls are buttons.
const button = (name: string) => screen.queryByRole('radio', { name }) ?? screen.getByRole('button', { name });
const state = (name: string) => button(name).props.accessibilityState as { disabled?: boolean; checked?: boolean; busy?: boolean };
/** The clip is loaded and runs: `seconds` of a 4 s file have been heard. */
const hear = (seconds = 1) => clip({ isLoaded: true, playing: true, currentTime: seconds, duration: 4 });
const finish = () => clip({ playing: false, didJustFinish: true, currentTime: 4 });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-07T02:00:00.000Z') });
  media.reset();
  jest.clearAllMocks();
  appListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListeners.push(listener);
    return { remove: () => void appListeners.splice(appListeners.indexOf(listener), 1) };
  });
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }));
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('which questions have a player', () => {
  it('a question with its own clip: speed first, then the clock and "Phát"; nothing is loaded before the press', async () => {
    const server = clips();
    await open(server);
    expect(screen.getByLabelText('Tốc độ phát phần nghe')).toBeTruthy();
    expect(state('1×')).toEqual({ checked: true, disabled: false });
    expect(state('0,75×')).toEqual({ checked: false, disabled: false });
    expect(screen.getByText('Tốc độ 1×')).toBeTruthy();
    expect(screen.getByText('00:00 / 00:00')).toBeTruthy();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    expect(media.clip.replace).not.toHaveBeenCalled();

    await press('Phát');
    expect(media.clip.replace).toHaveBeenCalledWith({ uri: expect.stringMatching(clipUrl(801)) });
    expect(media.clip.play).toHaveBeenCalledTimes(1);
    expect(server.grantReads()).toHaveLength(1);
  });

  it('a question without one hears the clip of its group', async () => {
    await open(clips());
    await press('Câu sau');
    await press('Phát');
    expect(media.clip.replace).toHaveBeenCalledWith({ uri: expect.stringMatching(clipUrl(802)) });
  });

  it('a question with neither has no player and no speed choice', async () => {
    await open(clips());
    await press('Câu sau');
    await press('Câu sau');
    expect(screen.getByText('Câu 3/4')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(screen.queryByLabelText('Tốc độ phát phần nghe')).toBeNull();
    expect(screen.queryByText(/^Tốc độ/)).toBeNull();
    expect(media.clip.replace).not.toHaveBeenCalled();
  });
});

describe('one listen per question', () => {
  it('says "Đang phát" with the position while it runs, then "Đã nghe" for good', async () => {
    await open(clips());
    await press('Phát');
    expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
    expect(screen.getByText('Đang phát')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Đang phát');
    await hear(2);
    expect(screen.getByText('00:02 / 00:04')).toBeTruthy();
    // No pause, no second start.
    await act(async () => void fireEvent.press(button('Đang phát')));
    expect(media.clip.replace).toHaveBeenCalledTimes(1);
    expect(media.clip.play).toHaveBeenCalledTimes(1);
    expect(media.clip.pause).not.toHaveBeenCalled();

    await finish();
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });
    expect(screen.getByText('Đã nghe')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Đã nghe');
    await act(async () => void fireEvent.press(button('Đã nghe')));
    expect(media.clip.play).toHaveBeenCalledTimes(1);

    await press('Câu sau');
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    await press('Câu trước');
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
  });

  it('a group clip is heard once by each question of the group', async () => {
    const server = examServer({ sections: [section(1, 'listening', [group('s1-g1', [question(1), question(2)], { audio: mediaRef(802) })])] });
    await open(server);
    await press('Phát');
    await hear();
    await finish();
    await press('Câu sau');
    await press('Phát');
    expect(media.clip.play).toHaveBeenCalledTimes(2);
  });

  it('a question left before "Phát" was pressed can still be heard', async () => {
    await open(clips());
    await press('Câu sau');
    await press('Câu trước');
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    expect(media.clip.pause).not.toHaveBeenCalled();
  });
});

describe('the speed', () => {
  it('chosen before the press is the rate the clip starts with, and stays the choice for the next question', async () => {
    await open(clips());
    await press('0,75×');
    expect(state('0,75×')).toEqual({ checked: true, disabled: false });
    expect(state('1×')).toEqual({ checked: false, disabled: false });
    expect(screen.getByText('Tốc độ 0,75×')).toBeTruthy();
    expect(media.clip.setPlaybackRate).not.toHaveBeenCalled();

    await press('Phát');
    expect(media.clip.setPlaybackRate.mock.calls).toEqual([[0.75]]);
    expect(media.clip.replace.mock.invocationCallOrder[0]).toBeLessThan(media.clip.setPlaybackRate.mock.invocationCallOrder[0]);
    expect(media.clip.setPlaybackRate.mock.invocationCallOrder[0]).toBeLessThan(media.clip.play.mock.invocationCallOrder[0]);
    await hear();
    await finish();

    await press('Câu sau');
    expect(state('0,75×')).toEqual({ checked: true, disabled: false });
    await press('1×');
    await press('Phát');
    expect(media.clip.setPlaybackRate.mock.calls).toEqual([[0.75], [1]]);
  });

  it('starts at 1× when nothing was chosen', async () => {
    await open(clips());
    await press('Phát');
    expect(media.clip.setPlaybackRate.mock.calls).toEqual([[1]]);
  });

  it('cannot be changed while the clip plays nor once it is heard', async () => {
    await open(clips());
    await press('Phát');
    await hear();
    for (const name of ['0,75×', '1×']) {
      expect(state(name).disabled).toBe(true);
      await act(async () => void fireEvent.press(button(name)));
    }
    expect(screen.getByText('Tốc độ 1×')).toBeTruthy();
    expect(media.clip.setPlaybackRate.mock.calls).toEqual([[1]]);

    await finish();
    expect(state('0,75×')).toEqual({ checked: false, disabled: true });
    expect(state('1×')).toEqual({ checked: true, disabled: true });
    await press('Câu sau');
    expect(state('0,75×')).toEqual({ checked: false, disabled: false });
  });
});

describe('whatever stops a running clip counts as its one listen', () => {
  it.each([
    [
      'another question is opened',
      async () => {
        await press('Câu sau');
        await press('Câu trước');
      },
    ],
    [
      'the review before submitting is opened',
      async () => {
        await press('Câu 1 trên 4. Mở danh sách câu hỏi');
        await press('Xem lại');
        expect(screen.queryByRole('button', { name: 'Đang phát' })).toBeNull();
        await press('Tiếp tục làm bài');
      },
    ],
    [
      'the app goes to the background',
      async () => {
        await toApp('background');
        await toApp('active');
      },
    ],
    [
      'another screen covers the room',
      async () => {
        await cover();
        await uncover();
      },
    ],
  ])('when %s', async (_name, awayAndBack) => {
    await open(clips());
    await press('Phát');
    await hear(2);
    await awayAndBack();
    expect(media.clip.pause).toHaveBeenCalledTimes(1);
    expect(media.clip.replace).toHaveBeenLastCalledWith(null);
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });
    expect(screen.getByText('00:00 / 00:00')).toBeTruthy();
    expect(state('1×').disabled).toBe(true);
    await act(async () => void fireEvent.press(button('Đã nghe')));
    expect(media.clip.play).toHaveBeenCalledTimes(1);
  });

  it('when the room locks, where nothing can be started any more', async () => {
    await open(clips({ elapsedSeconds: 2390 }));
    await press('Phát');
    await hear();
    await pass(10_000);
    expect(screen.getByRole('alert')).toHaveTextContent('Hết giờ. Bài làm đã được lưu.');
    expect(media.clip.pause).toHaveBeenCalledTimes(1);
    expect(media.clip.replace).toHaveBeenLastCalledWith(null);
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });

    await press('Câu sau');
    expect(state('Phát')).toEqual({ disabled: true, busy: false });
    expect(state('0,75×').disabled).toBe(true);
    await act(async () => void fireEvent.press(button('Phát')));
    expect(media.clip.play).toHaveBeenCalledTimes(1);
  });

  it('leaving the room silences the clip', async () => {
    const view = await open(clips());
    await press('Phát');
    await hear();
    await view.unmount();
    await pass();
    expect(media.clip.pause).toHaveBeenCalledTimes(1);
    expect(media.clip.replace).toHaveBeenLastCalledWith(null);
  });

  it('a mere iOS "inactive" (Control Center) stops nothing', async () => {
    await open(clips());
    await press('Phát');
    await hear();
    await toApp('inactive');
    await toApp('active');
    expect(media.clip.pause).not.toHaveBeenCalled();
    expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
  });

  it('a clip that is not running is neither paused nor marked', async () => {
    await open(clips());
    await toApp('background');
    await toApp('active');
    await cover();
    await uncover();
    expect(media.clip.pause).not.toHaveBeenCalled();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
  });

  it('starts nothing under another screen', async () => {
    await open(clips());
    await cover();
    await act(async () => void fireEvent.press(button('Phát')));
    await pass();
    expect(media.clip.play).not.toHaveBeenCalled();
    await uncover();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
  });
});

describe('a clip that fails', () => {
  const isGrants = (call: { path: string }) => call.path.endsWith('/media-grants');

  it('before "Phát" was pressed: one fresh grant, nothing said, and the listen is still there', async () => {
    const server = clips();
    await open(server);
    expect(server.grantReads()).toHaveLength(1);
    await clip({ error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.play).not.toHaveBeenCalled();
    expect(screen.queryByText(ERROR)).toBeNull();
    expect(screen.queryByText('Đã nghe')).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    expect(state('0,75×').disabled).toBe(false);
  });

  it('while it plays: one fresh grant and the same listen goes on; a second failure is said and leaves "Phát" usable', async () => {
    const server = clips();
    await open(server);
    await press('0,75×');
    await press('Phát');
    await hear();
    await clip({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.replace.mock.calls).toEqual([[{ uri: expect.stringMatching(clipUrl(801)) }], [{ uri: expect.stringMatching(clipUrl(801)) }]]);
    expect(media.clip.setPlaybackRate.mock.calls).toEqual([[0.75], [0.75]]);
    expect(media.clip.play).toHaveBeenCalledTimes(2);
    expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
    expect(screen.queryByText(ERROR)).toBeNull();

    await clip({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(screen.queryByText('Đã nghe')).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });

    await press('Phát');
    expect(media.clip.play).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(ERROR)).toBeNull();
    await hear();
    await finish();
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });
  });

  it('a clip that has failed before reads its grant anew on the next press, however fresh the kept one looks', async () => {
    const server = clips();
    await open(server);
    await press('Phát');
    await hear();
    await clip({ playing: false, error: 'HTTP 403' });
    await clip({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(2);
    expect(state('Phát')).toEqual({ disabled: false, busy: false });

    server.advance(7);
    await press('Phát');
    expect(server.grantReads()).toHaveLength(3);
    expect(media.clip.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining(`expires=${Date.parse(STARTED_AT) / 1000 + 307}&`) });
    expect(media.clip.play).toHaveBeenCalledTimes(3);
  });

  it('does not start again when the learner has opened another question before the fresh grant came', async () => {
    let held: ((reply: Response) => void) | null = null;
    let hold = false;
    const server = clips({ route: (call) => (hold && isGrants(call) ? new Promise<Response>((resolve) => (held = resolve)) : undefined) });
    await open(server);
    await press('Phát');
    await hear();
    hold = true;
    await clip({ playing: false, error: 'HTTP 403' });
    await press('Câu sau');
    hold = false;
    await act(async () => void (held?.(ok(grantsView([801, 802]))), await jest.advanceTimersByTimeAsync(0)));
    expect(media.clip.play).toHaveBeenCalledTimes(1);
    expect(media.clip.replace).not.toHaveBeenLastCalledWith({ uri: expect.stringMatching(clipUrl(801)) });

    // The error took no listen and went away with the question.
    await press('Câu trước');
    expect(screen.queryByText(ERROR)).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
  });

  it('says so when no fresh grant can be read, and "Phát" can be pressed again', async () => {
    const server = clips();
    await open(server);
    await press('Phát');
    await hear();
    server.failNext('network', isGrants);
    await clip({ playing: false, error: 'HTTP 403' });
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(media.clip.play).toHaveBeenCalledTimes(1);
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    await press('Phát');
    expect(media.clip.play).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(ERROR)).toBeNull();
  });
});

describe('the grants of a clip', () => {
  const isGrants = (call: { path: string }) => call.path.endsWith('/media-grants');
  const expiry = (secondsAfterStart: number) => `expires=${Date.parse(STARTED_AT) / 1000 + secondsAfterStart}&`;

  it('are read once for the whole paper while they are fresh', async () => {
    const server = clips();
    await open(server);
    await press('Phát');
    await hear();
    await finish();
    await press('Câu sau');
    // 284 s on: the grant of 300 s still has more than 15 s.
    server.advance(284);
    await pass(284_000);
    await press('Phát');
    expect(server.grantReads()).toHaveLength(1);
    expect(media.clip.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining(expiry(300)) });
  });

  it('a grant inside its last 15 s is read anew before the clip starts', async () => {
    const server = clips();
    await open(server);
    server.advance(286);
    await pass(286_000);
    await press('Phát');
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.replace.mock.calls).toEqual([[{ uri: expect.stringContaining(expiry(586)) }]]);
    expect(media.clip.play).toHaveBeenCalledTimes(1);
  });

  it('the question coming on screen and the press on "Phát" share one read', async () => {
    let held: ((reply: Response) => void) | null = null;
    let hold = false;
    const server = clips({ route: (call) => (hold && isGrants(call) ? new Promise<Response>((resolve) => (held = resolve)) : undefined) });
    await open(server);
    await pass(286_000);
    hold = true;
    await act(async () => void fireEvent.press(button('Câu sau')));
    await act(async () => void fireEvent.press(button('Phát')));
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.play).not.toHaveBeenCalled();
    // No turn before there is a grant to play: the button waits, nothing says "Đang phát".
    expect(state('Phát')).toEqual({ disabled: true, busy: true });
    expect(screen.queryByText('Đang phát')).toBeNull();

    await act(async () => void (held?.(ok(grantsView([801, 802], { grants: grantsView([801, 802]).grants.map((grant) => ({ ...grant, expiresAt: '2026-12-07T02:09:46.000Z' })) }))), await jest.advanceTimersByTimeAsync(0)));
    expect(server.grantReads()).toHaveLength(2);
    expect(media.clip.replace.mock.calls).toEqual([[{ uri: expect.stringMatching(clipUrl(802)) }]]);
    expect(media.clip.play).toHaveBeenCalledTimes(1);
  });

  it('a clip the server reports unusable: the message stands in place of the player, the speed choice stays', async () => {
    await open(clips({ unavailable: [801] }));
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(screen.queryByText('00:00 / 00:00')).toBeNull();
    expect(screen.getByLabelText('Tốc độ phát phần nghe')).toBeTruthy();
    await press('Câu sau');
    expect(screen.queryByText(ERROR)).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
  });

  it('grants that cannot be read: the message, and the next question with a clip reads them again', async () => {
    const server = clips();
    server.failNext('network', isGrants);
    await open(server);
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(server.grantReads()).toHaveLength(1);

    await press('Câu sau');
    expect(server.grantReads()).toHaveLength(2);
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    await press('Câu trước');
    expect(server.grantReads()).toHaveLength(2);
    expect(screen.queryByText(ERROR)).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
  });

  it('keeps every signed URL in memory: nothing with a signature reaches the secure store, a file or the log', async () => {
    const store = jest.requireMock<Record<'setItemAsync' | 'getItemAsync' | 'deleteItemAsync', jest.Mock>>('expo-secure-store');
    const logs = (['log', 'warn', 'error', 'info', 'debug'] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined));
    const server = clips();
    await open(server);
    await press('Phát');
    await hear();
    await clip({ playing: false, error: 'HTTP 403' });
    await hear();
    await finish();
    await press('Câu sau');
    await press('Phát');
    expect(media.clip.play).toHaveBeenCalledTimes(3);
    const written = JSON.stringify([store.setItemAsync.mock.calls, store.getItemAsync.mock.calls, store.deleteItemAsync.mock.calls]);
    expect(written).not.toContain('signature=');
    expect(written).not.toContain('/content?');
    // Nor a file, nor a log line.
    const filed = JSON.stringify([[...media.files], media.paths]);
    expect(filed).not.toContain('signature=');
    expect(filed).not.toContain('/content?');
    expect(JSON.stringify(logs.flatMap((log) => log.mock.calls.flat().map(String)))).not.toContain('signature=');
  });
});

describe('the section file while a clip has its turn (Q387)', () => {
  /** The section mp3 is 90 s into its 600 s and audible. */
  async function withSectionFile() {
    const server = examServer({ sections: paper(true), elapsedSeconds: 90 });
    await open(server);
    await act(async () => void (media.setStatus({ isLoaded: true, duration: 600 }), await jest.advanceTimersByTimeAsync(0)));
    await act(async () => void (media.setStatus({ playing: true, currentTime: 90 }), await jest.advanceTimersByTimeAsync(0)));
    expect(screen.getByText('Đang phát phần nghe')).toBeTruthy();
    expect(media.player.muted).toBe(false);
    return server;
  }

  it('is muted from the press to the end of the clip, and goes on by the clock: no pause, no seek', async () => {
    await withSectionFile();
    await press('Phát');
    expect(media.player.muted).toBe(true);
    expect(media.clip.muted).toBe(false);
    await hear(2);
    await pass(3_000);
    expect(media.player.muted).toBe(true);
    expect(screen.getByText('Đang phát phần nghe')).toBeTruthy();
    expect(screen.getByText('Còn lại 08:27')).toBeTruthy();
    expect(media.player.pause).not.toHaveBeenCalled();
    expect(media.player.seekTo).toHaveBeenCalledTimes(1);

    await finish();
    expect(media.player.muted).toBe(false);
    expect(media.player.pause).not.toHaveBeenCalled();
  });

  it.each([
    ['another question is opened', () => press('Câu sau')],
    ['the review before submitting is opened', async () => (await press('Câu 1 trên 4. Mở danh sách câu hỏi'), await press('Xem lại'))],
  ])('is heard again as soon as %s', async (_name, leave) => {
    await withSectionFile();
    await press('Phát');
    await hear();
    expect(media.player.muted).toBe(true);
    await leave();
    expect(media.player.muted).toBe(false);
    expect(media.player.pause).not.toHaveBeenCalled();
  });

  it('a clip left while its grant is still read was not heard, and the section file was never muted', async () => {
    let held: ((reply: Response) => void) | null = null;
    let hold = false;
    const soon = (ids: number[]) => grantsView(ids, { grants: grantsView(ids).grants.map((grant) => ({ ...grant, expiresAt: '2026-12-07T02:00:10.000Z' })) });
    // Every grant is inside its last 15 s, so the press has to read a new one; that read is held.
    const isGrants = (call: { path: string }) => call.path.endsWith('/media-grants');
    const server = examServer({
      sections: paper(true),
      elapsedSeconds: 90,
      route: (call) => (!isGrants(call) ? undefined : hold ? new Promise<Response>((resolve) => (held = resolve)) : ok(soon([501, 801, 802]))),
    });
    await open(server);
    await act(async () => void (media.setStatus({ isLoaded: true, duration: 600 }), await jest.advanceTimersByTimeAsync(0)));
    await act(async () => void (media.setStatus({ playing: true, currentTime: 90 }), await jest.advanceTimersByTimeAsync(0)));
    const muted: boolean[] = [];
    let silent = false;
    Object.defineProperty(media.player, 'muted', { configurable: true, get: () => silent, set: (next: boolean) => void (muted.push(next), (silent = next)) });
    try {
      hold = true;
      await act(async () => void fireEvent.press(button('Phát')));
      expect(state('Phát')).toEqual({ disabled: true, busy: true });
      expect(screen.queryByText('Đang phát')).toBeNull();
      // A second press while the grant is read asks for nothing more.
      await act(async () => void fireEvent.press(button('Phát')));
      const reads = server.grantReads().length;

      await act(async () => void fireEvent.press(button('Câu sau')));
      await act(async () => void fireEvent.press(button('Câu trước')));
      hold = false;
      await act(async () => void (held?.(ok(grantsView([501, 801, 802]))), await jest.advanceTimersByTimeAsync(0)));
      expect(server.grantReads()).toHaveLength(reads);
      expect(state('Phát')).toEqual({ disabled: false, busy: false });
      expect(screen.queryByText('Đã nghe')).toBeNull();
      expect(media.clip.replace).not.toHaveBeenCalled();
      expect(media.clip.play).not.toHaveBeenCalled();
      expect(muted).not.toContain(true);

      // The listen is still there.
      await press('Phát');
      expect(media.clip.play).toHaveBeenCalledTimes(1);
      expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
    } finally {
      Object.defineProperty(media.player, 'muted', { configurable: true, writable: true, enumerable: true, value: false });
    }
  });

  it('a clip that never starts is given up after 15 s: one fresh grant, then the message, no listen used, section file heard again', async () => {
    const server = await withSectionFile();
    const reads = server.grantReads().length;
    await press('Phát');
    await pass(14_000);
    expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
    expect(server.grantReads()).toHaveLength(reads);

    // Nothing played for 15 s: the silent source is dropped and the clip starts once more on a fresh grant.
    await pass(1_000);
    expect(server.grantReads()).toHaveLength(reads + 1);
    expect(media.clip.replace.mock.calls).toEqual([[{ uri: expect.stringMatching(clipUrl(801)) }], [null], [{ uri: expect.stringMatching(clipUrl(801)) }]]);
    expect(media.clip.play).toHaveBeenCalledTimes(2);
    expect(media.player.muted).toBe(true);

    await pass(15_000);
    expect(server.grantReads()).toHaveLength(reads + 1);
    expect(media.clip.replace).toHaveBeenLastCalledWith(null);
    expect(media.clip.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(screen.queryByText('Đã nghe')).toBeNull();
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    expect(media.player.muted).toBe(false);
    expect(media.player.pause).not.toHaveBeenCalled();
  });

  it('a clip that goes on playing is never given up, and none is once it has ended', async () => {
    const server = await withSectionFile();
    const reads = server.grantReads().length;
    await press('Phát');
    for (const second of [1, 2, 3]) {
      await pass(10_000);
      await hear(second);
    }
    expect(state('Đang phát')).toEqual({ disabled: true, busy: true });
    expect(media.clip.replace).toHaveBeenCalledTimes(1);
    await finish();
    await pass(60_000);
    expect(state('Đã nghe')).toEqual({ disabled: true, busy: false });
    expect(screen.queryByText(ERROR)).toBeNull();
    expect(server.grantReads()).toHaveLength(reads);
  });

  it('is heard again when the clip fails for good', async () => {
    await withSectionFile();
    await press('Phát');
    await clip({ error: 'HTTP 403' });
    expect(media.player.muted).toBe(true);
    await clip({ error: 'HTTP 403' });
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
    expect(media.player.muted).toBe(false);
  });
});

describe('entering the room again', () => {
  it('allows a new listen: the marks live in the open room only (Q123)', async () => {
    const server = clips();
    const view = await open(server);
    await press('0,75×');
    await press('Phát');
    await hear();
    await finish();
    expect(state('Đã nghe').disabled).toBe(true);
    await view.unmount();
    await pass();

    await open(server);
    expect(state('Phát')).toEqual({ disabled: false, busy: false });
    expect(state('1×')).toEqual({ checked: true, disabled: false });
    await press('Phát');
    expect(media.clip.play).toHaveBeenCalledTimes(2);
  });
});
