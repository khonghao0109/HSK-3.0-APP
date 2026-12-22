import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlayerExercise } from '@/features/learner-lesson/lesson-player-model';

import { MistakesSession } from './mistakes-session';
import type { SessionItem } from './mistakes-session-model';

const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const mcq: PlayerExercise = {
  id: 11,
  topicId: null,
  prompt: 'Chọn từ đúng điền vào chỗ trống.',
  answered: true,
  kind: 'mcq',
  options: [
    { id: 'shop', text: '商店' },
    { id: 'market', text: '超市' },
    { id: 'bank', text: '银行' },
  ],
};
const fill: PlayerExercise = {
  id: 12,
  topicId: null,
  prompt: '我想___东西。',
  answered: true,
  kind: 'fill_blank',
};

function entry(exercise: PlayerExercise | null, id = exercise?.id ?? 99) {
  return {
    id,
    lessonId: 7,
    kicker: 'Bài 4 · Mua sắm · Trắc nghiệm',
    exercise,
    number: exercise ? 5 : null,
  } satisfies SessionItem;
}

function reply(status: number, body: unknown) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const wrongMcq = {
  success: true,
  data: {
    isCorrect: false,
    explanation: '超市 là siêu thị.',
    correctAnswer: { optionId: 'market' },
    attemptId: 501,
  },
};

describe('Ôn câu sai session (M3.6 Pha 2b)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('shows the header, progress and kicker of the mockup', () => {
    render(<MistakesSession items={[entry(mcq), entry(fill)]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Ôn câu sai',
    );
    expect(
      screen.getByRole('link', { name: 'Thoát phiên ôn câu sai' }),
    ).toHaveAttribute('href', '/learn/review/mistakes');
    expect(screen.getByLabelText('Câu 1 trên 2')).toHaveTextContent('1/2');
    expect(
      screen.getAllByRole('progressbar', { name: 'Tiến độ ôn câu sai' }),
    ).toHaveLength(2);
    expect(
      screen.getByText('Bài 4 · Mua sắm · Trắc nghiệm'),
    ).toBeInTheDocument();
  });

  it('a wrong choice marks the pick and the answer, shows the note and only Tiếp tục (Q50, Q-G9)', async () => {
    const fetchMock = reply(200, wrongMcq);
    render(<MistakesSession items={[entry(mcq)]} askAi />);
    fireEvent.click(screen.getByRole('radio', { name: '商店' }));

    const status = await screen.findByText('Chưa đúng');
    expect(status.closest('.mk-result')).toHaveTextContent(
      'Chưa đúng 超市 là siêu thị.',
    );
    expect(screen.getByRole('radio', { name: /商店/ })).toHaveClass('is-wrong');
    expect(screen.getByRole('radio', { name: /商店/ })).toHaveTextContent(
      'Bạn đã chọn, sai',
    );
    expect(screen.getByRole('radio', { name: /超市/ })).toHaveTextContent(
      'Đáp án đúng',
    );
    expect(
      screen.getByText(
        'Câu này sẽ quay lại ở phiên ôn sau. Bạn chưa thể làm lại ngay trong phiên này.',
      ),
    ).toBeInTheDocument();
    const foot = screen.getByRole('contentinfo');
    expect(
      within(foot)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Tiếp tục']);
    // findBy resolves on the commit; the focus moves in an effect after it.
    await waitFor(() => expect(within(foot).getByRole('button')).toHaveFocus());
    expect(within(foot).getByRole('link', { name: 'Về sổ lỗi' })).toBeVisible();
    expect(
      within(foot).getByRole('link', { name: 'Hỏi AI về Câu 5' }),
    ).toHaveAttribute(
      'href',
      // G5: its place in the lesson, and back to the mistake book.
      '/learn/assistant/new?exerciseAttemptId=501&n=5&lessonId=7&back=%2Flearn%2Freview%2Fmistakes',
    );

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/learner/exercises/11/attempts');
    expect(new Headers(init?.headers).get('idempotency-key')).toMatch(
      /^attempt-/u,
    );
  });

  it('passes over an exercise that came back ungraded, never as wrong (Q531)', async () => {
    reply(200, { success: true, data: { isCorrect: null, explanation: null } });
    const { container } = render(<MistakesSession items={[entry(mcq)]} />);
    fireEvent.click(screen.getByRole('radio', { name: '商店' }));
    await screen.findByRole('heading', {
      name: 'Câu này hiện không ôn được nên được bỏ qua.',
    });
    expect(container.querySelector('.is-wrong')).toBeNull();
    expect(screen.queryByText('Chưa đúng')).toBeNull();
  });

  it('keeps the next multiple choice reachable by Tab (G4)', async () => {
    reply(200, wrongMcq);
    const other: PlayerExercise = {
      ...mcq,
      id: 13,
      options: [
        { id: 'tea', text: '茶' },
        { id: 'water', text: '水' },
      ],
    };
    render(<MistakesSession items={[entry(mcq), entry(other)]} />);
    fireEvent.keyDown(screen.getByRole('radio', { name: '商店' }), {
      key: 'ArrowDown',
    });
    fireEvent.click(screen.getByRole('radio', { name: '超市' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    const radios = await screen.findAllByRole('radio');
    expect(radios.map((radio) => radio.textContent)).toEqual(['茶', '水']);
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1]);
  });

  it('a right fill_blank shows Chính xác, then the summary with Về sổ lỗi', async () => {
    reply(200, { success: true, data: { isCorrect: true, explanation: null } });
    render(<MistakesSession items={[entry(fill)]} />);
    fireEvent.change(screen.getByLabelText('Câu trả lời của bạn'), {
      target: { value: '买' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText('Chính xác')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(
      screen.getByRole('heading', { name: 'Bạn đã ôn xong 1 câu' }),
    ).toHaveFocus();
    expect(screen.getByText('Đúng 1 · Chưa đúng 0')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về sổ lỗi' })).toHaveAttribute(
      'href',
      '/learn/review/mistakes',
    );
  });

  it('redoes a pinyin dictation: a tone miss shows the tone line and the sentence with pinyin (M3.7)', async () => {
    const dictation: PlayerExercise = {
      id: 13,
      topicId: null,
      prompt: 'Nghe và chép lại câu bạn nghe được.',
      answered: true,
      kind: 'dictation',
      inputMode: 'pinyin',
      media: { id: 9, duration: 3 },
    };
    const fetchMock = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        String(input).includes('/attempts')
          ? Response.json({
              success: true,
              data: {
                isCorrect: false,
                explanation: null,
                toneMismatch: true,
                correctAnswer: {
                  acceptedTexts: ['你好。'],
                  caseSensitive: false,
                  pinyin: 'nǐ hǎo',
                },
              },
            })
          : Response.json({ success: true, data: {} }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<MistakesSession items={[entry(dictation)]} />);
    expect(
      screen.getByRole('button', { name: 'Phát câu cần chép' }),
    ).toBeInTheDocument();
    const field = screen.getByLabelText('Câu bạn nghe được');
    expect(field).toHaveAttribute(
      'placeholder',
      'Nhập pinyin, ví dụ: nǐ hǎo hoặc ni3 hao3…',
    );
    fireEvent.change(field, { target: { value: ' ni3 hao2 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));

    const status = await screen.findByText('Chưa đúng');
    // One spoken source only: the sr-only live region (review 11/12).
    const box = status.closest('.mk-result');
    expect(box).not.toHaveAttribute('role');
    expect(box).toHaveTextContent('Chưa đúng Đúng âm, sai thanh.');
    expect(box?.querySelector('.mk-result__answer')).toHaveTextContent(
      'Đáp án đúng: 你好。 (nǐ hǎo)',
    );
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('/attempts'),
    );
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      answer: { text: 'ni3 hao2' },
    });
    expect(
      within(screen.getByRole('contentinfo'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Tiếp tục']);
  });

  it('skips a gone exercise and one whose attempt answers 404 or 409', async () => {
    reply(409, { success: false });
    render(<MistakesSession items={[entry(null), entry(mcq)]} />);
    expect(
      screen.getByRole('heading', {
        name: 'Câu này hiện không ôn được nên được bỏ qua.',
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('radio', { name: '超市' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Câu này hiện không ôn được nên được bỏ qua.',
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByText('Đúng 0 · Chưa đúng 0 · Bỏ qua 2')).toBeVisible();
  });

  it('says so when there is nothing to review', () => {
    render(<MistakesSession items={[]} />);
    expect(
      screen.getByRole('heading', { name: 'Không có câu sai nào để ôn.' }),
    ).toBeInTheDocument();
  });

  it('keeps the answer key on a failed send, then sends again with the same key', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json(wrongMcq));
    vi.stubGlobal('fetch', fetchMock);
    render(<MistakesSession items={[entry(mcq)]} />);
    fireEvent.click(screen.getByRole('radio', { name: '商店' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Chưa đúng');
    const keys = fetchMock.mock.calls.map(([, init]) =>
      new Headers((init as RequestInit).headers).get('idempotency-key'),
    );
    expect(keys[0]).toBe(keys[1]);
  });

  it('sends a signed-out learner to sign-in', async () => {
    reply(401, { success: false });
    render(<MistakesSession items={[entry(mcq)]} />);
    fireEvent.click(screen.getByRole('radio', { name: '商店' }));
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/sign-in'),
    );
  });
});
