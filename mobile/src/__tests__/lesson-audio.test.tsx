import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { AudioButton, LessonAudioProvider } from '../audio/lesson-audio';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

type Status = { isLoaded: boolean; playing: boolean; didJustFinish: boolean; error: string | null };
const mockPlayer = { replace: jest.fn(), play: jest.fn(), pause: jest.fn(), seekTo: jest.fn() };
const mockStatus: { set: (status: Status) => void } = { set: () => undefined };
const mockBlur: { cleanup: (() => void) | null } = { cleanup: null };

jest.mock('expo-audio', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useAudioPlayer: () => mockPlayer,
    useAudioPlayerStatus: () => {
      const [status, set] = useState<Status>({ isLoaded: false, playing: false, didJustFinish: false, error: null });
      mockStatus.set = set;
      return status;
    },
    setAudioModeAsync: jest.fn(async () => undefined),
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        mockBlur.cleanup = effect() ?? null;
      }, [effect]),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const grant = (id: number, n: number) =>
  new Response(
    JSON.stringify({ success: true, data: { url: `/api/v1/media/${id}/content?expires=1&signature=s${n}`, expiresAt: '2026-12-03T00:05:00.000Z' }, meta }),
    { status: 200 },
  );

function show(request: AuthSession['request']) {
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
    <SessionProvider session={session}>
      <LessonAudioProvider>
        <AudioButton mediaId={3} label="Nghe phát âm 爸爸" />
        <AudioButton mediaId={4} label="Nghe cả đoạn" />
      </LessonAudioProvider>
    </SessionProvider>,
  );
}

let grants = 0;
const request = jest.fn(async (path: string) => grant(Number(path.split('/')[2]), (grants += 1)));
afterEach(() => jest.restoreAllMocks());
beforeEach(() => {
  grants = 0;
  jest.clearAllMocks();
});

describe('lesson audio (expo-audio, A.11 grants)', () => {
  it('gets a grant, plays it from the API origin, and labels every control', async () => {
    await show(request);
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe phát âm 爸爸')));
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledWith('/media/3/access', undefined);
    expect(mockPlayer.replace).toHaveBeenCalledWith({ uri: 'https://api.test/api/v1/media/3/content?expires=1&signature=s1' });
    expect(screen.getByLabelText('Nghe cả đoạn')).toBeTruthy();
  });

  it('plays one audio at a time: a second control replaces the first', async () => {
    await show(request);
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe phát âm 爸爸')));
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalledTimes(1));
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe cả đoạn')));
    await waitFor(() => expect(mockPlayer.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining('/media/4/content') }));
    expect(mockPlayer.replace).toHaveBeenCalledTimes(2);
  });

  it('stops when the screen loses focus and when the app goes to the background', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    });
    await show(request);
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe cả đoạn')));
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalled());
    mockPlayer.pause.mockClear(); // the press itself pauses whatever played before
    await act(async () => listeners.forEach((listener) => listener('background')));
    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    await act(async () => mockBlur.cleanup?.());
    expect(mockPlayer.pause).toHaveBeenCalledTimes(2);
  });

  it('asks for a new grant once when playback fails (expired URL), then shows the error', async () => {
    await show(request);
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe cả đoạn')));
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalledTimes(1));
    await act(async () => mockStatus.set({ isLoaded: false, playing: false, didJustFinish: false, error: '403' }));
    await waitFor(() => expect(mockPlayer.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining('signature=s2') }));
    expect(screen.queryByText('Không phát được âm thanh.')).toBeNull();
    await act(async () => mockStatus.set({ isLoaded: false, playing: false, didJustFinish: false, error: '403 again' }));
    expect(await screen.findByText('Không phát được âm thanh.')).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('shows the error when the grant cannot be fetched', async () => {
    const failing = jest.fn(async () => new Response('{}', { status: 403 }));
    await show(failing);
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe phát âm 爸爸')));
    expect(await screen.findByText('Không phát được âm thanh.')).toBeTruthy();
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });

  const state = (label: string) => screen.getByLabelText(label).props.accessibilityState;
  const playing: Status = { isLoaded: true, playing: true, didJustFinish: false, error: null };
  /** Plays "爸爸", then holds the grant of the next press until the test answers it. */
  async function playThenHoldSecond() {
    let answer: (response: Response) => void = () => undefined;
    let calls = 0;
    await show(
      jest.fn(async () => ((calls += 1) === 1 ? grant(3, 1) : new Promise<Response>((resolve) => (answer = resolve)))),
    );
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe phát âm 爸爸')));
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalledTimes(1));
    await act(async () => mockStatus.set(playing));
    expect(state('Nghe phát âm 爸爸')).toMatchObject({ selected: true });
    mockPlayer.pause.mockClear();
    await act(async () => fireEvent.press(screen.getByLabelText('Nghe cả đoạn')));
    return (response: Response) => act(async () => answer(response));
  }

  it('pauses the first sound at the press, and the second button reflects only its own sound', async () => {
    const answer = await playThenHoldSecond();
    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(state('Nghe cả đoạn')).toMatchObject({ busy: true, selected: false });
    expect(state('Nghe phát âm 爸爸')).toMatchObject({ busy: false, selected: false });
    await answer(grant(4, 2));
    // The player still reports the first sound until the new one sends a status.
    expect(state('Nghe cả đoạn')).toMatchObject({ busy: true, selected: false });
    await act(async () => mockStatus.set({ ...playing }));
    expect(state('Nghe cả đoạn')).toMatchObject({ busy: false, selected: true });
  });

  it('leaves nothing playing when the second grant fails, and only the second button says so', async () => {
    const answer = await playThenHoldSecond();
    await answer(new Response('{}', { status: 403 }));
    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Không phát được âm thanh.')).toHaveLength(1);
    expect(state('Nghe cả đoạn')).toMatchObject({ busy: false, selected: false });
    expect(state('Nghe phát âm 爸爸')).toMatchObject({ busy: false, selected: false });
  });
});
