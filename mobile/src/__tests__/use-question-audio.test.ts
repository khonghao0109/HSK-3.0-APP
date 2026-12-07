/** The one-listen rule inside the hook itself: the screen disables its button, so only a direct call reaches this guard (M7.7c Pha G). */
import { act, renderHook } from '@testing-library/react-native';

import { useQuestionAudio, type ExamGrantSet, type QuestionAudioInput } from '../exam/use-question-audio';
import { media } from '../../test-support/fake-media';

jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-07T02:00:00.000Z') });
  media.reset();
});
afterEach(() => {
  jest.useRealTimers();
});

const tick = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));

/** Clips 801 (q1) and 802 (q2), both with a grant that is still fresh. */
function setUp() {
  const grant = (id: number) => ({ uri: `https://api.test/clip-${id}`, expiresAt: Date.now() + 300_000 });
  const grants: ExamGrantSet = { byMedia: new Map([[801, grant(801)], [802, grant(802)]]), unavailable: new Set() };
  const loadGrants = jest.fn(async () => grants);
  const q1: QuestionAudioInput = { questionKey: 'q1', mediaId: 801, locked: false, hidden: false, grants, grantsFailed: false, loadGrants };
  return { q1, q2: { ...q1, questionKey: 'q2', mediaId: 802 }, loadGrants };
}

describe('play() on a question already heard', () => {
  it('starts nothing after the clip ran to its end', async () => {
    const { q1, loadGrants } = setUp();
    const { result } = await renderHook(() => useQuestionAudio(q1));
    await act(async () => result.current?.play());
    await tick();
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(result.current?.state).toBe('playing');
    await act(async () => void media.setStatus({ isLoaded: true, didJustFinish: true, currentTime: 4, duration: 4 }));
    expect(result.current?.state).toBe('heard');

    await act(async () => result.current?.play());
    await tick();
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(media.player.replace).toHaveBeenCalledTimes(1);
    expect(loadGrants).not.toHaveBeenCalled();
    expect(result.current?.state).toBe('heard');
  });

  it('starts nothing after the question was left mid-play, and a stale grant is not read again', async () => {
    const { q1, q2, loadGrants } = setUp();
    const { result, rerender } = await renderHook((input: QuestionAudioInput) => useQuestionAudio(input), { initialProps: q1 });
    await act(async () => result.current?.play());
    await tick();
    await rerender(q2);
    await rerender(q1);
    expect(result.current?.state).toBe('heard');
    // Past the life of the grant: a play that got through would ask for a new one.
    await act(async () => void (await jest.advanceTimersByTimeAsync(300_000)));
    media.player.replace.mockClear();

    await act(async () => result.current?.play());
    await tick();
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(media.player.replace).not.toHaveBeenCalled();
    expect(loadGrants).not.toHaveBeenCalled();
    expect(result.current?.state).toBe('heard');
  });
});
