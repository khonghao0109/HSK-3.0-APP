import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LessonPlayer } from './lesson-player';
import { orderPlayerExercises } from './lesson-player-model';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), back: vi.fn() }),
}));

/** A MediaRecorder stand-in: stop() delivers one chunk, then onstop. */
class FakeRecorder {
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['x']) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();
const revokeObjectURL = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
const play = vi.fn<() => Promise<void>>();
const pause = vi.fn<() => void>();
let attemptStatus = 200;
let attemptExplanation: string | null = null;

const raw = (id: number, type: string, content: unknown, media?: unknown) => ({
  id,
  type,
  prompt: `Đề ${id}`,
  content,
  orderIndex: id,
  latestAttempt: null,
  media,
});
const speaking = (id: number, content: unknown = { referenceText: '你好。' }) =>
  raw(id, 'speaking_repeat', content, { id: 7, duration: 2 });

function renderPlayer(exercises = [speaking(1), raw(2, 'fill_blank', {})]) {
  return render(
    <LessonPlayer
      lessonId={5}
      exercises={orderPlayerExercises([], exercises)}
      startIndex={0}
      needsStart={false}
      lessonDone={false}
      askAi
    />,
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const status = () => screen.getByTestId('speaking-status').textContent;
const spoken = () => screen.getByTestId('speaking-live').textContent;
const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(button(name));
    await Promise.resolve();
  });
const attempts = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/attempts'));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  attemptStatus = 200;
  attemptExplanation = null;
  getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  play.mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockReturnValue(undefined);
  let takes = 0;
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: () => `blob:take-${(takes += 1)}`,
      revokeObjectURL,
    }),
  );
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  fetchMock.mockImplementation((url) =>
    Promise.resolve(
      String(url).endsWith('/attempts')
        ? Response.json(
            {
              success: true,
              data: {
                isCorrect: null,
                explanation: attemptExplanation,
                attemptId: 9,
              },
            },
            { status: attemptStatus },
          )
        : Response.json({}, { status: 503 }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('speaking_repeat (Q531, Q533)', () => {
  it('shows the prompt, the sample sentence and its audio, with Tiếp tục off', async () => {
    renderPlayer();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Đề 1');
    expect(screen.getByText('你好。')).toHaveAttribute('lang', 'zh-Hans');
    expect(button('Phát câu mẫu')).toBeEnabled();
    expect(button('Không nói được lúc này')).toBeEnabled();
    expect(button('Tiếp tục')).toHaveAttribute('aria-disabled', 'true');
    await click('Tiếp tục');
    expect(attempts()).toHaveLength(0);
  });

  it('has no sample sentence when the author gave none', () => {
    const { container } = renderPlayer([speaking(1, {})]);
    expect(container.querySelector('.sp-ref')).toBeNull();
    expect(button('Ghi âm')).toBeEnabled();
  });

  it('records on one button that keeps focus, says how long, and replays the take', async () => {
    renderPlayer();
    const record = button('Ghi âm');
    record.focus();
    await click('Ghi âm');
    expect(pause).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(3000));
    expect(record).toHaveTextContent('Dừng ghi');
    expect(record).toHaveFocus();
    expect(status()).toBe('Đang ghi âm 0:03, tự dừng sau 10 giây.');
    // Spoken every 5 seconds, not every second.
    expect(spoken()).toBe('Đang ghi âm 0:00, tự dừng sau 10 giây.');
    // The sample cannot play into the microphone.
    expect(button('Phát câu mẫu')).toHaveAttribute('aria-disabled', 'true');
    await click('Phát câu mẫu');
    expect(play).not.toHaveBeenCalled();
    expect(button('Tiếp tục')).toHaveAttribute('aria-disabled', 'true');

    await click(/Dừng ghi/u);
    expect(record).toHaveTextContent('Ghi lại');
    expect(record).toHaveFocus();
    expect(status()).toMatch(/^Đã ghi xong 0:03\./u);
    expect(spoken()).toBe(status());
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(button('Tiếp tục')).not.toHaveAttribute('aria-disabled');

    await click('Nghe bạn đọc');
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.contexts[0]).toHaveAttribute('src', 'blob:take-1');
  });

  it('stops by itself after 10 seconds', async () => {
    renderPlayer();
    await click('Ghi âm');
    act(() => vi.advanceTimersByTime(10_000));
    expect(button('Ghi lại')).toBeInTheDocument();
    expect(status()).toMatch(/^Đã ghi xong 0:10\./u);
  });

  it('records again: the old take is revoked and Tiếp tục stays on', async () => {
    renderPlayer();
    await click('Ghi âm');
    await click(/Dừng ghi/u);
    await click('Ghi lại');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:take-1');
    expect(screen.queryByRole('button', { name: 'Nghe bạn đọc' })).toBeNull();
    expect(button('Tiếp tục')).not.toHaveAttribute('aria-disabled');
  });

  it('sends only done, shows a neutral result, then moves on and revokes the take', async () => {
    const { container } = renderPlayer();
    await click('Ghi âm');
    await click(/Dừng ghi/u);
    await click('Tiếp tục');

    const [url, init] = attempts()[0] ?? [];
    expect(url).toBe('/api/learner/exercises/1/attempts');
    const body = JSON.parse(String(init?.body)) as { answer: unknown };
    expect(Object.keys(body).sort()).toEqual(['answer', 'durationSeconds']);
    expect(body.answer).toEqual({ done: true });
    expect(new Headers(init?.headers).get('idempotency-key')).toMatch(
      /^attempt-/u,
    );

    const result = container.querySelector('.m02-feedback');
    expect(result).toHaveClass('m02-feedback--neutral');
    expect(result).toHaveTextContent('Đã xong');
    expect(screen.queryByText(/Chính xác|Chưa đúng/u)).toBeNull();
    expect(screen.queryByRole('link', { name: /Hỏi AI/u })).toBeNull();
    expect(button('Tiếp tục')).toHaveFocus();
    expect(button('Ghi lại')).toHaveAttribute('aria-disabled', 'true');

    await click('Tiếp tục');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Đề 2');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:take-1');
  });

  it('keeps the approved ungraded line when the author wrote an explanation', async () => {
    attemptExplanation = 'Chú ý thanh 3 của 你.';
    const { container } = renderPlayer();
    await click('Không nói được lúc này');
    const result = container.querySelector('.m02-feedback');
    expect(result).toHaveTextContent('Bài này không chấm điểm.');
    expect(result).toHaveTextContent('Chú ý thanh 3 của 你.');
    expect(
      container.querySelector('.ex > [aria-live="polite"]'),
    ).toHaveTextContent(
      'Đã xong. Bài này không chấm điểm. Chú ý thanh 3 của 你.',
    );
  });

  it('stops the take that is playing when recording again', async () => {
    renderPlayer();
    await click('Ghi âm');
    await click(/Dừng ghi/u);
    await click('Nghe bạn đọc');
    pause.mockClear();
    await click('Ghi lại');
    const paused = pause.mock.contexts as unknown as HTMLMediaElement[];
    expect(paused.map((audio) => audio.getAttribute('src'))).toContain(
      'blob:take-1',
    );
  });

  it('skips without recording, with the same answer', async () => {
    const { container } = renderPlayer();
    await click('Không nói được lúc này');
    const [, init] = attempts()[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      answer: { done: true },
    });
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(container.querySelector('.m02-feedback')).toHaveTextContent(
      'Đã xong',
    );
    expect(
      screen.queryByRole('button', { name: 'Không nói được lúc này' }),
    ).toBeNull();
  });

  it('stops the microphone when the answer is sent while recording', async () => {
    renderPlayer();
    await click('Ghi âm');
    await click('Không nói được lúc này');
    expect(stopTrack).toHaveBeenCalled();
  });

  it('frees a microphone granted only after the skip, and keeps focus on Tiếp tục', async () => {
    let grant: (media: unknown) => void = () => undefined;
    getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
    renderPlayer();
    await click('Ghi âm');
    await click('Không nói được lúc này');
    expect(button('Tiếp tục')).toHaveFocus();
    await act(async () => {
      grant({ getTracks: () => [{ stop: stopTrack }] });
      await Promise.resolve();
    });
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Dừng ghi/u })).toBeNull();
    expect(button('Tiếp tục')).toHaveFocus();
  });

  it('keeps focus on Tiếp tục when the microphone is refused after the skip', async () => {
    let refuse: (error: unknown) => void = () => undefined;
    getUserMedia.mockReturnValue(
      new Promise((_resolve, reject) => (refuse = reject)),
    );
    renderPlayer();
    await click('Ghi âm');
    await click('Không nói được lúc này');
    await act(async () => {
      refuse(new DOMException('no', 'NotAllowedError'));
      await Promise.resolve();
    });
    expect(button('Tiếp tục')).toHaveFocus();
    expect(status()).toBe('');
  });

  it('keeps the first take when recording again is refused', async () => {
    renderPlayer();
    await click('Ghi âm');
    await click(/Dừng ghi/u);
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await click('Ghi lại');
    expect(status()).toBe('Không ghi lại được. Bản ghi trước vẫn còn.');
    expect(button('Nghe bạn đọc')).toBeEnabled();
    expect(button('Tiếp tục')).not.toHaveAttribute('aria-disabled');
  });

  it('is blocked, with the microphone freed, when the recorder cannot be made', async () => {
    vi.stubGlobal(
      'MediaRecorder',
      class {
        constructor() {
          throw new DOMException('no', 'NotSupportedError');
        }
      },
    );
    renderPlayer();
    await click('Ghi âm');
    expect(stopTrack).toHaveBeenCalled();
    expect(status()).toMatch(/^Không ghi âm được/u);
  });

  it('retries a failed send with the same key', async () => {
    renderPlayer();
    attemptStatus = 503;
    await click('Không nói được lúc này');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không gửi được câu trả lời. Vui lòng thử lại.',
    );
    attemptStatus = 200;
    await click('Không nói được lúc này');
    const keys = attempts().map(([, init]) =>
      new Headers(init?.headers).get('idempotency-key'),
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('only offers the skip button when the browser cannot record', () => {
    vi.stubGlobal('MediaRecorder', undefined);
    renderPlayer();
    expect(status()).toMatch(/^Không ghi âm được/u);
    expect(screen.queryByRole('button', { name: 'Ghi âm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).toBeNull();
    expect(button('Không nói được lúc này')).toBeEnabled();
  });

  it.each(['NotAllowedError', 'NotFoundError'])(
    'says why and moves focus there when the microphone fails (%s)',
    async (name) => {
      getUserMedia.mockRejectedValue(new DOMException('no', name));
      renderPlayer();
      button('Ghi âm').focus();
      await click('Ghi âm');
      expect(status()).toMatch(/^Không ghi âm được/u);
      expect(screen.getByTestId('speaking-status')).toHaveFocus();
      expect(screen.queryByRole('button', { name: 'Ghi âm' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Tiếp tục' })).toBeNull();
      await click('Không nói được lúc này');
      expect(attempts()).toHaveLength(1);
    },
  );
});
