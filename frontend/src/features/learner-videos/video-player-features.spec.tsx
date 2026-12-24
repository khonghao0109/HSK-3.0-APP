import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { replace, goToConsent, recorderLimits, toast } = vi.hoisted(() => ({
  replace: vi.fn(),
  toast: vi.fn(),
  goToConsent: vi.fn(),
  recorderLimits: [] as number[],
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/features/learner-shell/learner-toast', () => ({
  useLearnerToast: () => toast,
}));
vi.mock('@/lib/api/learner-session-failure', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  goToConsent,
}));
vi.mock('@/features/learner-lesson/recording', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordingSupported: () => true,
  useRecorder: (limitMs: number) => {
    recorderLimits.push(limitMs);
    return {
      state: 'idle',
      elapsedMs: 0,
      url: null,
      start: vi.fn(),
      stop: vi.fn(),
    };
  },
}));

import { CONSENT_RESPONSE_HEADER } from '@/lib/api/learner-session-failure';

import { VideoPlayer } from './video-player';
import type { LearnerVideoDetail } from './video-values';
import { resetYoutubeApiForTest } from './youtube-api';

const video: LearnerVideoDetail = {
  id: 7,
  title: 'Chào hỏi',
  channel: null,
  description: null,
  youtubeVideoId: 'dQw4w9WgXcQ',
  level: { id: 1, code: 'HSK1', name: 'HSK 1' },
  subtitleDurationMs: 9000,
  lineCount: 2,
  lines: [
    {
      startMs: 1000,
      endMs: 3000,
      hanzi: '你好',
      pinyin: 'nǐ hǎo',
      meaningVi: 'Xin chào',
    },
    {
      startMs: 5000,
      endMs: 9000,
      hanzi: '谢谢',
      pinyin: 'xièxie',
      meaningVi: 'Cảm ơn',
    },
  ],
  words: [
    {
      hanzi: '你好',
      wordId: 11,
      levelCode: 'HSK1',
      pinyin: 'nǐ hǎo',
      meaningVi: 'xin chào',
      occurrences: 1,
      saved: false,
    },
    {
      hanzi: '谢谢',
      wordId: 12,
      levelCode: 'HSK2',
      pinyin: 'xièxie',
      meaningVi: 'cảm ơn',
      occurrences: 1,
      saved: true,
    },
    {
      hanzi: '甪',
      wordId: null,
      levelCode: null,
      pinyin: null,
      meaningVi: null,
      occurrences: 1,
      saved: false,
    },
  ],
};

type Events = {
  onReady: (event: { target: Fake }) => void;
  onStateChange: (event: { data: number; target: Fake }) => void;
  onPlaybackRateChange: (event: { data: number }) => void;
  onError: (event: { data: number }) => void;
  onApiChange: (event: { target: Fake }) => void;
};
type Fake = ReturnType<typeof fakePlayer>;
function fakePlayer() {
  return {
    time: 0,
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
    getCurrentTime() {
      return this.time;
    },
    getDuration: () => 9,
    setPlaybackRate: vi.fn(),
    getAvailablePlaybackRates: () => [1, 1.25],
    unloadModule: vi.fn(),
    destroy: vi.fn(),
  };
}

let player: Fake;
let events: Events;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  player = fakePlayer();
  recorderLimits.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetYoutubeApiForTest();
  document.head.innerHTML = '';
});

/** Presses "Phát video", answers the API load with the fake player, and plays. */
async function start(shown: LearnerVideoDetail = video) {
  render(<VideoPlayer video={shown} />);
  fireEvent.click(screen.getByRole('button', { name: 'Phát video' }));
  await act(async () => {
    Reflect.set(window, 'YT', {
      Player: function Player(_el: HTMLElement, options: { events: Events }) {
        events = options.events;
        return player;
      },
    });
    Reflect.get(window, 'onYouTubeIframeAPIReady')();
  });
  await act(async () => events.onReady({ target: player }));
  await act(async () => events.onStateChange({ data: 1, target: player }));
}

async function playAt(seconds: number) {
  player.time = seconds;
  await act(async () => vi.advanceTimersByTimeAsync(250));
}

describe('VideoPlayer (M3.8b C3)', () => {
  it('fails after 15 s when the iframe_api never loads, and "Thử lại" loads the script again', async () => {
    render(<VideoPlayer video={video} />);
    fireEvent.click(screen.getByRole('button', { name: 'Phát video' }));
    await act(async () => vi.advanceTimersByTimeAsync(14_900));
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(200));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.',
    );
    expect(
      within(alert).getByRole('link', { name: 'Mở trên YouTube' }),
    ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(
      document.querySelectorAll(
        'script[src="https://www.youtube.com/iframe_api"]',
      ),
    ).toHaveLength(2);
  });

  it('fails after 15 s when the player never calls onReady, ignores a late onReady, and retries at once', async () => {
    let built = 0;
    render(<VideoPlayer video={video} />);
    fireEvent.click(screen.getByRole('button', { name: 'Phát video' }));
    await act(async () => {
      vi.advanceTimersByTime(5_000);
      Reflect.set(window, 'YT', {
        Player: function Player(_el: HTMLElement, options: { events: Events }) {
          built += 1;
          events = options.events;
          return player;
        },
      });
      Reflect.get(window, 'onYouTubeIframeAPIReady')();
    });
    await act(async () => vi.advanceTimersByTimeAsync(10_100));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được trình phát YouTube',
    );
    expect(player.destroy).toHaveBeenCalled();
    await act(async () => events.onReady({ target: player }));
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    // The script is loaded (YT.Player exists) and YouTube never calls ready again: retry builds at once.
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(built).toBe(2);
  });

  it('shows the line at the player time, keeps it in a gap, and seeks to a tapped line', async () => {
    await start();
    const subtitle = screen.getByTestId('video-subtitle');
    await playAt(1.5);
    expect(subtitle).toHaveTextContent('你好nǐ hǎoXin chào');
    await playAt(4);
    expect(subtitle).toHaveTextContent('你好nǐ hǎoXin chào');
    fireEvent.click(
      screen.getByRole('button', { name: 'Phát từ câu 2: 谢谢' }),
    );
    expect(player.seekTo).toHaveBeenLastCalledWith(5, true);
    expect(subtitle).toHaveTextContent('谢谢xièxieCảm ơn');
  });

  it('highlights the word being read without changing the text of the live region (Q572)', async () => {
    await start({
      ...video,
      lines: [
        {
          startMs: 1000,
          endMs: 4000,
          hanzi: '你好，谢谢老师',
          pinyin: 'nǐ hǎo, xièxie lǎoshī',
          meaningVi: 'Chào, cảm ơn thầy',
        },
        {
          startMs: 5000,
          endMs: 6000,
          hanzi: '你好老师',
          pinyin: 'nǐ hǎo lǎoshī',
          meaningVi: 'Chào thầy',
        },
      ],
    });
    const subtitle = screen.getByTestId('video-subtitle');
    expect(subtitle).toHaveAttribute('aria-live', 'polite');
    const state = (karaoke: string) =>
      [...subtitle.querySelectorAll(`[data-karaoke="${karaoke}"]`)].map(
        (span) => span.textContent,
      );
    await playAt(1.5);
    expect(state('now')).toEqual(['你好']);
    expect(state('next')).toEqual(['，', '谢谢', '老', '师']);
    const text = subtitle.textContent;
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) =>
      changes.push(...records),
    );
    observer.observe(subtitle, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    await playAt(2.6);
    observer.disconnect();
    expect(state('past')).toEqual(['你好', '，']);
    expect(state('now')).toEqual(['谢谢']);
    expect(subtitle.textContent).toBe(text);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((change) => change.type === 'attributes')).toBe(true);
    // Past the end of the line, kept on screen in the gap: nothing is highlighted.
    await playAt(4.5);
    expect(subtitle.querySelectorAll('[data-karaoke]')).toHaveLength(0);
    expect(subtitle.textContent).toBe(text);
    // A new line replaces every span, even one with the same text, so the whole line is read.
    const first = subtitle.querySelector('span');
    expect(first).toHaveTextContent('你好');
    await playAt(5.2);
    expect(state('now')).toEqual(['你好']);
    expect(first?.isConnected).toBe(false);
  });

  it('scrolls only the lines box to centre the line being played, unless the learner just scrolled it (Q574)', async () => {
    await start();
    const box = screen.getByRole('list', { name: 'Các câu trong video' });
    expect(box).toHaveAttribute('tabindex', '0');
    // jsdom has no layout: give the box and the second line their geometry.
    const scrolled: number[] = [];
    Object.defineProperties(box, {
      scrollTop: { set: (top: number) => scrolled.push(top), get: () => 0 },
      clientHeight: { value: 300 },
      scrollHeight: { value: 2000 },
    });
    Object.defineProperties(box.children[1]!, {
      offsetTop: { value: 500 },
      offsetHeight: { value: 40 },
    });
    const pageScroll = vi.fn();
    vi.stubGlobal('scrollTo', pageScroll);
    await playAt(5.5);
    expect(scrolled).toEqual([370]);
    // The learner scrolls the box: the next lines do not move it for 4 s.
    fireEvent.wheel(box);
    await playAt(1.5);
    await playAt(5.5);
    expect(scrolled).toEqual([370]);
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    await playAt(1.5);
    expect(scrolled).toEqual([370, 0]);
    expect(pageScroll).not.toHaveBeenCalled();
  });

  it('loops the current line and changes speed among the rates the video has', async () => {
    await start();
    await playAt(1.5);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    await playAt(3.2);
    expect(player.seekTo).toHaveBeenLastCalledWith(1, true);
    expect(screen.getByRole('button', { name: '0,75×' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '1,25×' }));
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.25);
    expect(screen.getByText('Tốc độ 1,25×')).toBeInTheDocument();
  });

  it('moves the loop to a tapped line instead of jumping back to the old one', async () => {
    await start();
    await playAt(1.5);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Phát từ câu 2: 谢谢' }),
    );
    player.seekTo.mockClear();
    await playAt(5);
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(screen.getByTestId('video-subtitle')).toHaveTextContent(
      '谢谢xièxieCảm ơn',
    );
    expect(screen.getByRole('button', { name: 'Lặp câu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('ends the loop when the YouTube controls jump far past the looped line', async () => {
    await start();
    await playAt(1.5);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    player.seekTo.mockClear();
    await playAt(8);
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(screen.getByTestId('video-subtitle')).toHaveTextContent(
      '谢谢xièxieCảm ơn',
    );
    expect(screen.getByRole('button', { name: 'Lặp câu' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps the loop when the tab comes back after time ran on while hidden, and goes back to the line', async () => {
    await start();
    await playAt(1.5);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    await playAt(8);
    player.seekTo.mockClear();
    player.seekTo.mockImplementation((seconds: number) => {
      player.time = seconds;
    });
    visibility.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(250);
    });
    visibility.mockRestore();
    expect(player.seekTo).toHaveBeenCalledWith(1, true);
    expect(screen.getByRole('button', { name: 'Lặp câu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('loops the line kept on screen in a gap, even when pressed long after it ended', async () => {
    await start();
    await playAt(4.2);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    await playAt(4.4);
    expect(player.seekTo).toHaveBeenLastCalledWith(1, true);
    expect(screen.getByRole('button', { name: 'Lặp câu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps Lặp câu pressable before the first line, so the loop can be turned off', async () => {
    await start();
    await playAt(1.5);
    fireEvent.click(screen.getByRole('button', { name: 'Lặp câu' }));
    await playAt(0.5);
    const loop = screen.getByRole('button', { name: 'Lặp câu' });
    expect(loop).toBeEnabled();
    fireEvent.click(loop);
    expect(loop).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles play with Space unless a control has focus', async () => {
    await start();
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Lặp câu' }), {
      key: ' ',
    });
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
  });

  it('Space pauses while the video is buffering (state 3), instead of resuming it', async () => {
    await start();
    player.playVideo.mockClear();
    await act(async () => events.onStateChange({ data: 3, target: player }));
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.playVideo).not.toHaveBeenCalled();
  });

  it('shows "Mở trên YouTube" when the owner blocks embedding (101/150)', async () => {
    await start();
    await act(async () => events.onError({ data: 150 }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Chủ video không cho phát',
    );
    expect(
      screen.getByRole('link', { name: 'Mở trên YouTube' }),
    ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it.each([
    [2, 'Video này có thông tin không hợp lệ'],
    [5, 'Trình phát không phát được video này'],
    [100, 'Video này đã bị gỡ hoặc chuyển sang riêng tư'],
  ])(
    'says what YouTube error %i means, with "Mở trên YouTube" and no retry',
    async (code, text) => {
      await start();
      await act(async () => events.onError({ data: code }));
      expect(screen.getByRole('alert')).toHaveTextContent(text);
      expect(
        screen.getByRole('link', { name: 'Mở trên YouTube' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    },
  );

  it('keeps the network sentence and "Thử lại" for an error code it does not know', async () => {
    await start();
    await act(async () => events.onError({ data: 153 }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được trình phát YouTube',
    );
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it("turns YouTube's own captions off when the player is ready", async () => {
    await start();
    expect(player.unloadModule).toHaveBeenCalledWith('captions');
  });

  it('turns the captions off again when YouTube loads its captions module after playback starts', async () => {
    await start();
    player.unloadModule.mockClear();
    await act(async () => events.onApiChange({ target: player }));
    expect(player.unloadModule).toHaveBeenCalledWith('captions');
  });

  it('switches the words between the whole video and the line being played, with the level chips and the count (Q573)', async () => {
    await start();
    const words = screen.getByRole('region', { name: 'Từ vựng trong video' });
    const listed = () =>
      within(words)
        .queryAllByRole('listitem')
        .map((item) => item.querySelector('b')?.textContent);
    const mode = (name: string) =>
      within(
        within(words).getByRole('group', { name: 'Phạm vi từ vựng' }),
      ).getByRole('button', { name });
    expect(mode('Cả video')).toHaveAttribute('aria-pressed', 'true');
    expect(listed()).toEqual(['你好', '谢谢', '甪']);
    expect(words).toHaveTextContent('3 từ');
    fireEvent.click(mode('Câu đang phát'));
    expect(mode('Câu đang phát')).toHaveAttribute('aria-pressed', 'true');
    expect(listed()).toEqual([]);
    expect(words).toHaveTextContent('Chưa phát tới câu nào');
    expect(words).toHaveTextContent('0 từ');
    await playAt(1.5);
    expect(listed()).toEqual(['你好']);
    expect(words).toHaveTextContent('1 từ');
    // In the gap after a line, its words stay.
    await playAt(4);
    expect(listed()).toEqual(['你好']);
    await playAt(5.5);
    expect(listed()).toEqual(['谢谢']);
    expect(
      within(words).getByRole('button', { name: 'Đã lưu 谢谢' }),
    ).toBeInTheDocument();
    fireEvent.click(within(words).getByRole('button', { name: 'HSK 1' }));
    expect(listed()).toEqual([]);
    expect(words).toHaveTextContent('Không có từ ở cấp này');
    expect(words).toHaveTextContent('0 từ');
    fireEvent.click(within(words).getByRole('button', { name: 'HSK 2' }));
    expect(listed()).toEqual(['谢谢']);
    // The list changes with every line: it is never read out by itself.
    expect(within(words).getByRole('list').closest('[aria-live]')).toBeNull();
    fireEvent.click(mode('Cả video'));
    expect(listed()).toEqual(['谢谢']);
  });

  it('saves and unsaves the word by its own wordId, and hides the button without one', async () => {
    const fetchMock = vi.fn(
      async (_url: string, init?: RequestInit) =>
        new Response(
          JSON.stringify({ data: { saved: init?.method === 'POST' } }),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await start();
    const words = screen.getByRole('region', { name: 'Từ vựng trong video' });
    expect(
      within(words).getAllByRole('button', { name: /lưu/iu }),
    ).toHaveLength(2);
    const save = within(words).getByRole('button', { name: 'Lưu để ôn: 你好' });
    expect(save).toHaveAttribute('aria-pressed', 'false');
    expect(save).toHaveTextContent('Lưu để ôn');
    await act(async () => fireEvent.click(save));
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/dictionary/words/11/save',
      { method: 'POST' },
    );
    expect(save).toHaveAttribute('aria-pressed', 'true');
    expect(save).toHaveTextContent('Đã lưu');
    // The name follows the visible text (WCAG 2.5.3), with the word added.
    expect(save).toHaveAccessibleName('Đã lưu 你好');
    expect(toast).toHaveBeenLastCalledWith('Đã lưu 你好 vào sổ từ');
    await act(async () =>
      fireEvent.click(
        within(words).getByRole('button', { name: 'Đã lưu 谢谢' }),
      ),
    );
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/dictionary/words/12/save',
      { method: 'DELETE' },
    );
    expect(toast).toHaveBeenLastCalledWith('Đã bỏ 谢谢 khỏi sổ từ');
    fireEvent.click(within(words).getByRole('button', { name: 'HSK 2' }));
    expect(within(words).queryByText('你好')).toBeNull();
  });

  it('keeps a saved word saved after a level chip hides and shows it again', async () => {
    const fetchMock = vi.fn(
      async (_url: string, init?: RequestInit) =>
        new Response(
          JSON.stringify({ data: { saved: init?.method === 'POST' } }),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await start();
    const words = screen.getByRole('region', { name: 'Từ vựng trong video' });
    await act(async () =>
      fireEvent.click(
        within(words).getByRole('button', { name: 'Lưu để ôn: 你好' }),
      ),
    );
    fireEvent.click(within(words).getByRole('button', { name: 'HSK 2' }));
    expect(within(words).queryByText('你好')).toBeNull();
    fireEvent.click(within(words).getByRole('button', { name: 'Tất cả' }));
    const save = within(words).getByRole('button', { name: 'Đã lưu 你好' });
    expect(save).toHaveAttribute('aria-pressed', 'true');
    expect(save).toHaveTextContent('Đã lưu');
    await act(async () => fireEvent.click(save));
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/dictionary/words/11/save',
      { method: 'DELETE' },
    );
  });

  it('sends a learner without consent to the consent page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{}', {
            status: 403,
            headers: { [CONSENT_RESPONSE_HEADER]: 'required' },
          }),
      ),
    );
    await start();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Lưu để ôn: 你好' })),
    );
    expect(goToConsent).toHaveBeenCalled();
  });

  it('records shadowing for at most 10 seconds and pauses the video first', async () => {
    await start();
    expect(recorderLimits.every((limit) => limit === 10_000)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Shadowing (ghi âm)' }));
    expect(player.pauseVideo).toHaveBeenCalled();
    expect(screen.getByText(/chưa chấm điểm phát âm/u)).toBeInTheDocument();
  });
});
