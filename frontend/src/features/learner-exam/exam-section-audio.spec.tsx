import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { examAttemptSectionSchema } from './exam-contract';
import type { ListeningClock } from './exam-listening-clock';
import { ExamSectionAudio } from './exam-section-audio';

const DURATION = 600;
const time = { elapsed: 0 };
const clock: ListeningClock = {
  elapsed: () => time.elapsed,
  ready: async () => undefined,
};

let play: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  time.elapsed = 0;
  play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(async () => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 20; index += 1) await Promise.resolve();
  });
}

function mount(
  loadSrc = vi.fn<() => Promise<string | null>>(
    async () => '/api/learner/media/9/content?a=1',
  ),
) {
  const view = render(
    <ExamSectionAudio title="Nghe hiểu" clock={clock} loadSrc={loadSrc} />,
  );
  const element = view.container.querySelector('audio') as HTMLAudioElement;
  let current = 0;
  let rate = 1;
  Object.defineProperty(element, 'duration', {
    configurable: true,
    get: () => DURATION,
  });
  Object.defineProperty(element, 'currentTime', {
    configurable: true,
    get: () => current,
    set: (value: number) => {
      current = value;
    },
  });
  Object.defineProperty(element, 'playbackRate', {
    configurable: true,
    get: () => rate,
    set: (value: number) => {
      rate = value;
    },
  });
  return { ...view, element, loadSrc };
}

async function loaded(element: HTMLAudioElement): Promise<void> {
  await flush();
  fireEvent.loadedMetadata(element);
  await flush();
}

const status = () => screen.getByTestId('listening-status').textContent;

describe('ExamSectionAudio (Q387)', () => {
  it('loads the granted src and starts at the server position after a reload', async () => {
    time.elapsed = 125;
    const { element, loadSrc } = mount();
    await loaded(element);
    expect(loadSrc).toHaveBeenCalledTimes(1);
    expect(element.getAttribute('src')).toBe(
      '/api/learner/media/9/content?a=1',
    );
    expect(element.currentTime).toBe(125);
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.playing(element);
    expect(status()).toBe('Đang phát phần nghe');
    expect(screen.getByText('Còn lại 07:55')).toBeInTheDocument();
  });

  it('says the part is over once the elapsed time passes the file length', async () => {
    time.elapsed = DURATION + 5;
    const { element } = mount();
    await loaded(element);
    expect(play).not.toHaveBeenCalled();
    expect(status()).toBe('Phần nghe đã kết thúc');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers "Bắt đầu nghe" when autoplay is blocked and recomputes the position on click', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    time.elapsed = 3;
    const { element } = mount();
    await loaded(element);
    expect(status()).toContain('Phần nghe vẫn đang chạy');
    time.elapsed = 48;
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu nghe' }));
    expect(element.currentTime).toBe(48);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('asks for a fresh grant when the media errors and jumps to the right place', async () => {
    const loadSrc = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce('/api/learner/media/9/content?grant=old')
      .mockResolvedValueOnce('/api/learner/media/9/content?grant=new');
    const { element } = mount(loadSrc);
    await loaded(element);
    fireEvent.playing(element);
    time.elapsed = 320;
    fireEvent.error(element);
    await loaded(element);
    expect(loadSrc).toHaveBeenCalledTimes(2);
    expect(element.getAttribute('src')).toBe(
      '/api/learner/media/9/content?grant=new',
    );
    expect(element.currentTime).toBe(320);
  });

  it('stops retrying after repeated failures and lets the learner reconnect', async () => {
    const { element, loadSrc } = mount();
    await loaded(element);
    for (let index = 0; index < 4; index += 1) {
      fireEvent.error(element);
      await flush();
    }
    expect(loadSrc).toHaveBeenCalledTimes(4);
    expect(status()).toBe('Không tải được âm thanh.');
    time.elapsed = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await loaded(element);
    expect(loadSrc).toHaveBeenCalledTimes(5);
    expect(element.currentTime).toBe(200);
  });

  it('reconnects by itself when the network comes back', async () => {
    const loadSrc = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue('/api/learner/media/9/content?grant=back');
    const { element } = mount(loadSrc);
    await flush();
    expect(status()).toBe('Không tải được âm thanh.');
    time.elapsed = 75;
    fireEvent(window, new Event('online'));
    await loaded(element);
    expect(element.currentTime).toBe(75);
  });

  it('jumps ahead after the browser stalls, undoes seeks and speed changes, and resumes a pause', async () => {
    const { element } = mount();
    await loaded(element);
    fireEvent.playing(element);
    time.elapsed = 90;
    element.currentTime = 40;
    fireEvent.playing(element);
    expect(element.currentTime).toBe(90);
    element.currentTime = 5;
    fireEvent.seeking(element);
    expect(element.currentTime).toBe(90);
    element.playbackRate = 0.5;
    fireEvent.rateChange(element);
    expect(element.playbackRate).toBe(1);
    const before = play.mock.calls.length;
    fireEvent.pause(element);
    expect(play.mock.calls.length).toBe(before + 1);
  });

  it('mutes without pausing or moving while a question clip plays', async () => {
    const loadSrc = vi.fn<() => Promise<string | null>>(async () => '/x');
    const view = mount(loadSrc);
    await loaded(view.element);
    fireEvent.playing(view.element);
    const plays = play.mock.calls.length;
    const props = { title: 'Nghe hiểu', clock, loadSrc };
    view.rerender(<ExamSectionAudio {...props} muted />);
    expect(view.element.muted).toBe(true);
    view.rerender(<ExamSectionAudio {...props} muted={false} />);
    expect(view.element.muted).toBe(false);
    expect(play.mock.calls.length).toBe(plays);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it('does not restart the tail when pause fires at the natural end', async () => {
    const { element } = mount();
    await loaded(element);
    fireEvent.playing(element);
    Object.defineProperty(element, 'ended', {
      configurable: true,
      get: () => true,
    });
    const plays = play.mock.calls.length;
    fireEvent.pause(element);
    expect(play.mock.calls.length).toBe(plays);
  });

  it('counts down and ends even while nothing is playing', async () => {
    vi.useFakeTimers();
    const { element } = mount();
    await loaded(element);
    time.elapsed = DURATION;
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(status()).toBe('Phần nghe đã kết thúc');
  });

  it('renders no seek, replay, speed or pause control', async () => {
    const { element, container } = mount();
    await loaded(element);
    fireEvent.playing(element);
    expect(element.hasAttribute('controls')).toBe(false);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).not.toMatch(/tua|nghe lại|tốc độ|tạm dừng/iu);
  });

  it('announces state changes politely and keeps the ticking time out of the live region', async () => {
    const { element } = mount();
    await loaded(element);
    const live = screen.getByTestId('listening-status');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).not.toMatch(/\d{2}:\d{2}/u);
  });
});

describe('BFF attempt contract (Q387)', () => {
  it('keeps the section audio reference and nothing but the media allow-list', () => {
    const parsed = examAttemptSectionSchema.parse({
      key: 's1',
      orderIndex: 1,
      title: 'Nghe',
      instruction: null,
      skill: 'listening',
      audio: {
        mediaId: 9,
        kind: 'audio',
        mimeType: 'audio/mpeg',
        durationMs: 1_000,
        storageKey: 'media/2026/12/x.mp3',
      },
      groups: [],
    });
    expect(parsed.audio).toEqual({
      mediaId: 9,
      kind: 'audio',
      mimeType: 'audio/mpeg',
      durationMs: 1_000,
    });
  });
});
