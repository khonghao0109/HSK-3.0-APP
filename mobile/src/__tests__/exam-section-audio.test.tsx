import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { examServer, STARTED_AT } from '../../test-support/exam-fixtures';
import { media } from '../../test-support/fake-media';
import { useSectionAudio, type SectionAudioInput } from '../exam/use-section-audio';
import { ExamListeningBar } from '../ui/exam-listening-bar';

jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }) }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

type Server = ReturnType<typeof examServer>;
const GRANT_URL = /^https:\/\/api\.test\/api\/v1\/media\/501\/content\?expires=\d+&signature=(ab){32}$/;
const appListeners: ((state: AppStateStatus) => void)[] = [];
const refresh = jest.fn<Promise<string | null>, []>();

function Room(props: SectionAudioInput) {
  const { retry, ...audio } = useSectionAudio(props);
  return <ExamListeningBar title="Nghe" {...audio} onRetry={retry} />;
}

const input = (server: Server, over: Partial<SectionAudioInput> = {}): SectionAudioInput => ({
  session: server,
  attemptId: 41,
  mediaId: 501,
  startedAt: STARTED_AT,
  serverNow: server.serverNow(),
  locked: false,
  refreshServerNow: refresh,
  ...over,
});

/** Lets pending promises settle and moves the clocks (jest timers, `Date.now`, `performance.now`) by `ms`. */
const pass = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const report = (patch: Parameters<typeof media.setStatus>[0]) => act(async () => void (media.setStatus(patch), await jest.advanceTimersByTimeAsync(0)));
const toApp = (state: AppStateStatus) => act(async () => void (appListeners.forEach((listener) => listener(state)), await jest.advanceTimersByTimeAsync(0)));

/** A 600 s file on an attempt that started `elapsedSeconds` ago, mounted and granted. */
async function open(elapsedSeconds: number, over: Partial<SectionAudioInput> = {}) {
  const server = examServer({ elapsedSeconds });
  refresh.mockImplementation(async () => server.serverNow());
  const view = await render(<Room {...input(server, over)} />);
  await pass();
  return { server, view };
}
const loaded = () => report({ isLoaded: true, duration: 600 });
const seeks = () => media.player.seekTo.mock.calls.map(([seconds]) => seconds);

beforeEach(() => {
  jest.useFakeTimers();
  media.reset();
  refresh.mockReset();
  appListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListeners.push(listener);
    return { remove: () => void appListeners.splice(appListeners.indexOf(listener), 1) };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useSectionAudio', () => {
  it('seeks to the server position once loaded, then plays', async () => {
    const { server } = await open(90);
    expect(server.grantReads()).toHaveLength(1);
    expect(media.player.replace).toHaveBeenCalledWith({ uri: expect.stringMatching(GRANT_URL) });
    expect(screen.getByText('Đang tải phần nghe…')).toBeTruthy();
    expect(media.player.seekTo).not.toHaveBeenCalled();
    expect(media.player.play).not.toHaveBeenCalled();

    await loaded();
    expect(seeks()).toEqual([90]);
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(media.player.seekTo.mock.invocationCallOrder[0]).toBeLessThan(media.player.play.mock.invocationCallOrder[0]);

    await report({ playing: true, currentTime: 90 });
    expect(screen.getByText('Đang phát phần nghe')).toBeTruthy();
    expect(screen.getByText('Còn lại 08:30')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Vị trí phần nghe' }).props.accessibilityValue).toEqual({ min: 0, max: 100, now: 15, text: undefined });
    expect(screen.getByLabelText('Âm thanh Nghe')).toBeTruthy();
  });

  it('never plays a file the attempt has already outrun', async () => {
    await open(700);
    await loaded();
    expect(screen.getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(media.player.play).not.toHaveBeenCalled();
    expect(media.player.seekTo).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Còn lại/)).toBeNull();
    expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(100);
  });

  it('ends when the clock passes the end of the file, whatever the player says', async () => {
    await open(590);
    await loaded();
    await report({ playing: true, currentTime: 590 });
    media.player.pause.mockClear();
    await pass(11_000);
    expect(screen.getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(media.player.pause).toHaveBeenCalled();
  });

  it('re-seeks only when the player is more than 2 s away from the clock', async () => {
    await open(90);
    await loaded();
    await report({ playing: true, currentTime: 91.5 });
    expect(seeks()).toEqual([90]);
    await report({ currentTime: 95 });
    expect(seeks()).toEqual([90, 90]);
  });

  it('back in the foreground: reads the server time again, re-seeks there and plays', async () => {
    const { server } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    refresh.mockClear();
    await toApp('background');
    expect(media.player.pause).toHaveBeenCalledTimes(1);
    // The device clocks stood still: only the server knows that 30 s went by.
    server.advance(30);
    await toApp('active');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seeks()).toEqual([90, 120]);
    expect(media.player.play).toHaveBeenCalledTimes(2);
  });

  it('back from a mere "inactive" (Control Center, the notification shade): no pause, and a seek only when the player is off the clock', async () => {
    const { server } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await toApp('inactive');
    await toApp('active');
    expect(media.player.pause).not.toHaveBeenCalled();
    expect(seeks()).toEqual([90]);

    // The sound did stop under the overlay (a phone call): the player is 30 s behind the clock.
    await toApp('inactive');
    server.advance(30);
    await toApp('active');
    expect(media.player.pause).not.toHaveBeenCalled();
    expect(seeks()).toEqual([90, 120]);
  });

  it('under another screen: pauses and stays silent; back on top: reads the server time again, re-seeks there and plays', async () => {
    const { server, view } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    refresh.mockClear();
    await view.rerender(<Room {...input(server, { covered: true })} />);
    await pass();
    expect(media.player.pause).toHaveBeenCalledTimes(1);
    await report({ playing: false });
    await pass(20_000);
    // Neither started again by the tick nor taken for a stalled source.
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(server.grantReads()).toHaveLength(1);
    expect(media.player.replace).not.toHaveBeenCalledWith(null);
    expect(refresh).not.toHaveBeenCalled();

    server.advance(30);
    await view.rerender(<Room {...input(server)} />);
    await pass();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seeks()).toEqual([90, 120]);
    expect(media.player.play).toHaveBeenCalledTimes(2);
  });

  it('a file that finishes loading under another screen is heard only once the room is back on top', async () => {
    const { server, view } = await open(90, { covered: true });
    await loaded();
    await pass(5_000);
    expect(media.player.play).not.toHaveBeenCalled();
    await view.rerender(<Room {...input(server)} />);
    await pass();
    expect(seeks().at(-1)).toBe(95);
    expect(media.player.play).toHaveBeenCalledTimes(1);
  });

  it('the app coming back while the room is still under another screen starts no sound', async () => {
    const { server, view } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await view.rerender(<Room {...input(server, { covered: true })} />);
    await pass();
    await toApp('background');
    await toApp('active');
    await pass(5_000);
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(seeks()).toEqual([90]);
  });

  it('never moves back: an older server time read on return leaves the position where it is', async () => {
    await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    refresh.mockResolvedValue(new Date(Date.parse(STARTED_AT) + 30_000).toISOString());
    await toApp('background');
    await toApp('active');
    expect(seeks()).toEqual([90, 90]);
  });

  it('reads nothing on return to the foreground once the room is locked', async () => {
    const { server, view } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await view.rerender(<Room {...input(server, { locked: true })} />);
    await pass();
    refresh.mockClear();
    await toApp('background');
    await toApp('active');
    expect(refresh).not.toHaveBeenCalled();
    expect(media.player.seekTo).toHaveBeenCalledTimes(1);
  });

  it('a player error gets a fresh grant and a seek to the position of that moment', async () => {
    const { server } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await pass(20_000);
    await report({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(2);
    expect(media.player.replace).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Đang tải phần nghe…')).toBeTruthy();
    await loaded();
    expect(seeks()).toEqual([90, 110]);
    expect(media.player.play).toHaveBeenCalledTimes(2);
  });

  it('stops after 3 reconnects in a row and offers "Thử lại"', async () => {
    const { server } = await open(90);
    for (let failure = 1; failure <= 3; failure += 1) await report({ error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(4);
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();

    await report({ error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(4);
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Thử lại' })));
    await pass();
    expect(server.grantReads()).toHaveLength(5);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    expect(screen.getByText('Đang phát phần nghe')).toBeTruthy();
  });

  it('counts reconnects from zero again once the sound has played', async () => {
    const { server } = await open(90);
    await report({ error: 'HTTP 403' });
    await report({ error: 'HTTP 403' });
    await loaded();
    await report({ playing: true, currentTime: 90 });
    for (let failure = 1; failure <= 3; failure += 1) await report({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(6);
    expect(screen.getByText('Đang tải phần nghe…')).toBeTruthy();
  });

  it('a grant that cannot be read is an error the learner can retry', async () => {
    const server = examServer({ elapsedSeconds: 90 });
    refresh.mockImplementation(async () => server.serverNow());
    server.failNext('network', (call) => call.path.endsWith('/media-grants'));
    await render(<Room {...input(server)} />);
    await pass();
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(media.player.replace).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Thử lại' })));
    await pass();
    expect(media.player.replace).toHaveBeenCalledWith({ uri: expect.stringMatching(GRANT_URL) });
  });

  it('a file that loaded once and then died keeps its countdown and ends when the clock passes its length', async () => {
    await open(590);
    await loaded();
    await report({ playing: true, currentTime: 590 });
    for (let failure = 1; failure <= 4; failure += 1) await report({ playing: false, error: 'HTTP 403' });
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    await pass(3_000);
    expect(screen.getByText('Còn lại 00:07')).toBeTruthy();

    await pass(8_000);
    expect(screen.getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByText(/^Còn lại/)).toBeNull();
  });

  it('a file that never loaded is over once the clock passes the length the snapshot gives (milliseconds)', async () => {
    const server = examServer({ elapsedSeconds: 700, unavailable: [501] });
    refresh.mockImplementation(async () => server.serverNow());
    await render(<Room {...input(server, { durationMs: 600_000 })} />);
    await pass();
    expect(screen.getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByText(/^Còn lại/)).toBeNull();
    expect(media.player.play).not.toHaveBeenCalled();
  });

  it('a file that never loaded, on an older snapshot in seconds: retry until its length has passed, with no countdown from the guess', async () => {
    await open(590, { durationMs: 600 });
    for (let failure = 1; failure <= 4; failure += 1) await report({ error: 'HTTP 403' });
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(screen.queryByText(/^Còn lại/)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();

    await pass(11_000);
    expect(screen.getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByText(/^Còn lại/)).toBeNull();
  });

  it.each([null, 0, undefined])('a file that never loaded and has no length in the snapshot (%s) stays an error with "Thử lại"', async (durationMs) => {
    const server = examServer({ elapsedSeconds: 7_000, unavailable: [501] });
    refresh.mockImplementation(async () => server.serverNow());
    await render(<Room {...input(server, { durationMs })} />);
    await pass(30_000);
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(screen.queryByText('Phần nghe đã kết thúc')).toBeNull();
  });

  it('a sound that stays silent for 15 s in the foreground is reconnected', async () => {
    const { server } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await report({ playing: false });
    await pass(14_000);
    expect(server.grantReads()).toHaveLength(1);
    await pass(1_000);
    expect(server.grantReads()).toHaveLength(2);
  });

  it('muted: silent without pausing or moving, also on a new source, and audible again afterwards', async () => {
    const { server, view } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    expect(media.player.muted).toBe(false);
    await view.rerender(<Room {...input(server, { muted: true })} />);
    expect(media.player.muted).toBe(true);
    await pass(10_000);
    expect(media.player.pause).not.toHaveBeenCalled();
    expect(seeks()).toEqual([90]);
    expect(screen.getByText('Còn lại 08:20')).toBeTruthy();

    await report({ playing: false, error: 'HTTP 403' });
    expect(media.player.replace).toHaveBeenCalledTimes(2);
    expect(media.player.muted).toBe(true);
    await view.rerender(<Room {...input(server)} />);
    expect(media.player.muted).toBe(false);
  });

  it('has no pause, seek, replay or speed control, and never changes the rate', async () => {
    await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await pass(30_000);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(media.player.setPlaybackRate).not.toHaveBeenCalled();
    expect(media.player.pause).not.toHaveBeenCalled();
    expect(screen.getByText('Còn lại 08:00')).toBeTruthy();
  });

  it('asks for no grant when locked, and locking the room silences the player', async () => {
    const server = examServer({ elapsedSeconds: 90 });
    refresh.mockImplementation(async () => server.serverNow());
    const view = await render(<Room {...input(server, { locked: true })} />);
    await pass(5_000);
    expect(server.grantReads()).toHaveLength(0);
    expect(media.player.replace).not.toHaveBeenCalled();
    expect(view.toJSON()).toBeNull();

    await view.rerender(<Room {...input(server)} />);
    await pass();
    await loaded();
    await report({ playing: true, currentTime: 90 });
    expect(server.grantReads()).toHaveLength(1);
    await view.rerender(<Room {...input(server, { locked: true })} />);
    await pass();
    expect(media.player.pause).toHaveBeenCalledTimes(1);
    expect(media.player.replace).toHaveBeenLastCalledWith(null);
    expect(view.toJSON()).toBeNull();
  });

  it('unmount stops the sound and leaves no timer or listener behind', async () => {
    const { server, view } = await open(90);
    await loaded();
    await report({ playing: true, currentTime: 90 });
    await view.unmount();
    expect(media.player.pause).toHaveBeenCalledTimes(1);
    // React's own zero-delay work first; the hook's interval would still be counted after it.
    await pass();
    expect(jest.getTimerCount()).toBe(0);
    expect(appListeners).toHaveLength(0);
    media.player.play.mockClear();
    await report({ playing: false, error: 'HTTP 403' });
    expect(server.grantReads()).toHaveLength(1);
    expect(media.player.play).not.toHaveBeenCalled();
  });
});

describe('ExamListeningBar', () => {
  it('renders no button other than "Thử lại", and only in the error phase', async () => {
    const onRetry = jest.fn();
    const view = await render(<ExamListeningBar title="Nghe" phase="error" remainingSeconds={510} positionRatio={0.15} onRetry={onRetry} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].props.accessibilityLabel).toBe('Thử lại');
    expect(screen.getByText('Không tải được âm thanh.')).toBeTruthy();
    await act(async () => fireEvent.press(buttons[0]));
    expect(onRetry).toHaveBeenCalledTimes(1);

    for (const phase of ['loading', 'playing', 'ended'] as const) {
      await view.rerender(<ExamListeningBar title="Nghe" phase={phase} remainingSeconds={510} positionRatio={0.15} onRetry={onRetry} />);
      expect(screen.queryAllByRole('button')).toHaveLength(0);
    }
  });
});
