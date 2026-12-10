import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAiChat } from './use-ai-chat';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const encoder = new TextEncoder();
const frame = (event: string, data: object) =>
  encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const META = {
  conversationId: 41,
  messageId: 9,
  remaining: 7,
  resetsAt: '2026-12-09T17:00:00Z',
};

/** An SSE answer the test writes while the hook reads it. */
function live() {
  let push!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => void (push = controller),
  });
  const response = new Response(body, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });
  return {
    response,
    send: (event: string, data: object) => push.enqueue(frame(event, data)),
    close: () => push.close(),
  };
}
const answered = (...frames: [string, object][]) => {
  const stream = live();
  frames.forEach(([event, data]) => stream.send(event, data));
  stream.close();
  return stream.response;
};
const refused = (status: number, code: string, details?: object) =>
  Response.json(
    { success: false, error: { kind: 'x', message: 'x', code, details } },
    { status },
  );

const fetchMock = vi.fn<typeof fetch>();
const bodies = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
const on = { created: vi.fn(), missing: vi.fn(), restore: vi.fn() };
const mount = (id: number | null = null) =>
  renderHook(({ id }) => useAiChat(id, on, { limit: 10 }), {
    initialProps: { id },
  });

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
  Object.values(on).forEach((fn) => fn.mockReset());
  vi.stubGlobal('fetch', fetchMock);
});

describe('useAiChat', () => {
  it('builds the answer as it streams and settles id, quota, sources and done', async () => {
    const stream = live();
    fetchMock.mockResolvedValue(stream.response);
    const { result } = mount();
    act(() => void result.current.send('  学 là gì?  '));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/ai/chat',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ accept: 'text/event-stream' }),
      }),
    );
    expect(bodies()[0]).toEqual({
      clientEventId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      message: '学 là gì?',
    });
    await act(async () => {
      stream.send('meta', META);
      stream.send('delta', { text: 'Xin' });
    });
    await waitFor(() => expect(result.current.turns[1]?.text).toBe('Xin'));
    expect(result.current.quota).toEqual({
      remaining: 7,
      limit: 10,
      resetsAt: META.resetsAt,
    });
    expect(result.current.conversationId).toBe(41);
    expect(on.created).toHaveBeenCalledWith(41);
    expect(result.current.busy).toBe(true);
    await act(async () => {
      stream.send('delta', { text: ' chào' });
      stream.send('citations', {
        items: [{ type: 'word', label: '学 xué', wordId: 3 }],
      });
      stream.send('done', { outOfCurriculum: true, refused: false });
      stream.close();
    });
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(result.current.turns).toEqual([
      expect.objectContaining({ role: 'user', text: '学 là gì?' }),
      expect.objectContaining({
        role: 'model',
        text: 'Xin chào',
        typing: false,
        incomplete: false,
        outOfCurriculum: true,
        refused: false,
        sources: [{ label: '学 xué', href: '/learn/dictionary/3' }],
      }),
    ]);
    expect(result.current.notice).toBeNull();
  });

  it('takes a status that arrives after mount for the quota and its refusal', async () => {
    fetchMock.mockResolvedValueOnce(
      refused(429, 'AI_DAILY_QUOTA_EXCEEDED', { resetsAt: META.resetsAt }),
    );
    const { result, rerender } = renderHook<
      ReturnType<typeof useAiChat>,
      { status: Parameters<typeof useAiChat>[2] }
    >(({ status }) => useAiChat(null, on, status), {
      initialProps: { status: {} },
    });
    expect(result.current.quota).toEqual({
      remaining: null,
      limit: 10,
      resetsAt: null,
    });
    rerender({ status: { remaining: 3, limit: 20, resetsAt: META.resetsAt } });
    expect(result.current.quota).toEqual({
      remaining: 3,
      limit: 20,
      resetsAt: META.resetsAt,
    });
    act(() => void result.current.send('Hỏi'));
    await waitFor(() =>
      expect(result.current.notice).toMatchObject({
        kind: 'quota',
        text: 'Bạn đã dùng hết 20 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.',
      }),
    );
  });

  it('sends a new id per message and the same body again on retry', async () => {
    fetchMock
      .mockResolvedValueOnce(refused(429, 'AI_RATE_LIMITED'))
      .mockResolvedValueOnce(refused(503, 'AI_PROVIDER_BUSY'))
      .mockResolvedValueOnce(
        answered(
          ['meta', META],
          ['delta', { text: 'a' }],
          ['citations', { items: [] }],
          ['done', {}],
        ),
      )
      .mockResolvedValueOnce(answered(['meta', META], ['done', {}]));
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'retry',
        text: 'Bạn gửi quá nhanh. Thử lại sau một phút.',
      }),
    );
    act(() => result.current.retry());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.busy).toBe(false));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.turns[1]?.text).toBe('a'));
    await waitFor(() => expect(result.current.busy).toBe(false));
    act(() => void result.current.send('hai'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const [first, again, third, next] = bodies();
    expect(again).toEqual(first);
    expect(third).toEqual(first);
    expect(next).toEqual({
      clientEventId: expect.any(String),
      conversationId: 41,
      message: 'hai',
    });
    expect(next.clientEventId).not.toBe(first.clientEventId);
  });

  it('sends the ask context on the first turn and every follow-up', async () => {
    const context = { type: 'exercise_attempt', attemptId: 3 } as const;
    fetchMock.mockImplementation(() =>
      Promise.resolve(answered(['meta', META], ['done', {}])),
    );
    const { result } = renderHook(() =>
      useAiChat(null, on, { limit: 10 }, context),
    );
    for (const text of ['một', 'hai']) {
      act(() => void result.current.send(text));
      await waitFor(() => expect(result.current.busy).toBe(false));
    }
    expect(bodies()).toEqual([
      { clientEventId: expect.any(String), message: 'một', context },
      {
        clientEventId: expect.any(String),
        conversationId: 41,
        message: 'hai',
        context,
      },
    ]);
  });

  const ROLEPLAY = { type: 'roleplay', scenario: 'tập gọi món' } as const;
  const COACH = { type: 'coach_review' } as const;
  it.each([
    [ROLEPLAY, 'tập gọi món'],
    [COACH, 'Nhận xét tiến độ học của mình'],
  ])(
    'sends %j on the opening turn only and reads its review actions',
    async (once, opening) => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(
          answered(
            ['meta', META],
            [
              'done',
              {
                nextActions: [
                  { label: 'Ôn 1 thẻ đến hạn', target: { type: 'review' } },
                  { label: 'Đi', target: { type: 'url', url: 'https://x' } },
                ],
              },
            ],
          ),
        ),
      );
      const { result } = mount();
      act(() => void result.current.send(opening, once));
      await waitFor(() => expect(result.current.busy).toBe(false));
      act(() => void result.current.send('hai'));
      await waitFor(() => expect(result.current.busy).toBe(false));
      expect(bodies()).toEqual([
        { clientEventId: expect.any(String), message: opening, context: once },
        {
          clientEventId: expect.any(String),
          conversationId: 41,
          message: 'hai',
        },
      ]);
      expect(result.current.turns[1]?.actions).toEqual([
        { label: 'Ôn 1 thẻ đến hạn', href: '/learn/review' },
      ]);
    },
  );

  it('opens the same kind when the failed opening turn gives way to a typed one', async () => {
    fetchMock.mockResolvedValueOnce(refused(503, 'AI_PROVIDER_BUSY'));
    fetchMock.mockResolvedValueOnce(answered(['meta', META], ['done', {}]));
    const { result } = mount();
    act(() => void result.current.send('tập gọi món', ROLEPLAY));
    await waitFor(() => expect(result.current.notice?.kind).toBe('retry'));
    act(() => void result.current.send('hai'));
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(bodies()[1]).toEqual({
      clientEventId: expect.any(String),
      message: 'hai',
      context: ROLEPLAY,
    });
  });

  it.each([
    [ROLEPLAY, 'tập gọi món'],
    [COACH, 'Nhận xét tiến độ học của mình'],
  ])(
    'keeps the ready opening %j out of the input when the tutor is off',
    async (once, opening) => {
      fetchMock.mockResolvedValue(refused(422, 'AI_TUTOR_DISABLED'));
      const { result } = mount();
      act(() => void result.current.send(opening, once));
      await waitFor(() => expect(result.current.notice?.kind).toBe('tutor'));
      expect(result.current.turns).toEqual([]);
      expect(on.restore).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      404,
      'AI_CONTEXT_NOT_FOUND',
      'Không tìm thấy câu hỏi này. Hãy quay lại và thử lại.',
    ],
    [422, 'AI_CONTEXT_NOT_ALLOWED', 'Chưa thể hỏi về câu này.'],
  ])(
    'drops the question and gives the text back on %i %s',
    async (status, code, text) => {
      fetchMock.mockResolvedValue(refused(status, code));
      const { result } = mount();
      act(() => void result.current.send('một'));
      await waitFor(() => expect(on.restore).toHaveBeenCalledWith('một'));
      expect(result.current.notice).toEqual({ kind: 'note', text });
      expect(result.current.turns).toEqual([]);
      act(() => result.current.retry());
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the question for a retry during an exam', async () => {
    fetchMock.mockResolvedValue(refused(409, 'AI_CHAT_BLOCKED_DURING_EXAM'));
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'retry',
        text: 'Bạn đang có bài thi chưa nộp. Nộp bài rồi quay lại hỏi trợ lý nhé.',
      }),
    );
    expect(result.current.turns).toEqual([
      expect.objectContaining({ role: 'user', text: 'một' }),
    ]);
    expect(on.restore).not.toHaveBeenCalled();
  });

  it('sends once when send is called twice in one go', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { result } = mount();
    let sent: boolean[] = [];
    act(() => {
      sent = [result.current.send('một'), result.current.send('một')];
    });
    expect(sent).toEqual([true, false]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['', '   \n '])('refuses %j without a request', (text) => {
    const { result } = mount();
    act(() => void result.current.send(text));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.notice).toEqual({
      kind: 'note',
      text: 'Hãy nhập câu hỏi trước khi gửi.',
    });
  });

  it('refuses a message over 1000 characters without a request', () => {
    const { result } = mount();
    act(() => void result.current.send('学'.repeat(1001)));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives up the answer on unmount', async () => {
    const stream = live();
    fetchMock.mockResolvedValue(stream.response);
    const { result, unmount } = mount();
    act(() => void result.current.send('một'));
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('keeps streaming when meta gives the new conversation its id', async () => {
    const stream = live();
    fetchMock.mockResolvedValue(stream.response);
    const { result, rerender } = mount();
    act(() => void result.current.send('một'));
    await act(async () => stream.send('meta', META));
    await waitFor(() => expect(on.created).toHaveBeenCalledWith(41));
    rerender({ id: 41 });
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    await act(async () => {
      stream.send('delta', { text: 'tiếp' });
      stream.send('done', {});
      stream.close();
    });
    await waitFor(() => expect(result.current.turns[1]?.text).toBe('tiếp'));
  });

  it('gives up and clears the turns when another conversation opens', async () => {
    const stream = live();
    fetchMock.mockResolvedValue(stream.response);
    const { result, rerender } = mount(5);
    act(() => void result.current.send('một'));
    rerender({ id: 6 });
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(result.current.turns).toEqual([]);
    expect(result.current.conversationId).toBe(6);
  });

  it('shows the quota block, drops the question and sets remaining to 0', async () => {
    fetchMock.mockResolvedValue(
      refused(429, 'AI_DAILY_QUOTA_EXCEEDED', {
        resetsAt: '2026-12-09T17:00:00Z',
      }),
    );
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() => expect(result.current.notice?.kind).toBe('quota'));
    expect(result.current.notice).toMatchObject({
      text: 'Bạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.',
    });
    expect(result.current.turns).toEqual([]);
    expect(result.current.quota.remaining).toBe(0);
  });

  it('shows the off block and keeps the question for "Thử lại"', async () => {
    fetchMock.mockResolvedValue(refused(503, 'AI_DISABLED'));
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() =>
      expect(result.current.notice).toMatchObject({
        kind: 'off',
        text: 'Trợ lý AI đang tạm tắt để bảo trì.',
      }),
    );
    expect(result.current.turns).toEqual([
      expect.objectContaining({ role: 'user', text: 'một' }),
    ]);
  });

  it('puts a reused question back and sends it again as a new event', async () => {
    fetchMock.mockResolvedValue(refused(409, 'AI_EVENT_REUSED'));
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() => expect(on.restore).toHaveBeenCalledWith('một'));
    expect(result.current.turns).toEqual([]);
    act(() => result.current.retry());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['AI_CONVERSATION_NOT_FOUND', () => expect(on.missing).toHaveBeenCalled()],
    [
      'AI_CHAT_NOT_AVAILABLE',
      () => expect(replace).toHaveBeenCalledWith('/learn'),
    ],
  ])('navigates away on %s', async (code, check) => {
    fetchMock.mockResolvedValue(refused(404, code));
    const { result } = mount(5);
    act(() => void result.current.send('một'));
    await waitFor(check);
    expect(result.current.notice).toBeNull();
  });

  it('sends a learner without a session to sign in', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(result.current.notice).toBeNull();
  });

  it.each([
    ['the request fails', () => Promise.reject(new TypeError('offline'))],
    ['the stream ends before meta', () => Promise.resolve(answered())],
  ])('offers the network retry when %s', async (_, reply) => {
    fetchMock.mockImplementation(reply);
    const { result } = mount();
    act(() => void result.current.send('một'));
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'retry',
        text: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
      }),
    );
    expect(result.current.turns).toEqual([
      expect.objectContaining({ role: 'user', text: 'một' }),
    ]);
  });

  it.each([
    [
      'ends',
      [
        ['meta', META],
        ['delta', { text: 'Nửa' }],
      ],
    ],
    [
      'breaks off',
      [
        ['meta', META],
        ['delta', { text: 'Nửa' }],
        ['error', { code: 'AI_PROVIDER_BUSY', refunded: false }],
      ],
    ],
  ] as [string, [string, object][]][])(
    'marks the answer incomplete when the stream %s without done',
    async (_, frames) => {
      fetchMock.mockResolvedValue(answered(...frames));
      const { result } = mount();
      act(() => void result.current.send('một'));
      await waitFor(() => expect(result.current.busy).toBe(false));
      expect(result.current.turns[1]).toMatchObject({
        text: 'Nửa',
        incomplete: true,
        typing: false,
      });
      expect(result.current.notice).toBeNull();
    },
  );
});
