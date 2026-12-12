import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlacementTest } from './placement-test';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

const goToConsent = vi.fn();
vi.mock('@/lib/api/learner-session-failure', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  goToConsent: () => goToConsent(),
}));

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Sent = { method: string; url: string; body: Record<string, unknown> };
type Reply = Response | 'offline' | Promise<Response>;

/** The BFF as the browser sees it: replies are consumed in call order. */
function bff(...replies: Reply[]) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    sent.push({
      method: init?.method ?? 'GET',
      url: String(input),
      body:
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : {},
    });
    const reply = replies.shift();
    if (reply === undefined) throw new Error(`unexpected ${String(input)}`);
    if (reply === 'offline') throw new TypeError('network');
    return reply;
  });
  return sent;
}

const ok = (data: unknown) => Response.json({ success: true, data });
const fail = (status: number, code?: string) =>
  Response.json(
    { success: false, error: { kind: 'x', message: 'x', code } },
    { status },
  );

function question(n: number, extra: Record<string, unknown> = {}) {
  return {
    key: `pq_${String(n)}`,
    index: n,
    type: 'mcq',
    skill: 'reading',
    content: `第${String(n)}题`,
    answers: {
      options: [
        { id: 'a', text: '喝' },
        { id: 'b', text: '吃' },
      ],
    },
    image: null,
    ...extra,
  };
}

function view(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    status: 'in_progress',
    startedAt: '2026-12-03T10:00:00.000Z',
    expiresAt: '2026-12-04T10:00:00.000Z',
    serverNow: '2026-12-03T10:00:00.000Z',
    answeredCount: n - 1,
    maxQuestions: 20,
    question: question(n),
    ...extra,
  };
}

function answered(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    accepted: true,
    replayed: false,
    answeredCount: n - 1,
    status: 'in_progress',
    nextQuestion: question(n),
    ...extra,
  };
}

const next = () => screen.getByRole('button', { name: /Câu tiếp/ });
const option = (name: RegExp) => screen.getByRole('radio', { name });
const content = (n: number) => screen.findByText(`第${String(n)}题`);

beforeAll(() => {
  // jsdom has no modal dialog.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  replace.mockReset();
  goToConsent.mockReset();
});

describe('PlacementTest: start and resume', () => {
  it('resumes the pending question and never promises a fixed total', async () => {
    const sent = bff(ok(view(4)));
    render(<PlacementTest />);
    await content(4);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: '/api/learner/onboarding/placements',
    });
    expect(sent[0]?.body.idempotencyKey).toMatch(UUID);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Bài kiểm tra xếp trình độ',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Câu 4 · tối đa 20 câu').length).toBeGreaterThan(
      0,
    );
    const [bar] = screen.getAllByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '20');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/còn \d+ câu|bỏ qua|Nghe/);
  });

  it('retries a failed start with the same idempotency key', async () => {
    const user = userEvent.setup();
    const sent = bff('offline', fail(503), ok(view(1)));
    render(<PlacementTest />);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const alert = await screen.findByRole('alert');
      await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    }
    await content(1);
    const keys = sent.map((call) => call.body.idempotencyKey);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it('UI-UP 2b2: shows the shared loading state until the first question', async () => {
    let release: (response: Response) => void = () => undefined;
    bff(
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
    );
    render(<PlacementTest />);
    const status = screen.getByRole('status');
    expect(status).toHaveClass('state-loading');
    expect(status).toHaveTextContent(/^Đang tải câu hỏi$/u);
    release(ok(view(1)));
    await content(1);
    expect(document.querySelector('.state-loading')).toBeNull();
  });

  it('UI-UP 2b2: a failed first load is the shared error state (Q436)', async () => {
    const user = userEvent.setup();
    bff('offline', ok(view(1)));
    render(<PlacementTest />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('state');
    expect(alert).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    await content(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when placement is unavailable or the bank is too small', async () => {
    for (const [reply, message] of [
      [fail(404), /chưa mở/],
      [fail(409, 'PLACEMENT_BANK_UNAVAILABLE'), /Chưa đủ câu hỏi/],
    ] as const) {
      bff(reply);
      const rendered = render(<PlacementTest />);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('link', { name: 'Tiếp tục' })).toHaveAttribute(
        'href',
        '/learn',
      );
      rendered.unmount();
    }
  });

  it('sends a signed-out learner to sign-in and a stale consent to /consent', async () => {
    bff(fail(401));
    const first = render(<PlacementTest />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    first.unmount();

    bff(
      new Response(JSON.stringify({ success: false }), {
        status: 403,
        headers: { 'x-hsk-consent': 'required' },
      }),
    );
    render(<PlacementTest />);
    await waitFor(() => expect(goToConsent).toHaveBeenCalled());
  });

  it('goes to the result route when the attempt is already completed', async () => {
    bff(ok(view(9, { status: 'completed', question: null })));
    render(<PlacementTest />);
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/onboarding/placement/result'),
    );
  });
});

describe('PlacementTest: answering', () => {
  it('needs a choice before sending', async () => {
    const user = userEvent.setup();
    const sent = bff(ok(view(1)));
    render(<PlacementTest />);
    await content(1);
    await user.click(next());
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy chọn một đáp án.');
    expect(sent).toHaveLength(1);
  });

  it('locks while sending, then focuses the new question', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => undefined;
    const sent = bff(
      ok(view(1)),
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
    );
    render(<PlacementTest />);
    await content(1);

    await user.click(option(/喝/));
    const button = next();
    await user.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    await user.click(option(/吃/));
    expect(option(/喝/)).toHaveAttribute('aria-checked', 'true');
    expect(sent).toHaveLength(2);

    release(ok(answered(2)));
    await content(2);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Chọn đáp án đúng' }),
    ).toHaveFocus();
    expect(option(/喝/)).toHaveAttribute('aria-checked', 'false');
    expect(sent[1]).toMatchObject({
      method: 'POST',
      url: '/api/learner/onboarding/placements/7/answers',
      body: { questionKey: 'pq_1', answer: { choice: 'a' } },
    });
    expect(sent[1]?.body.idempotencyKey).toMatch(UUID);
  });

  it('retries after offline, 503 and 429 with the same idempotency key', async () => {
    const user = userEvent.setup();
    const sent = bff(
      ok(view(1)),
      'offline',
      fail(503),
      fail(429),
      ok(answered(2)),
    );
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/吃/));
    await user.click(next());
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const alert = await screen.findByRole('alert');
      await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    }
    await content(2);
    const answers = sent.slice(1);
    expect(answers).toHaveLength(4);
    for (const call of answers) expect(call.body).toEqual(answers[0]?.body);
  });

  it('uses a new key when the learner changes the answer after a failure', async () => {
    const user = userEvent.setup();
    const sent = bff(ok(view(1)), 'offline', ok(answered(2)));
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/喝/));
    await user.click(next());
    await screen.findByRole('alert');
    await user.click(option(/吃/));
    await user.click(next());
    await content(2);
    expect(sent[2]?.body.answer).toEqual({ choice: 'b' });
    expect(sent[2]?.body.idempotencyKey).not.toBe(sent[1]?.body.idempotencyKey);
  });

  it('re-reads the pending question after 409 question mismatch', async () => {
    const user = userEvent.setup();
    const sent = bff(
      ok(view(1)),
      fail(409, 'PLACEMENT_QUESTION_MISMATCH'),
      ok(view(5)),
      ok(answered(6)),
    );
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/喝/));
    await user.click(next());

    await content(5);
    expect(sent[2]).toMatchObject({
      method: 'GET',
      url: '/api/learner/onboarding/placements/current',
    });
    expect(screen.queryByText('第1题')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/câu đang chờ/);
    await user.click(option(/喝/));
    await user.click(next());
    await content(6);
    expect(sent[3]?.body.questionKey).toBe('pq_5');
    expect(sent[3]?.body.idempotencyKey).not.toBe(sent[1]?.body.idempotencyKey);
  });

  it('offers a new attempt, with a new key, when this one expired or ended', async () => {
    const user = userEvent.setup();
    for (const [code, message, between] of [
      ['PLACEMENT_EXPIRED', /quá 24 giờ/, []],
      [
        'PLACEMENT_NOT_IN_PROGRESS',
        /đã kết thúc/,
        [ok({ id: 7, status: 'abandoned' })],
      ],
    ] as const) {
      const sent = bff(
        ok(view(1)),
        fail(409, code),
        ...between,
        ok(view(1, { id: 8 })),
      );
      const rendered = render(<PlacementTest />);
      await content(1);
      await user.click(option(/喝/));
      await user.click(next());
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      await user.click(screen.getByRole('button', { name: 'Làm bài mới' }));
      await content(1);
      expect(sent.at(-1)?.body.idempotencyKey).not.toBe(
        sent[0]?.body.idempotencyKey,
      );
      rendered.unmount();
    }
  });

  it('goes to the result route when the attempt was completed elsewhere', async () => {
    const user = userEvent.setup();
    for (const replies of [
      // Lost final response or another tab: the answer finds it closed.
      [fail(409, 'PLACEMENT_NOT_IN_PROGRESS')],
      // A mismatch whose re-read finds no attempt in progress.
      [fail(409, 'PLACEMENT_QUESTION_MISMATCH'), ok(null)],
    ]) {
      replace.mockReset();
      const sent = bff(
        ok(view(8)),
        ...replies,
        fail(409, 'PLACEMENT_NOT_IN_PROGRESS'),
      );
      const rendered = render(<PlacementTest />);
      await content(8);
      await user.click(option(/喝/));
      await user.click(next());
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith('/onboarding/placement/result'),
      );
      expect(sent.at(-1)?.url).toBe(
        '/api/learner/onboarding/placements/7/abandon',
      );
      rendered.unmount();
    }
  });

  it('replaces the test with the result route once completed', async () => {
    const user = userEvent.setup();
    bff(
      ok(view(8)),
      ok(answered(9, { status: 'completed', nextQuestion: null })),
    );
    render(<PlacementTest />);
    await content(8);
    await user.click(option(/喝/));
    await user.click(next());
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/onboarding/placement/result'),
    );
  });

  it('sends the A.9d shapes for true/false, fill blank and arrange', async () => {
    const user = userEvent.setup();
    const trueFalse = question(1, { type: 'true_false', answers: {} });
    const fill = question(2, {
      type: 'fill_blank',
      skill: 'writing',
      content: '我___茶。',
      answers: {},
    });
    const arrange = question(3, {
      type: 'arrange_sentence',
      skill: 'writing',
      content: '排列句子',
      answers: {
        tokens: [
          { id: 't1', text: '我' },
          { id: 't2', text: '好' },
        ],
      },
    });
    const sent = bff(
      ok(view(1, { question: trueFalse })),
      ok(answered(2, { nextQuestion: fill })),
      ok(answered(3, { nextQuestion: arrange })),
      ok(answered(4)),
    );
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/Sai/));
    await user.click(next());

    const input = await screen.findByLabelText('Câu trả lời của bạn');
    await user.click(next());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Hãy nhập câu trả lời.',
    );
    await user.type(input, '  喝 ');
    await user.click(next());

    await user.click(await screen.findByRole('button', { name: 'Thêm 好' }));
    await user.click(next());
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy ghép đủ các từ.');
    await user.click(screen.getByRole('button', { name: 'Thêm 我' }));
    await user.click(next());
    await content(4);

    expect(sent.slice(1).map((call) => call.body.answer)).toEqual([
      { value: false },
      { text: '喝' },
      { order: ['t2', 't1'] },
    ]);
  });

  it('moves through the radio group with the arrow keys', async () => {
    const user = userEvent.setup();
    bff(ok(view(1)));
    render(<PlacementTest />);
    await content(1);
    expect(option(/喝/)).toHaveAttribute('tabindex', '0');
    expect(option(/吃/)).toHaveAttribute('tabindex', '-1');
    option(/喝/).focus();
    await user.keyboard('{ArrowDown}');
    expect(option(/吃/)).toHaveFocus();
    expect(option(/吃/)).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the question picture through a same-origin media grant', async () => {
    const sent = bff(
      ok(
        view(1, {
          question: question(1, { image: { mediaId: 12, kind: 'image' } }),
        }),
      ),
      ok({
        src: '/api/learner/media/12/content?expires=1&signature=x',
        expiresAt: 'x',
      }),
    );
    render(<PlacementTest />);
    const image = await screen.findByRole('img', {
      name: 'Hình minh hoạ câu 1',
    });
    expect(image).toHaveAttribute(
      'src',
      '/api/learner/media/12/content?expires=1&signature=x',
    );
    expect(sent[1]?.url).toBe('/api/learner/media/12/access');
  });

  it('renders nothing but the allow-listed question fields', async () => {
    bff(
      ok(
        view(1, {
          question: question(1, {
            correctAnswer: { optionId: 'SECRET-B' },
            explanation: 'SECRET-why',
          }),
        }),
      ),
    );
    render(<PlacementTest />);
    await content(1);
    expect(document.body.innerHTML).not.toContain('SECRET');
    const [first, second] = screen.getAllByRole('radio');
    expect(first?.className).toBe(second?.className);
  });
});

describe('PlacementTest: focus and dead ends (review findings)', () => {
  it('keeps focus on "Thử lại" while it fails, then moves to the new question', async () => {
    const user = userEvent.setup();
    bff(ok(view(1)), 'offline', fail(503), ok(answered(2)));
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/喝/));
    await user.click(next());
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    await user.click(retry);
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled'));
    expect(retry).toHaveFocus();
    await user.click(retry);
    await content(2);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Chọn đáp án đúng' }),
    ).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('moves focus to the question once a failed start is retried', async () => {
    const user = userEvent.setup();
    bff('offline', ok(view(1)));
    render(<PlacementTest />);
    await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await content(1);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Chọn đáp án đúng' }),
    ).toHaveFocus();
  });

  it('closes the quit dialog when the attempt ends behind it', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => undefined;
    bff(
      ok(view(1)),
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
    );
    render(<PlacementTest />);
    await content(1);
    await user.click(option(/喝/));
    await user.click(next());
    const [trigger] = screen.getAllByRole('button', {
      name: 'Thoát bài kiểm tra',
    });
    if (!trigger) throw new Error('no quit button');
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    release(fail(409, 'PLACEMENT_EXPIRED'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/quá 24 giờ/);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('resumes through "current" when the start limit is reached', async () => {
    const sent = bff(fail(429), ok(view(3)));
    render(<PlacementTest />);
    await content(3);
    expect(sent[1]).toMatchObject({
      method: 'GET',
      url: '/api/learner/onboarding/placements/current',
    });
  });

  it('keeps the rate-limit message when there is nothing to resume', async () => {
    bff(fail(429), ok(null));
    render(<PlacementTest />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/quá nhanh/);
  });
});

describe('PlacementTest: quitting', () => {
  it('abandons only after the learner confirms, then returns to /learn', async () => {
    const user = userEvent.setup();
    const sent = bff(ok(view(2)), ok({ id: 7, status: 'abandoned' }));
    render(<PlacementTest />);
    await content(2);
    const [trigger] = screen.getAllByRole('button', {
      name: 'Thoát bài kiểm tra',
    });
    if (!trigger) throw new Error('no quit button');

    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Thoát bài kiểm tra?' });
    expect(dialog).toHaveTextContent(
      'Kết quả các câu đã làm sẽ không được lưu.',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Tiếp tục làm' }),
    );
    expect(sent).toHaveLength(1);

    await user.click(trigger);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Thoát' }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent[1]).toMatchObject({
      method: 'POST',
      url: '/api/learner/onboarding/placements/7/abandon',
    });
  });

  it('stays in the dialog when abandon fails, and can try again', async () => {
    const user = userEvent.setup();
    bff(ok(view(2)), 'offline', ok({ id: 7, status: 'abandoned' }));
    render(<PlacementTest />);
    await content(2);
    const [trigger] = screen.getAllByRole('button', {
      name: 'Thoát bài kiểm tra',
    });
    if (!trigger) throw new Error('no quit button');
    await user.click(trigger);
    const quit = () =>
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Thoát' });
    await user.click(quit());
    expect(
      await within(screen.getByRole('dialog')).findByRole('alert'),
    ).toHaveTextContent(/Chưa thoát được/);
    expect(replace).not.toHaveBeenCalled();
    await user.click(quit());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
  });
});
