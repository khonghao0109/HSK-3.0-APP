import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReviewSession } from './review-session';
import type { ReviewCall, ReviewTransport } from './review-transport';

/** The flashcard front word: HanziCells reads it whole from its .sr-only span. */
const frontHz = (text: string) => (_: string, el: Element | null) =>
  el?.matches('.fc-hz') === true &&
  el.querySelector('.sr-only')?.textContent === text;

/** Q431: the hidden face is out of the a11y tree and inert, never `hidden`. */
function expectShownFace(container: HTMLElement, shown: 'front' | 'back') {
  const face = (side: string) =>
    container.querySelector<HTMLElement>(`.fc-face--${side}`)!;
  const hidden = shown === 'front' ? 'back' : 'front';
  for (const side of ['front', 'back']) {
    expect(face(side)).not.toHaveAttribute('hidden');
  }
  expect(face(shown)).not.toHaveAttribute('aria-hidden');
  expect(face(shown)).not.toHaveAttribute('inert');
  expect(face(hidden)).toHaveAttribute('aria-hidden', 'true');
  expect(face(hidden)).toHaveAttribute('inert');
}

const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const NOW = Date.parse('2026-11-12T08:00:00.000Z');
const at = (ms: number) => new Date(NOW + ms).toISOString();

function item(
  cardId: number,
  hanzi: string,
  vi: string | null = 'nghĩa ' + hanzi,
  audio: {
    mediaId: number;
    mimeType: string | null;
    duration: number | null;
  } | null = null,
) {
  return {
    cardId,
    word: {
      id: cardId + 100,
      hanzi,
      pinyin: 'pin' + String(cardId),
      pinyinTone: null,
      example: cardId === 1 ? '我每天都学习中文。' : null,
      meanings: [{ order: 1, vi, en: 'en ' + hanzi }],
      audio,
    },
    preview: {
      again: { dueAt: at(60_000) },
      hard: { dueAt: at(6 * 60_000) },
      good: { dueAt: at(24 * 3_600_000) },
      easy: { dueAt: at(4 * 24 * 3_600_000) },
    },
  };
}

const session = (reviewedCount = 0, plannedCount = 3) => ({
  sessionId: 41,
  status: 'in_progress',
  plannedCount,
  reviewedCount,
  startedAt: at(0),
  expiresAt: at(86_400_000),
});

const summary = {
  again: 1,
  hard: 0,
  good: 1,
  easy: 1,
  remembered: 2,
  forgot: 1,
  retentionPercent: 67,
  totalDurationMs: 755_000,
};

type Fake = {
  [K in keyof ReviewTransport]: ReturnType<typeof vi.fn>;
};

function fake(): Fake {
  return {
    current: vi.fn(),
    create: vi.fn(),
    grade: vi.fn(),
    complete: vi.fn(),
    overview: vi.fn(),
    preferences: vi.fn(),
    savePreferences: vi.fn(),
  };
}

const ok = <T,>(data: T): ReviewCall<T> => ({ ok: true, data });
const fail = (status: number, code: string | null = null) => ({
  ok: false as const,
  status,
  code,
});

function renderSession(t: Fake) {
  return render(<ReviewSession transport={t as never} />);
}

function gradeOk(t: Fake, planned = 3) {
  let reviewed = 0;
  t.grade.mockImplementation(() => {
    reviewed += 1;
    return Promise.resolve(
      ok({
        cardId: 1,
        session: { reviewedCount: reviewed, plannedCount: planned },
      }),
    );
  });
}

beforeEach(() => {
  // jsdom has no modal dialog; the settings panel only needs it to open.
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = true;
      },
    });
  }
  if (typeof HTMLDialogElement.prototype.close !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false;
      },
    });
  }
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  let n = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.replace.mockReset();
});

describe('ReviewSession (M3.3a)', () => {
  it('resumes the current session and shows the front face first', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(1), items: [item(2, '记得'), item(3, '工作')] }),
    );
    const { container } = renderSession(t);
    const card = await screen.findByRole('button', { name: /Lật thẻ/ });
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(frontHz('记得'))).toBeVisible();
    // Q431: both faces stay in the DOM for the 3D flip; only the shown face
    // is in the accessibility tree and the tab order.
    expectShownFace(container, 'front');
    // A screen reader gets "记得" once, not "记 得" from the 田字格 cells.
    const front = screen.getByText(frontHz('记得'));
    expect(within(front).getByText('记得')).toHaveClass('sr-only');
    expect(front.querySelector('.tzg-cells')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(screen.getByText('Chạm vào thẻ để lật mặt sau')).toBeInTheDocument();
    expect(screen.getAllByText('2 / 3').length).toBeGreaterThan(0);
    expect(t.create).not.toHaveBeenCalled();
  });

  it('creates a session with a fresh key when there is none (Q259)', async () => {
    const t = fake();
    t.current
      .mockResolvedValueOnce(fail(404))
      .mockResolvedValueOnce(
        ok({ session: session(), items: [item(1, '学习')] }),
      );
    t.create.mockResolvedValue(ok({ created: true, session: session() }));
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    expect(t.create).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
    );
  });

  it('shows the empty state on REVIEW_NOTHING_DUE', async () => {
    const t = fake();
    t.current.mockResolvedValue(fail(404));
    t.create.mockResolvedValue(fail(409, 'REVIEW_NOTHING_DUE'));
    renderSession(t);
    // UI-UP 2b1: the shared empty state (components/ui/state.tsx), title
    // still a heading.
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Không có thẻ đến hạn',
      }),
    ).toHaveClass('state__title');
    expect(screen.getByRole('link', { name: 'Lộ trình học' })).toHaveAttribute(
      'href',
      '/learn/path',
    );
    expect(screen.getByRole('link', { name: 'Tra từ' })).toHaveAttribute(
      'href',
      '/learn/dictionary',
    );
  });

  it('shows the shared loading state, then the Q436 load error (UI-UP 2b1)', async () => {
    const t = fake();
    let answer: (value: unknown) => void = () => undefined;
    t.current.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderSession(t);
    const status = screen.getByRole('status');
    expect(status).toHaveClass('state-loading');
    expect(status).toHaveTextContent('Đang tải phiên ôn');
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    t.current.mockResolvedValue(fail(500));
    await act(async () => answer(fail(500)));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('state');
    expect(alert).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(t.current).toHaveBeenCalledTimes(2));
  });

  it('keeps focus in the session while Thử lại reloads it (UI-UP 2b2)', async () => {
    const t = fake();
    t.current
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(
        ok({ session: session(), items: [item(1, '学习')] }),
      );
    renderSession(t);
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    retry.focus();
    fireEvent.click(retry);
    const main = screen.getByRole('main');
    expect(document.activeElement).toBe(main);
    await screen.findByRole('button', { name: /Lật thẻ/ });
    expect(document.activeElement).toBe(main);
  });

  it('moves focus to the summary title when Thử lại finishes the session (UI-UP 2b2)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(2), items: [item(3, '工作')] }),
    );
    gradeOk(t);
    t.complete
      .mockResolvedValueOnce(fail(503))
      .mockResolvedValueOnce(
        ok({ session: { ...session(3), status: 'completed' }, summary }),
      );
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Chưa nhớ/ }));
    const alert = await screen.findByRole('alert');
    const retry = within(alert).getByRole('button', { name: 'Thử lại' });
    retry.focus();
    fireEvent.click(retry);
    const title = await screen.findByRole('heading', {
      name: 'Ôn tập hôm nay',
    });
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('flips with a click and shows the back face (Q260)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    const { container } = renderSession(t);
    const card = await screen.findByRole('button', { name: /Lật thẻ/ });
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(card).toHaveAccessibleName('Lật lại mặt trước');
    // Both faces stay mounted (Q431) and jsdom has no 3D: these say the back
    // face holds the meaning and example; which face shows is expectShownFace.
    expect(screen.getByText('nghĩa 学习')).toBeVisible();
    expect(screen.getByText('我每天都学习中文。')).toBeVisible();
    expectShownFace(container, 'back');
    expect(container.querySelector('.fc-scene')).toHaveClass('is-flipped');
  });

  it('flips back to the front face (Q431)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    const { container } = renderSession(t);
    const card = await screen.findByRole('button', { name: /Lật thẻ/ });
    fireEvent.click(card);
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(card).toHaveAccessibleName('Lật thẻ để xem nghĩa');
    expectShownFace(container, 'front');
    expect(container.querySelector('.fc-scene')).not.toHaveClass('is-flipped');
  });

  describe('word audio on the front face (Q364)', () => {
    const audio = { mediaId: 9, mimeType: 'audio/mpeg', duration: 1 };

    function withAudio(t: Fake, value: typeof audio | null) {
      t.current.mockResolvedValue(
        ok({ session: session(), items: [item(1, '学习', 'học', value)] }),
      );
      return vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(null, { status: 404 }));
    }

    it('shows the listen button inside the card only when the word has audio', async () => {
      const t = fake();
      withAudio(t, audio);
      const { container } = renderSession(t);
      const say = await screen.findByRole('button', {
        name: 'Nghe phát âm 学习',
      });
      expect(say).toHaveClass('fc-say');
      expect(container.querySelector('.fc-hold .fc-say')).toBe(say);
    });

    it('has no listen button when the word has no audio', async () => {
      const t = fake();
      withAudio(t, null);
      renderSession(t);
      await screen.findByRole('button', { name: /Lật thẻ/ });
      expect(
        screen.queryByRole('button', { name: /Nghe phát âm/ }),
      ).not.toBeInTheDocument();
    });

    it('asks for a grant on click without flipping or grading', async () => {
      const t = fake();
      const fetchSpy = withAudio(t, audio);
      renderSession(t);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Nghe phát âm 学习' }),
      );
      await waitFor(() =>
        expect(fetchSpy).toHaveBeenCalledWith('/api/learner/media/9/access'),
      );
      expect(screen.getByRole('button', { name: /Lật thẻ/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(t.grade).not.toHaveBeenCalled();
    });

    it.each(['{Enter}', ' '])(
      'plays with %s on the focused button without flipping or grading',
      async (key) => {
        const t = fake();
        const fetchSpy = withAudio(t, audio);
        const user = userEvent.setup();
        renderSession(t);
        const say = await screen.findByRole('button', {
          name: 'Nghe phát âm 学习',
        });
        say.focus();
        await user.keyboard(key);
        await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
        expect(screen.getByRole('button', { name: /Lật thẻ/ })).toHaveAttribute(
          'aria-pressed',
          'false',
        );
        expect(t.grade).not.toHaveBeenCalled();
      },
    );
  });

  it.each([
    ['an English fallback', null, 1],
    ['a Vietnamese meaning', 'nghĩa 学习', 0],
  ])(
    'credits CC-CEDICT on the back face only for %s (Q196)',
    async (_, vi, count) => {
      const t = fake();
      t.current.mockResolvedValue(
        ok({ session: session(), items: [item(1, '学习', vi)] }),
      );
      const { container } = renderSession(t);
      fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
      const credits = container.querySelectorAll('.fc-face--back .src-credit');
      expect(credits).toHaveLength(count);
      if (count === 1) {
        expect(credits[0]?.textContent).toBe(
          'Nghĩa tiếng Anh: CC-CEDICT (mở tab mới), CC BY-SA 4.0 (mở tab mới)',
        );
        const links = within(credits[0] as HTMLElement).getAllByRole('link');
        expect(links.map((link) => link.getAttribute('href'))).toEqual([
          'https://www.mdbg.net/chinese/dictionary?page=cc-cedict',
          'https://creativecommons.org/licenses/by-sa/4.0/',
        ]);
      }
    },
  );

  it('labels each grade with its preview interval (Q261)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    expect(
      screen.getByRole('button', { name: 'Chưa nhớ, gặp lại sau 1 phút' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Khó, gặp lại sau 6 phút' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tốt, gặp lại sau 1 ngày' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Dễ, gặp lại sau 4 ngày' }),
    ).toBeInTheDocument();
  });

  it('does not grade before the card is flipped (Q266)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    gradeOk(t, 2);
    renderSession(t);
    const card = await screen.findByRole('button', { name: /Lật thẻ/ });
    for (const name of [/^Chưa nhớ/, /^Khó/, /^Tốt/, /^Dễ/]) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    fireEvent.keyDown(window, { key: '3' });
    expect(t.grade).not.toHaveBeenCalled();
    fireEvent.click(card);
    expect(screen.getByRole('button', { name: /^Tốt/ })).toBeEnabled();
    fireEvent.keyDown(window, { key: '3' });
    await waitFor(() => expect(t.grade).toHaveBeenCalledTimes(1));
  });

  it('grades with one key per card, the elapsed time, then advances', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    gradeOk(t, 2);
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    vi.setSystemTime(NOW + 4_200);
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    await screen.findByText(frontHz('记得'));
    expect(t.grade).toHaveBeenCalledWith(
      41,
      { cardId: 1, grade: 'good', durationMs: 4_200 },
      '00000000-0000-4000-8000-000000000001',
    );
    expect(screen.getAllByText('2 / 2').length).toBeGreaterThan(0);
  });

  it('shows the next card on its front at once, never turning back (Q431)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    gradeOk(t, 2);
    const { container } = renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    const card = container.querySelector('.fc-card');
    const turned = container.querySelector('.fc-turn');
    expect(turned).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    await screen.findByText(frontHz('记得'));
    // A new turning element starts unrotated, so the next card's back face
    // never shows during a 180° → 0° turn; the live region stays the same.
    expect(container.querySelector('.fc-turn')).not.toBe(turned);
    expect(container.querySelector('.fc-card')).toBe(card);
    expectShownFace(container, 'front');
  });

  it('grades with keys 1–4 but not while typing in a field', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    gradeOk(t, 2);
    const { container } = renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    const input = document.createElement('input');
    container.appendChild(input);
    fireEvent.keyDown(input, { key: '1' });
    expect(t.grade).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: '4' });
    await waitFor(() => expect(t.grade).toHaveBeenCalledTimes(1));
    expect(t.grade.mock.calls[0]?.[1]).toMatchObject({ grade: 'easy' });
  });

  it('locks the four buttons while a grade is in flight', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    let resolve: (value: unknown) => void = () => undefined;
    t.grade.mockReturnValue(new Promise((r) => (resolve = r)));
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Khó/ }));
    for (const name of [/^Chưa nhớ/, /^Khó/, /^Tốt/, /^Dễ/]) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    fireEvent.click(screen.getByRole('button', { name: /^Dễ/ }));
    fireEvent.keyDown(window, { key: '3' });
    expect(t.grade).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve(
        ok({ cardId: 1, session: { reviewedCount: 1, plannedCount: 2 } }),
      );
    });
  });

  it('sends one grade for two keypresses in the same tick', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({
        session: session(),
        items: [item(1, '学习'), item(2, '记得'), item(3, '工作')],
      }),
    );
    gradeOk(t);
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }));
    });
    expect(await screen.findByText(frontHz('记得'))).toBeInTheDocument();
    expect(t.grade).toHaveBeenCalledTimes(1);
  });

  it('offers Thử lại with the same key after the retries run out', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    t.grade
      .mockResolvedValueOnce(fail(0))
      .mockResolvedValueOnce(
        ok({ cardId: 1, session: { reviewedCount: 1, plannedCount: 2 } }),
      );
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await screen.findByText(frontHz('记得'));
    expect(t.grade.mock.calls[1]?.[2]).toBe(t.grade.mock.calls[0]?.[2]);
    expect(t.grade.mock.calls[1]?.[1]).toMatchObject({ grade: 'good' });
  });

  it('uses a new key when a different grade follows a failure', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    t.grade
      .mockResolvedValueOnce(fail(503))
      .mockResolvedValueOnce(
        ok({ cardId: 1, session: { reviewedCount: 1, plannedCount: 2 } }),
      );
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    await screen.findByRole('button', { name: 'Thử lại' });
    fireEvent.click(screen.getByRole('button', { name: /^Dễ/ }));
    await screen.findByText(frontHz('记得'));
    expect(t.grade.mock.calls[1]?.[2]).not.toBe(t.grade.mock.calls[0]?.[2]);
  });

  it('skips a card the server reports as already reviewed', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习'), item(2, '记得')] }),
    );
    t.grade.mockResolvedValue(fail(409, 'REVIEW_CARD_ALREADY_REVIEWED'));
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tốt/ }));
    expect(await screen.findByText(frontHz('记得'))).toBeInTheDocument();
  });

  it('shows the expired state and starts a new session with a new key', async () => {
    const t = fake();
    t.current
      .mockResolvedValueOnce(
        ok({ session: session(), items: [item(1, '学习')] }),
      )
      .mockResolvedValueOnce(fail(404))
      .mockResolvedValueOnce(
        ok({ session: session(), items: [item(5, '早餐')] }),
      );
    t.grade.mockResolvedValue(fail(409, 'REVIEW_SESSION_EXPIRED'));
    t.create.mockResolvedValue(ok({ created: true, session: session() }));
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Dễ/ }));
    expect(await screen.findByText('Phiên ôn đã hết hạn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu phiên mới' }));
    expect(await screen.findByText(frontHz('早餐'))).toBeInTheDocument();
    const usedKeys = t.grade.mock.calls.map((call) => call[2]);
    expect(usedKeys).not.toContain(t.create.mock.calls[0]?.[0]);
  });

  it('completes after the last card and shows the summary (Q263)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(2), items: [item(3, '工作')] }),
    );
    gradeOk(t);
    t.complete.mockResolvedValue(
      ok({ session: { ...session(3), status: 'completed' }, summary }),
    );
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Chưa nhớ/ }));
    expect(
      await screen.findByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeInTheDocument();
    expect(t.complete).toHaveBeenCalledWith(41);
    const stat = (title: string) =>
      screen
        .getByRole('heading', { name: title })
        .closest('section') as HTMLElement;
    expect(within(stat('Thẻ đã ôn')).getByText('3')).toBeInTheDocument();
    expect(within(stat('Nhớ')).getByText('2')).toBeInTheDocument();
    expect(within(stat('Chưa nhớ')).getByText('1')).toBeInTheDocument();
    expect(screen.getByText(/Tỷ lệ ghi nhớ 67%/)).toBeInTheDocument();
    expect(screen.getByText(/Thời gian 12 phút 35 giây/)).toBeInTheDocument();
    expect(
      screen.getByText(/Phiên ôn không cộng XP hay huy hiệu/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Ôn tập' })).toHaveAttribute(
      'href',
      '/learn/review',
    );
    // Q278: summary.again = 1, so the retry of the forgotten cards is offered.
    expect(
      screen.getByRole('button', { name: 'Ôn lại thẻ chưa nhớ' }),
    ).toBeInTheDocument();
  });

  it('hides Ôn lại thẻ chưa nhớ (retry of the forgotten cards) when no card was graded again (Q278)', async () => {
    const t = fake();
    t.current.mockResolvedValue(ok({ session: session(0, 1), items: [] }));
    t.complete.mockResolvedValue(
      ok({
        session: session(1, 1),
        summary: { ...summary, again: 0, forgot: 0, remembered: 1 },
      }),
    );
    renderSession(t);
    expect(
      await screen.findByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Ôn lại thẻ chưa nhớ' }),
    ).not.toBeInTheDocument();
  });

  it('starts a retry of the finished session on the server, with a new key (Q278)', async () => {
    const t = fake();
    t.current
      .mockResolvedValueOnce(ok({ session: session(0, 1), items: [] }))
      .mockResolvedValueOnce(
        ok({
          session: { ...session(0, 1), sessionId: 42 },
          items: [item(2, '工作')],
        }),
      );
    t.complete.mockResolvedValue(ok({ session: session(1, 1), summary }));
    t.create.mockResolvedValue(
      ok({ created: true, session: { ...session(0, 1), sessionId: 42 } }),
    );
    renderSession(t);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ôn lại thẻ chưa nhớ' }),
    );
    expect(
      await screen.findByRole('button', { name: /Lật thẻ/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('工作').length).toBeGreaterThan(0);
    expect(t.current).toHaveBeenCalledTimes(2);
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.create).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      { retrySessionId: 41 },
    );
  });

  it('says the daily limit is reached and offers the settings (Q282)', async () => {
    const t = fake();
    t.current.mockResolvedValue(fail(404));
    t.create.mockResolvedValue(fail(409, 'REVIEW_DAILY_LIMIT_REACHED'));
    renderSession(t);
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Bạn đã ôn đủ số thẻ hôm nay',
      }),
    ).toHaveClass('state__title');
    expect(screen.getByRole('link', { name: 'Về Ôn tập' })).toHaveAttribute(
      'href',
      '/learn/review',
    );
  });

  it('opens the settings panel from the header (Q279)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    t.preferences.mockResolvedValue(
      ok({
        dailyCardLimit: 20,
        levelCodes: [],
        levels: [{ code: 'HSK3', name: 'HSK 3' }],
      }),
    );
    renderSession(t);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Cài đặt ôn tập' }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'Cài đặt ôn tập' }),
    ).toBeInTheDocument();
  });

  it('opens the settings again while the last ones fade out (L-F2b1)', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    t.preferences.mockResolvedValue(
      ok({ dailyCardLimit: 20, levelCodes: [], levels: [] }),
    );
    renderSession(t);
    const opener = await screen.findByRole('button', {
      name: 'Cài đặt ôn tập',
    });
    fireEvent.click(opener);
    const first = screen.getByRole<HTMLDialogElement>('dialog');
    let gone = () => {};
    const finished = new Promise<void>((resolve) => {
      gone = resolve;
    });
    first.getAnimations = () => [{ finished }] as never;
    first.open = false;
    fireEvent(first, new Event('close'));
    fireEvent.click(opener);
    await act(async () => {
      gone();
      await finished;
    });
    const second = screen.getByRole('dialog', { name: 'Cài đặt ôn tập' });
    expect(second).toHaveAttribute('open');
    expect(second).not.toBe(first);
  });

  it('shows — when retention is null', async () => {
    const t = fake();
    t.current.mockResolvedValue(ok({ session: session(0, 1), items: [] }));
    t.complete.mockResolvedValue(
      ok({
        session: session(0, 1),
        summary: {
          ...summary,
          remembered: 0,
          forgot: 0,
          retentionPercent: null,
          totalDurationMs: 0,
        },
      }),
    );
    renderSession(t);
    expect(await screen.findByText(/Tỷ lệ ghi nhớ —/)).toBeInTheDocument();
  });

  it('ends the session early only after confirmation', async () => {
    const t = fake();
    t.current.mockResolvedValue(
      ok({ session: session(), items: [item(1, '学习')] }),
    );
    t.complete.mockResolvedValue(ok({ session: session(), summary }));
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    renderSession(t);
    fireEvent.click(await screen.findByRole('button', { name: /Lật thẻ/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc phiên' }));
    expect(t.complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc phiên' }));
    expect(
      await screen.findByRole('heading', { name: 'Ôn tập hôm nay' }),
    ).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('sends an unauthorised learner to sign-in', async () => {
    const t = fake();
    t.current.mockResolvedValue(fail(401));
    renderSession(t);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/sign-in'),
    );
  });
});
