import {
  act,
  fireEvent,
  render as mount,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { AI_CREATED } from './ai-values';
import { AssistantPanel } from './assistant-panel';

// /learn wraps the panel in the toast provider (the feedback speaks through it).
const render = (ui: ReactElement) =>
  mount(ui, { wrapper: LearnerToastProvider });
// The chat's own announcer: the first polite region (the toast one follows).
const said = () => screen.getAllByRole('status')[0];

let pathname = '/learn/assistant/new';
let wide = false;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => pathname,
}));

const message = (id: number, extra: object = {}) => ({
  id,
  role: 'model',
  text: `Tin ${id}`,
  citations: [],
  incomplete: false,
  refused: false,
  outOfCurriculum: false,
  createdAt: '2026-12-08T03:05:00Z',
  feedbackRating: null,
  ...extra,
});
const page = (items: object[], nextCursor: number | null = null) =>
  Response.json({ success: true, data: { items, nextCursor } });
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([url]) => url);
const FIRST = '/api/learner/ai/conversations/5/messages?order=desc&limit=20';
const texts = () =>
  [...document.querySelectorAll('.ast-msg__text')].map((p) => p.textContent);

const RESETS = '2026-12-09T17:00:00Z';
let status: object = {
  available: true,
  tutorEnabled: true,
  used: 2,
  limit: 10,
  remaining: 8,
  resetsAt: RESETS,
};
const CHAT = '/api/learner/ai/chat';
const sent = () =>
  fetchMock.mock.calls
    .filter(([url]) => url === CHAT)
    .map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  fetchMock.mockReset();
  pathname = '/learn/assistant/new';
  status = {
    ...status,
    remaining: 8,
    pausedUntil: undefined,
    tutorEnabled: true,
  };
  // The status read is its own mock: history and chat calls keep their order.
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((url, init) =>
      url === '/api/learner/ai/status'
        ? Promise.resolve(Response.json({ success: true, data: status }))
        : fetchMock(url, init),
    ),
  );
  vi.spyOn(window.history, 'replaceState');
  wide = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 1024px)' && wide,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
  vi.mocked(window.history.replaceState).mockRestore();
});

const encoder = new TextEncoder();
/** An SSE answer the test writes while the panel reads it. */
function live() {
  let push!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream<Uint8Array>({ start: (c) => void (push = c) }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
  const send = (event: string, data: object) =>
    act(async () =>
      push.enqueue(
        encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
      ),
    );
  return { response, send, close: () => act(async () => push.close()) };
}
const refused = (code: string, details?: object) =>
  Response.json(
    { success: false, error: { kind: 'x', message: 'x', code, details } },
    { status: code === 'AI_CONVERSATION_NOT_FOUND' ? 404 : 429 },
  );
const input = () => screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
const ask = (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: 'Enter' });
};

describe('AssistantPanel', () => {
  it('shows only the head and the new-chat sentence without a conversation', () => {
    render(<AssistantPanel conversationId={null} />);
    expect(
      screen.getByRole('heading', { name: 'Trợ lý Hán Lộ' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.',
      ),
    ).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens a new chat at /learn/assistant on a wide screen and moves it to its URL', async () => {
    wide = true;
    pathname = '/learn/assistant';
    const created = vi.fn();
    window.addEventListener(AI_CREATED, created);
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    const { rerender } = render(<AssistantPanel conversationId={null} />);
    expect(
      await screen.findByText('Còn 8/10 lượt hôm nay. Làm mới lúc 00:00.'),
    ).toBeVisible();
    ask('Hỏi');
    await stream.send('meta', { conversationId: 41, messageId: 9 });
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/learn/assistant/41',
    );
    expect(created).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 41 }),
    );
    window.removeEventListener(AI_CREATED, created);
    pathname = '/learn/assistant/41';
    rerender(<AssistantPanel conversationId={null} />);
    await stream.send('delta', { text: 'Đáp' });
    expect(texts()).toEqual(['Hỏi', 'Đáp']);
  });

  it('shows the conversation of a URL it did not make (history back or forward)', async () => {
    fetchMock.mockResolvedValueOnce(page([message(1)]));
    pathname = '/learn/assistant/5';
    render(<AssistantPanel conversationId="new" />);
    await screen.findByText('Tin 1');
    expect(urls()).toEqual([FIRST]);
  });

  it('reads the newest page and shows it oldest first as plain text', async () => {
    const html = '<img src=x onerror=alert(1)>\nhai dòng';
    fetchMock.mockResolvedValueOnce(
      page([
        message(2, { text: html }),
        message(1, { role: 'user', text: 'Hỏi' }),
      ]),
    );
    const { container } = render(<AssistantPanel conversationId={5} />);
    const log = await screen.findByRole('log', {
      name: 'Cuộc trò chuyện với trợ lý',
    });
    await within(log).findByText('Hỏi');
    expect(urls()).toEqual([FIRST]);
    expect(texts()).toEqual(['Hỏi', html]);
    expect(container.querySelectorAll('img')).toHaveLength(2);
    expect(log.querySelector('img:not(.ast-msg__avatar)')).toBeNull();
    expect(within(log).getByText('10:05')).toHaveTextContent('10:05Đã gửi');
    expect(
      screen.getByRole('link', { name: 'Quay lại danh sách hội thoại' }),
    ).toHaveAttribute('href', '/learn/assistant');
    expect(
      screen.queryByRole('button', { name: 'Xem tin nhắn cũ hơn' }),
    ).toBeNull();
  });

  it('marks out-of-curriculum, interrupted answers and lists labelled sources', async () => {
    fetchMock.mockResolvedValueOnce(
      page([
        message(1, {
          outOfCurriculum: true,
          incomplete: true,
          citations: [
            { type: 'word', label: 'https://evil.example', wordId: 7 },
            { type: 'grammar', label: 'Câu chữ 把', code: 'G/1' },
            { type: 'lesson', label: '', lessonId: 3 },
          ],
        }),
      ]),
    );
    render(<AssistantPanel conversationId={5} />);
    expect(await screen.findByText('Ngoài giáo trình')).toBeVisible();
    expect(
      screen.getByText(
        'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.',
      ),
    ).toBeVisible();
    const sources = screen.getByRole('list', { name: 'Nguồn bài học' });
    expect(within(sources).getAllByRole('listitem')).toHaveLength(2);
    expect(within(sources).getByRole('link')).toHaveAttribute(
      'href',
      '/learn/dictionary/7',
    );
    expect(within(sources).getByText('Câu chữ 把').closest('a')).toBeNull();
  });

  it('prepends older messages once, dedupes them and keeps the scroll position', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.querySelectorAll('.ast-msg').length * 100;
      },
    });
    fetchMock.mockResolvedValueOnce(page([message(4), message(3)], 3));
    let finish: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<AssistantPanel conversationId={5} />);
    const older = await screen.findByRole('button', {
      name: 'Xem tin nhắn cũ hơn',
    });
    const log = screen.getByRole('log');
    Object.defineProperty(log, 'scrollTop', { value: 30, writable: true });
    fireEvent.click(older);
    fireEvent.click(older);
    finish(page([message(3), message(2), message(1)]));
    await screen.findByText('Tin 1');
    expect(urls()).toEqual([FIRST, `${FIRST}&cursor=3`]);
    expect(texts()).toEqual(['Tin 1', 'Tin 2', 'Tin 3', 'Tin 4']);
    expect(log.scrollTop).toBe(230);
  });

  it('announces nothing when older messages are prepended', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(2)], 2))
      .mockResolvedValueOnce(page([message(1)]));
    render(<AssistantPanel conversationId={5} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xem tin nhắn cũ hơn' }),
    );
    await screen.findByText('Tin 1');
    expect(
      screen.getByRole('log', { name: 'Cuộc trò chuyện với trợ lý' }),
    ).toHaveAttribute('aria-live', 'off');
    expect(said()).toHaveTextContent(/^$/u);
  });

  it('keeps the messages when older ones fail and retries', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(4)], 4))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(page([message(3)]));
    render(<AssistantPanel conversationId={5} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xem tin nhắn cũ hơn' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(texts()).toEqual(['Tin 4']);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Tin 3');
    expect(urls()[2]).toBe(`${FIRST}&cursor=4`);
  });

  it('starts fresh when the conversation id changes', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(1)]))
      .mockResolvedValueOnce(page([message(9)]));
    const { rerender } = render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    rerender(<AssistantPanel conversationId={6} />);
    await screen.findByText('Tin 9');
    expect(urls()[1]).toBe(
      '/api/learner/ai/conversations/6/messages?order=desc&limit=20',
    );
    expect(texts()).toEqual(['Tin 9']);
  });

  it('says the conversation is gone on a 404', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'AI_CONVERSATION_NOT_FOUND' } },
        { status: 404 },
      ),
    );
    render(<AssistantPanel conversationId={5} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cuộc trò chuyện này không còn nữa.',
    );
    expect(screen.queryByRole('log')).toBeNull();
  });
});

describe('AssistantPanel chat', () => {
  it('sends on Enter, keeps Shift+Enter for a new line and holds the send while answering', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    render(<AssistantPanel conversationId="new" />);
    expect(input()).toHaveAttribute(
      'placeholder',
      'Hỏi thêm điều bạn thắc mắc…',
    );
    expect(input()).toHaveAttribute('maxlength', '1000');
    expect(
      screen.getByText(
        'Tài khoản thử. Đừng nhập thông tin cá nhân. Nội dung được gửi tới Google và có thể được người của Google đọc. AI có thể mắc lỗi.',
      ),
    ).toBeVisible();
    fireEvent.change(input(), { target: { value: '学 là gì?' } });
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }));
    expect(sent()).toEqual([
      { clientEventId: expect.any(String), message: '学 là gì?' },
    ]);
    expect(input()).toHaveValue('');
    expect(input()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled();
    ask('Câu thứ hai');
    expect(sent()).toHaveLength(1);
    const log = screen.getByRole('log');
    expect(within(log).getByText('学 là gì?').parentElement).toHaveTextContent(
      '学 là gì?Đã gửi',
    );
    expect(
      within(log).getByRole('img', { name: 'Trợ lý đang trả lời' }),
    ).toBeVisible();
    expect(said()).toHaveTextContent('学 là gì?');
  });

  it('streams plain text, keeps going when the new chat gets its URL and announces the finished answer', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    const { rerender } = render(<AssistantPanel conversationId="new" />);
    expect(
      await screen.findByText('Còn 8/10 lượt hôm nay. Làm mới lúc 00:00.'),
    ).toBeVisible();
    ask('Hỏi');
    await stream.send('meta', {
      conversationId: 41,
      messageId: 9,
      remaining: 7,
      resetsAt: RESETS,
    });
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/learn/assistant/41',
    );
    pathname = '/learn/assistant/41';
    rerender(<AssistantPanel conversationId="new" />);
    await stream.send('delta', { text: '<b>学</b>' });
    expect(
      screen.queryByRole('img', { name: 'Trợ lý đang trả lời' }),
    ).toBeNull();
    await stream.send('delta', { text: ' xué' });
    expect(screen.getByText('<b>学</b> xué')).toBeVisible();
    expect(screen.getByRole('log').querySelector('b')).toBeNull();
    expect(said()).toHaveTextContent(/^Hỏi$/u);
    await stream.send('citations', {
      items: [{ type: 'word', label: '学', wordId: 3 }],
    });
    await stream.send('done', { outOfCurriculum: true, refused: false });
    await stream.close();
    expect(screen.getByText('Ngoài giáo trình')).toBeVisible();
    expect(
      within(screen.getByRole('list', { name: 'Nguồn bài học' })).getByRole(
        'link',
      ),
    ).toHaveAttribute('href', '/learn/dictionary/3');
    expect(said()).toHaveTextContent('<b>学</b> xué');
    expect(
      screen.getByText('Còn 7/10 lượt hôm nay. Làm mới lúc 00:00.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeEnabled();
    fetchMock.mockResolvedValueOnce(live().response);
    ask('Tiếp');
    expect(sent()[1]).toMatchObject({ conversationId: 41, message: 'Tiếp' });
  });

  it('opens a fresh chat when the learner comes back to the new-chat URL', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    const { rerender } = render(<AssistantPanel conversationId="new" />);
    ask('Hỏi');
    await stream.send('meta', { conversationId: 41, messageId: 9 });
    pathname = '/learn/assistant/41';
    rerender(<AssistantPanel conversationId="new" />);
    expect(within(screen.getByRole('log')).getByText('Hỏi')).toBeVisible();
    pathname = '/learn/assistant/new';
    rerender(<AssistantPanel conversationId="new" />);
    expect(within(screen.getByRole('log')).queryByText('Hỏi')).toBeNull();
  });

  it('continues an existing conversation under its history', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(1)]))
      .mockResolvedValueOnce(live().response);
    pathname = '/learn/assistant/5';
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    ask('Thêm');
    expect(sent()).toEqual([
      { clientEventId: expect.any(String), conversationId: 5, message: 'Thêm' },
    ]);
    expect(texts()).toEqual(['Tin 1', 'Thêm']);
    expect(window.history.replaceState).not.toHaveBeenCalled();
  });

  it('asks for a question instead of sending whitespace', () => {
    render(<AssistantPanel conversationId="new" />);
    fireEvent.change(input(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Hãy nhập câu hỏi trước khi gửi.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      code: 'AI_DAILY_QUOTA_EXCEEDED',
      shows:
        'Đã hết hạn mức hôm nayBạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.Về danh sách hội thoạiKhi AI tạm tắt',
      links: [['Về danh sách hội thoại', '/learn/assistant']],
      retry: false,
      composer: false,
      kept: false,
    },
    {
      code: 'AI_DISABLED',
      shows:
        'Trợ lý AI đang tạm tắtTrợ lý AI đang tạm tắt để bảo trì.Thử lạiVề Trang chủKhi AI tạm tắt',
      links: [['Về Trang chủ', '/learn']],
      retry: true,
      composer: false,
      kept: true,
    },
    {
      code: 'AI_RATE_LIMITED',
      shows: 'Bạn gửi quá nhanh. Thử lại sau một phút.Thử lại',
      links: [],
      retry: true,
      composer: true,
      kept: true,
    },
    {
      code: 'AI_EVENT_REUSED',
      shows:
        'Câu hỏi này đã được gửi trước đó nhưng không còn câu trả lời. Hãy gửi lại như một câu hỏi mới.',
      links: [],
      retry: false,
      composer: true,
      kept: false,
    },
  ])(
    'shows $code with its buttons',
    async ({ code, shows, links, retry, composer, kept }) => {
      fetchMock
        .mockResolvedValueOnce(refused(code, { resetsAt: RESETS }))
        .mockResolvedValueOnce(live().response);
      render(<AssistantPanel conversationId="new" />);
      ask('Hỏi');
      const block = await screen.findByRole('alert');
      expect(block).toHaveTextContent(shows);
      expect(
        within(block)
          .queryAllByRole('link')
          .map((a) => [a.textContent, a.getAttribute('href')]),
      ).toEqual(links);
      expect(screen.queryByRole('textbox') !== null).toBe(composer);
      expect(
        within(screen.getByRole('log')).queryAllByText('Hỏi'),
      ).toHaveLength(kept ? 1 : 0);
      if (code === 'AI_EVENT_REUSED') expect(input()).toHaveValue('Hỏi');
      expect(
        within(block).queryByRole('button', { name: 'Thử lại' }) !== null,
      ).toBe(retry);
      if (!retry) return;
      fireEvent.click(within(block).getByRole('button', { name: 'Thử lại' }));
      expect(sent()[1]).toEqual(sent()[0]);
    },
  );

  it('says the conversation is gone when the chat no longer finds it', async () => {
    fetchMock
      .mockResolvedValueOnce(page([message(1)]))
      .mockResolvedValueOnce(refused('AI_CONVERSATION_NOT_FOUND'));
    pathname = '/learn/assistant/5';
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    ask('Hỏi');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cuộc trò chuyện này không còn nữa.',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows the quota block at once when the status has no turns left', async () => {
    status = { ...status, remaining: 0 };
    render(<AssistantPanel conversationId="new" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đã hết hạn mức hôm nayBạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.Về danh sách hội thoại',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each([
    [3_600_000, true],
    [-3_600_000, false],
  ])(
    'shows the pause notice only for a future pausedUntil (%d ms ahead)',
    async (shift, shown) => {
      status = {
        ...status,
        pausedUntil: new Date(Date.now() + shift).toISOString(),
      };
      render(<AssistantPanel conversationId="new" />);
      await screen.findByText(/^Còn 8\/10/u);
      expect(
        screen.queryByText(
          /^Trợ lý đang tạm nghỉ vì hết lượt dùng chung\./u,
        ) !== null,
      ).toBe(shown);
    },
  );
});

const group = () =>
  screen.queryAllByRole('group', { name: 'Bạn thấy câu trả lời thế nào?' });
const bubbleOf = (text: string) =>
  within(screen.getByRole('log')).getByText(text).closest('.ast-bubble');

describe('AssistantPanel feedback and Q416', () => {
  it.each([
    ['on open', { remaining: 0 }, false, true],
    ['on open', { remaining: 0 }, true, false],
    ['after a refused send', {}, false, true],
    ['after a refused send', {}, true, false],
  ])(
    'quota block %s (%o), wide %s: back-to-list link %s (Q416)',
    async (_when, extra, isWide, linked) => {
      wide = isWide;
      status = { ...status, ...extra };
      fetchMock.mockResolvedValueOnce(
        refused('AI_DAILY_QUOTA_EXCEEDED', { resetsAt: RESETS }),
      );
      render(<AssistantPanel conversationId="new" />);
      if (!('remaining' in extra)) ask('Hỏi');
      const block = await screen.findByRole('alert');
      expect(block).toHaveTextContent('Đã hết hạn mức hôm nay');
      expect(
        within(block).queryByRole('link', {
          name: 'Về danh sách hội thoại',
        }) !== null,
      ).toBe(linked);
    },
  );

  it('rates only the newest answer and shows its saved rating pressed', async () => {
    fetchMock.mockResolvedValueOnce(
      page([
        message(3, { feedbackRating: 'unclear' }),
        message(2, { role: 'user', text: 'Hỏi' }),
        message(1),
      ]),
    );
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 3');
    expect(group()).toHaveLength(1);
    const rate = within(bubbleOf('Tin 3') as HTMLElement).getByRole('group');
    expect(
      within(rate)
        .getAllByRole('button')
        .map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    ).toEqual([
      ['Hữu ích', 'false'],
      ['Chưa rõ', 'true'],
      ['Báo cáo', 'false'],
    ]);
  });

  it('shows no feedback under an interrupted newest answer', async () => {
    fetchMock.mockResolvedValueOnce(
      page([message(3, { incomplete: true }), message(1)]),
    );
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 3');
    expect(group()).toHaveLength(0);
  });

  it('moves the feedback to a streamed answer once it is done, rated by its meta id', async () => {
    const stream = live();
    fetchMock
      .mockResolvedValueOnce(page([message(1)]))
      .mockResolvedValueOnce(stream.response);
    pathname = '/learn/assistant/5';
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    expect(bubbleOf('Tin 1')).toContainElement(
      screen.getByRole('group', { name: 'Bạn thấy câu trả lời thế nào?' }),
    );
    ask('Thêm');
    await stream.send('meta', { conversationId: 5, messageId: 9 });
    await stream.send('delta', { text: 'Đáp' });
    expect(group()).toHaveLength(0);
    await stream.send('done', { outOfCurriculum: false, refused: false });
    await stream.close();
    expect(group()).toHaveLength(1);
    expect(bubbleOf('Đáp')).toContainElement(
      screen.getByRole('group', { name: 'Bạn thấy câu trả lời thế nào?' }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { messageId: 9 } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Hữu ích' }));
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/ai/messages/9/feedback',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ rating: 'helpful' }),
      }),
    );
  });

  it('gives no feedback to an answer that broke off', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    render(<AssistantPanel conversationId="new" />);
    ask('Hỏi');
    await stream.send('meta', { conversationId: 41, messageId: 9 });
    await stream.send('delta', { text: 'Đáp' });
    await stream.send('error', {});
    await stream.close();
    expect(bubbleOf('Đáp')).toBeVisible();
    expect(group()).toHaveLength(0);
  });
});

describe('AssistantPanel opened from "Hỏi AI"', () => {
  const EXAM = {
    kind: 'exam',
    n: 3,
    context: { type: 'exam_question', attemptId: 8, questionKey: 'q3' },
    back: '/learn/exam/attempts/8/review?q=3#q-3',
  } as const;
  const EXERCISE = {
    kind: 'exercise',
    n: 2,
    context: { type: 'exercise_attempt', attemptId: 4 },
    back: '/learn/lessons/6/practice',
  } as const;

  it.each([
    [EXAM, 'Đang hỏi về Câu 3 của bài thi.'],
    [EXERCISE, 'Đang hỏi về Câu 2 của bài luyện tập.'],
  ])(
    'says what is asked, offers the two suggestions and links back (%o)',
    async (ask, line) => {
      const stream = live();
      fetchMock.mockResolvedValueOnce(stream.response);
      render(<AssistantPanel conversationId="new" ask={ask} />);
      await screen.findByText(/^Còn 8\/10/u);
      const log = within(screen.getByRole('log'));
      expect(log.getByText(line)).toBeVisible();
      expect(screen.queryByRole('button', { name: /^Nhập vai/u })).toBeNull();
      expect(
        screen.queryByText(
          'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.',
        ),
      ).toBeNull();
      const back = screen.getByRole('link', { name: 'Quay lại' });
      expect(back).toHaveAttribute('href', ask.back);
      expect(back).toHaveClass('ast-back', 'ast-back--ask');
      fireEvent.click(
        screen.getByRole('button', { name: 'Giải thích đáp án đúng' }),
      );
      expect(sent()).toEqual([
        {
          clientEventId: expect.any(String),
          message: 'Giải thích đáp án đúng',
          context: ask.context,
        },
      ]);
      expect(
        screen.queryByRole('button', { name: 'Vì sao câu này sai?' }),
      ).toBeNull();
      expect(log.getByText(line)).toBeVisible();
    },
  );

  it.each([false, true])(
    'links the quota block back to the question (wide %s)',
    async (isWide) => {
      wide = isWide;
      status = { ...status, remaining: 0 };
      render(<AssistantPanel conversationId="new" ask={EXAM} />);
      const block = await screen.findByRole('alert');
      expect(
        within(block).getByRole('link', { name: 'Quay lại' }),
      ).toHaveAttribute('href', EXAM.back);
      expect(
        screen.queryByRole('button', { name: 'Vì sao câu này sai?' }),
      ).toBeNull();
    },
  );
});

describe('AssistantPanel start cards (B3, mobile Starts)', () => {
  const COACH = /^Nhận xét/u;
  const ROLEPLAY = /^Nhập vai/u;
  const META = {
    conversationId: 41,
    messageId: 9,
    remaining: 7,
    resetsAt: RESETS,
  };

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('offers "Nhận xét" when tutorEnabled is %s: %s', async (on, coach) => {
    status = { ...status, tutorEnabled: on };
    render(<AssistantPanel conversationId="new" />);
    await screen.findByText(/^Còn 8\/10/u);
    expect(screen.getByRole('button', { name: ROLEPLAY })).toBeVisible();
    expect(screen.queryByRole('button', { name: COACH }) !== null).toBe(coach);
  });

  it('names each card "title. hint" like mobile', async () => {
    render(<AssistantPanel conversationId="new" />);
    expect(
      await screen.findByRole('button', {
        name: 'Nhận xét. Giảng viên AI nhận xét tiến độ học của bạn',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: 'Nhập vai. Luyện hội thoại theo tình huống bạn chọn',
      }),
    ).toBeVisible();
  });

  it('shows no cards while the assistant is paused', async () => {
    status = {
      ...status,
      pausedUntil: new Date(Date.now() + 3_600_000).toISOString(),
    };
    render(<AssistantPanel conversationId="new" />);
    await screen.findByText(/^Còn 8\/10/u);
    expect(screen.queryByRole('button', { name: ROLEPLAY })).toBeNull();
  });

  it.each([
    ['a saved conversation', 5, false],
    ['no turns left', 'new', true],
  ] as const)('shows no cards for %s', async (_name, id, spent) => {
    if (spent) status = { ...status, remaining: 0 };
    fetchMock.mockResolvedValueOnce(page([message(1)]));
    render(<AssistantPanel conversationId={id} />);
    await screen.findByText(spent ? 'Đã hết hạn mức hôm nay' : 'Tin 1');
    expect(screen.queryByRole('button', { name: ROLEPLAY })).toBeNull();
  });

  it('sends the coach opening once, then the cards leave and review actions link to /learn/review', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    render(<AssistantPanel conversationId="new" />);
    fireEvent.click(await screen.findByRole('button', { name: COACH }));
    expect(sent()).toEqual([
      {
        clientEventId: expect.any(String),
        message: 'Nhận xét tiến độ học của mình',
        context: { type: 'coach_review' },
      },
    ]);
    expect(texts()).toEqual(['Nhận xét tiến độ học của mình']);
    expect(screen.queryByRole('button', { name: ROLEPLAY })).toBeNull();
    await stream.send('meta', META);
    await stream.send('delta', { text: 'Bạn học đều.' });
    await stream.send('done', {
      nextActions: [
        { label: 'Ôn 1 thẻ đến hạn', target: { type: 'review' } },
        {
          label: 'Mở trang',
          target: { type: 'url', url: 'https://evil.test' },
        },
        { label: 'https://evil.test', target: { type: 'link' } },
      ],
    });
    await stream.close();
    const next = document.querySelector('.ast-next');
    expect(
      [...(next?.querySelectorAll('a') ?? [])].map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ]),
    ).toEqual([['Ôn 1 thẻ đến hạn', '/learn/review']]);
    expect(screen.queryByText('Mở trang')).toBeNull();
  });

  it('checks, cancels and sends the trimmed roleplay scenario', async () => {
    fetchMock.mockResolvedValueOnce(live().response);
    render(<AssistantPanel conversationId="new" />);
    const open = () =>
      fireEvent.click(screen.getByRole('button', { name: ROLEPLAY }));
    const field = () =>
      screen.getByRole('textbox', { name: 'Tình huống muốn luyện' });
    const start = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    open();
    expect(field()).toHaveFocus();
    expect(field()).toHaveAttribute('maxLength', '200');
    expect(field()).toHaveAttribute('placeholder', 'Ví dụ: tập gọi món');
    start();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Hãy nhập tình huống trước khi bắt đầu.',
    );
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(
      'Hãy nhập tình huống trước khi bắt đầu.',
    );
    fireEvent.change(field(), { target: { value: 'x' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field()).not.toHaveAttribute('aria-invalid');
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(
      screen.queryByRole('textbox', { name: 'Tình huống muốn luyện' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: ROLEPLAY })).toHaveFocus();
    open();
    expect(field()).toHaveValue('');
    fireEvent.change(field(), { target: { value: '  tập gọi món \n' } });
    start();
    expect(sent()).toEqual([
      {
        clientEventId: expect.any(String),
        message: 'tập gọi món',
        context: { type: 'roleplay', scenario: 'tập gọi món' },
      },
    ]);
    expect(texts()).toEqual(['tập gọi món']);
    expect(
      screen.queryByRole('textbox', { name: 'Tình huống muốn luyện' }),
    ).toBeNull();
    expect(
      screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' }),
    ).toHaveFocus();
  });

  it('shows the tutor notice with "Mở Hồ sơ" and keeps the opening out of the input', async () => {
    fetchMock.mockResolvedValueOnce(refused('AI_TUTOR_DISABLED'));
    render(<AssistantPanel conversationId="new" />);
    fireEvent.click(await screen.findByRole('button', { name: COACH }));
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent(
      'Giảng viên AI đang tắt. Bật lại ở Hồ sơ để nhận nhận xét.',
    );
    expect(
      within(notice).getByRole('link', { name: 'Mở Hồ sơ' }),
    ).toHaveAttribute('href', '/learn/profile');
    expect(input()).toHaveValue('');
  });
});

describe('AssistantPanel UI-UP 2b2', () => {
  afterEach(() => {
    Reflect.deleteProperty(window.navigator, 'clipboard');
  });
  const clipboard = (writeText: unknown) =>
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: writeText === undefined ? undefined : { writeText },
    });
  const copyOf = (text: string) =>
    within(bubbleOf(text) as HTMLElement).queryByRole('button', {
      name: 'Sao chép',
    });

  it('shows a loading status in a focusable, named log while the history is read (W-29)', async () => {
    let finish: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<AssistantPanel conversationId={5} />);
    const log = screen.getByRole('log', { name: 'Cuộc trò chuyện với trợ lý' });
    expect(log).toHaveAttribute('tabindex', '0');
    // A busy ancestor would keep the status silent.
    expect(log).not.toHaveAttribute('aria-busy', 'true');
    expect(within(log).getByRole('status')).toHaveTextContent(
      'Đang tải tin nhắn',
    );
    await act(async () => finish(page([message(1)])));
    await screen.findByText('Tin 1');
    expect(within(log).queryByRole('status')).toBeNull();
  });

  it('shows the shared load error when the history cannot be read and reads again', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(page([message(1)]));
    render(<AssistantPanel conversationId={5} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Tin 1')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts "Sao chép" under every finished answer, outside the rating group (Q437)', async () => {
    fetchMock.mockResolvedValueOnce(
      page([message(3), message(2, { role: 'user', text: 'Hỏi' }), message(1)]),
    );
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 3');
    expect(copyOf('Tin 1')).not.toBeNull();
    expect(copyOf('Tin 3')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Sao chép' })).toHaveLength(2);
    const [rate] = group();
    expect(rate).toBeDefined();
    expect(
      within(rate as HTMLElement).queryByRole('button', { name: 'Sao chép' }),
    ).toBeNull();
  });

  // Q479: the outcome is a toast, read once through the toast region only.
  const toasts = (text: string) =>
    [...document.querySelectorAll('.toast-region .toast')].filter(
      (toast) => toast.textContent === text,
    );
  const readOnce = (text: string) =>
    expect(
      screen
        .getAllByRole('status')
        .filter((region) => region.textContent?.includes(text)),
    ).toEqual([document.querySelector('.toast-region')]);

  it('copies the answer text without its sources and shows a toast, every time (Q479)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    fetchMock.mockResolvedValueOnce(
      page([
        message(1, {
          citations: [{ type: 'grammar', label: 'Câu chữ 把', code: 'G/1' }],
        }),
      ]),
    );
    render(<AssistantPanel conversationId={5} />);
    await screen.findByText('Tin 1');
    fireEvent.click(copyOf('Tin 1') as HTMLElement);
    await waitFor(() => expect(toasts('Đã sao chép')).toHaveLength(1));
    expect(writeText).toHaveBeenCalledWith('Tin 1');
    expect(toasts('Đã sao chép')[0]).not.toHaveAttribute('role');
    readOnce('Đã sao chép');
    fireEvent.click(copyOf('Tin 1') as HTMLElement);
    await waitFor(() => expect(toasts('Đã sao chép')).toHaveLength(2));
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the clipboard refuses', vi.fn().mockRejectedValue(new Error('denied'))],
    ['there is no clipboard', undefined],
  ])(
    'shows the "Không sao chép được" alert toast when %s (Q479)',
    async (_why, writeText) => {
      clipboard(writeText);
      fetchMock.mockResolvedValueOnce(page([message(1)]));
      render(<AssistantPanel conversationId={5} />);
      await screen.findByText('Tin 1');
      fireEvent.click(copyOf('Tin 1') as HTMLElement);
      await waitFor(() =>
        expect(toasts('Không sao chép được')).toHaveLength(1),
      );
      expect(toasts('Không sao chép được')[0]).toHaveAttribute('role', 'alert');
      readOnce('Không sao chép được');
    },
  );

  it('offers no copy for an answer cut off before any text', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    render(<AssistantPanel conversationId="new" />);
    ask('Hỏi');
    await stream.send('meta', { conversationId: 41, messageId: 9 });
    await stream.send('delta', { text: '  ' });
    await stream.close();
    expect(
      await screen.findByText(
        'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sao chép' })).toBeNull();
  });

  it('offers no copy while the answer is written', async () => {
    const stream = live();
    fetchMock.mockResolvedValueOnce(stream.response);
    render(<AssistantPanel conversationId="new" />);
    ask('Hỏi');
    await stream.send('meta', { conversationId: 41, messageId: 9 });
    await stream.send('delta', { text: 'Đáp' });
    expect(copyOf('Đáp')).toBeNull();
    await stream.send('done', { outOfCurriculum: false, refused: false });
    await stream.close();
    expect(copyOf('Đáp')).not.toBeNull();
  });
});
