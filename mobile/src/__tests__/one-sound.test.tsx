/** One sound at a time across lesson audio, the phone's voice and a take (M7.7b Pha 2d). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Platform, Pressable, Text, type AppStateStatus } from 'react-native';

import { LessonAudioProvider, useLessonAudio } from '../audio/lesson-audio';
import { SessionProvider } from '../auth/session-context';
import { media } from '../../test-support/fake-media';

const mockBlur: { cleanup: (() => void) | null } = { cleanup: null };
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        const cleanup = effect();
        mockBlur.cleanup = cleanup ?? null;
        return cleanup;
      }, [effect]),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const grant = () =>
  new Response(JSON.stringify({ success: true, data: { url: '/api/v1/media/3/content?s=1', expiresAt: meta.timestamp }, meta }), { status: 200 });
const finishMic = jest.fn(async () => undefined);

function Probe() {
  const audio = useLessonAudio();
  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityLabel={label} onPress={onPress}>
      <Text>{label}</Text>
    </Pressable>
  );
  return (
    <>
      <Text testID="state">{`${audio.voice} ${audio.current?.phase ?? 'quiet'} ${audio.speechFailed ? 'failed' : 'ok'}`}</Text>
      {button('clip', () => audio.toggle(3))}
      {button('say', () => audio.speak('认识', 0.9))}
      {button('slow', () => audio.speak('我们', 0.6))}
      {button('take', () => audio.playFile('file:///data/cache/ExpoAudio/take.m4a'))}
      {button('quiet', () => audio.stop())}
      {button('hold', () => void audio.holdMic(finishMic))}
    </>
  );
}

const request = jest.fn(async () => grant());
async function show() {
  await render(
    <SessionProvider session={{ request } as never}>
      <LessonAudioProvider>
        <Probe />
      </LessonAudioProvider>
    </SessionProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const state = () => screen.getByTestId('state').props.children as string;
const order = (first: jest.Mock, then: jest.Mock) => Math.max(...first.mock.invocationCallOrder) < Math.min(...then.mock.invocationCallOrder);

let appStateListeners: ((state: AppStateStatus) => void)[] = [];
beforeEach(() => {
  media.reset();
  request.mockImplementation(async () => grant());
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return { remove: () => undefined } as never;
  });
});
afterEach(() => jest.restoreAllMocks());

describe('the phone’s voice', () => {
  it('reads with the Chinese voice at the asked speed', async () => {
    await show();
    expect(state()).toBe('ready quiet ok');
    await press('say');
    expect(media.speak).toHaveBeenCalledWith('认识', expect.objectContaining({ rate: 0.9, language: 'zh-CN' }));
  });

  it('says there is none on a phone without a Chinese voice, or whose voices cannot be read, and stays silent', async () => {
    media.voices = [{ identifier: 'en', name: 'en', language: 'en-US', quality: 'Default' }];
    await show();
    expect(state()).toBe('none quiet ok');
    await press('say');
    expect(media.speak).not.toHaveBeenCalled();
    await screen.unmount();
    media.getVoices.mockRejectedValueOnce(new Error('no engine'));
    await show();
    expect(state()).toBe('none quiet ok');
  });

  it('drops the report when the sound is stopped or a recording is asked for', async () => {
    await show();
    for (const leave of ['quiet', 'clip']) {
      await press('say');
      await act(async () => media.speak.mock.lastCall?.[1].onError?.(new Error('x')));
      await press(leave);
      expect(state()).toContain(' ok');
    }
  });

  it('reports a sentence the phone could not read, until the next one', async () => {
    await show();
    await press('say');
    await act(async () => media.speak.mock.calls[0]?.[1].onError?.(new Error('x')));
    expect(state()).toBe('ready quiet failed');
    await press('slow');
    expect(state()).toBe('ready quiet ok');
  });
});

describe('one sound at a time', () => {
  it('speaking stops the clip that plays, then stops older speech before it starts', async () => {
    await show();
    await press('clip');
    expect(media.player.play).toHaveBeenCalledTimes(1);
    media.player.pause.mockClear();
    media.speechStop.mockClear();
    await press('say');
    expect(media.player.pause).toHaveBeenCalled();
    expect(state()).toBe('ready quiet ok');
    expect(order(media.speechStop, media.speak as jest.Mock)).toBe(true);
  });

  it('a clip stops the speech that is being read', async () => {
    await show();
    await press('say');
    media.speechStop.mockClear();
    await press('clip');
    expect(media.speechStop).toHaveBeenCalled();
    expect(order(media.speechStop, media.player.play)).toBe(true);
  });

  it('a clip asked for before the speech does not start once its grant arrives', async () => {
    let answer: (response: Response) => void = () => undefined;
    request.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    await show();
    await press('clip');
    await press('say');
    await act(async () => answer(grant()));
    expect(media.player.play).not.toHaveBeenCalled();
  });

  it('of two quick presses only the last is read', async () => {
    let release: () => void = () => undefined;
    media.speechStop.mockImplementationOnce(() => new Promise<undefined>((resolve) => (release = () => resolve(undefined))));
    await show();
    await press('say');
    await press('slow');
    await act(async () => release());
    expect(media.speak.mock.calls.map((call) => call[0])).toEqual(['我们']);
  });

  it('plays a take through the same player, silencing the voice first', async () => {
    await show();
    await press('say');
    media.speechStop.mockClear();
    await press('take');
    expect(media.speechStop).toHaveBeenCalled();
    expect(media.player.replace).toHaveBeenCalledWith({ uri: 'file:///data/cache/ExpoAudio/take.m4a' });
    expect(order(media.player.replace, media.player.play)).toBe(true);
  });

  it('finishes a recording before any sound starts', async () => {
    await show();
    await press('hold');
    await press('say');
    expect(order(finishMic, media.speak as jest.Mock)).toBe(true);
    finishMic.mockClear();
    await press('clip');
    expect(finishMic).toHaveBeenCalledTimes(1);
    finishMic.mockClear();
    await press('quiet');
    expect(finishMic).not.toHaveBeenCalled();
  });

  it.each([
    ['say', [1, 0]],
    ['clip', [0, 1]],
  ])('starts nothing until the recording is really finished (%s)', async (label, started) => {
    let finished: () => void = () => undefined;
    finishMic.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finished = () => resolve(undefined))));
    await show();
    await press('hold');
    await press(label);
    expect([media.speak.mock.calls.length, request.mock.calls.length]).toEqual([0, 0]);
    await act(async () => finished());
    // [sentences read, media grants asked]
    expect([media.speak.mock.calls.length, request.mock.calls.length]).toEqual(started);
  });

  it('keeps the iOS audio session open, so pausing a clip cannot cut the voice that follows', async () => {
    await show();
    expect(media.playerOptions).toHaveBeenCalledWith(null, { keepAudioSessionActive: true });
  });

  it('leaves the Android audio focus to expo-audio, so other apps resume after a sound', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await show();
    expect(media.playerOptions.mock.lastCall).toEqual([null, undefined]);
  });

  const background = async () => act(async () => appStateListeners.forEach((listener) => listener('background')));
  const blur = async () => act(async () => mockBlur.cleanup?.());

  it.each([
    ['the app goes to the background', background],
    ['the screen loses focus', blur],
  ])('does not start a clip whose grant arrives after %s', async (_name, leave) => {
    let answer: (response: Response) => void = () => undefined;
    request.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    await show();
    await press('clip');
    await leave();
    await act(async () => answer(grant()));
    expect(media.player.play).not.toHaveBeenCalled();
  });

  it.each([
    ['the app goes to the background', background],
    ['the screen loses focus', blur],
  ])('does not start a sentence still waiting its turn when %s', async (_name, leave) => {
    let release: () => void = () => undefined;
    media.speechStop.mockImplementationOnce(() => new Promise<undefined>((resolve) => (release = () => resolve(undefined))));
    await show();
    await press('say');
    await leave();
    await act(async () => release());
    expect(media.speak).not.toHaveBeenCalled();
  });

  it.each([
    ['the app goes to the background', async () => act(async () => appStateListeners.forEach((listener) => listener('background')))],
    ['the screen loses focus', async () => act(async () => mockBlur.cleanup?.())],
    ['the screen closes', async () => void (await screen.unmount())],
  ])('stops the voice when %s', async (_name, leave) => {
    await show();
    await press('say');
    media.speechStop.mockClear();
    await leave();
    expect(media.speechStop).toHaveBeenCalled();
  });
});
