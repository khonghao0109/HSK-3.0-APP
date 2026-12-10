import { describe, expect, it } from 'vitest';

import {
  actionsOf,
  conversationGroups,
  NETWORK_REFUSAL,
  pausedText,
  readConversationsPage,
  readMessagesPage,
  readStatus,
  refusalOf,
  sourcesOf,
  turnsText,
} from './ai-values';

// 2026-12-09 00:30 in Việt Nam = 2026-12-08 17:30 UTC: a UTC calendar would say "yesterday".
const NOW = new Date('2026-12-08T17:30:00Z');
const conversation = (id: number, createdAt: string) => ({
  id,
  kind: 'assistant' as const,
  createdAt,
  title: 't',
  preview: null,
});

describe('conversationGroups (mobile conversationRows)', () => {
  it.each([
    ['2026-12-08T17:05:00Z', 'Hôm nay', '00:05'],
    ['2026-12-08T16:59:00Z', '7 ngày qua', 'Hôm qua'],
    ['2026-12-05T10:00:00Z', '7 ngày qua', '4 ngày trước'],
    ['2026-12-01T17:00:00Z', '7 ngày qua', '7 ngày trước'],
    ['2026-12-01T16:59:00Z', 'Trước đó', '1/12'],
  ])('puts %s under %s as %s', (createdAt, label, when) => {
    const [group] = conversationGroups([conversation(1, createdAt)], NOW);
    expect(group?.label).toBe(label);
    expect(group?.rows[0]?.when).toBe(when);
  });

  it('keeps the route order and opens a group only when the label changes', () => {
    const groups = conversationGroups(
      [
        conversation(3, '2026-12-08T17:20:00Z'),
        conversation(2, '2026-12-08T17:10:00Z'),
        conversation(1, '2026-12-07T10:00:00Z'),
      ],
      NOW,
    );
    expect(groups.map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([
      ['Hôm nay', [3, 2]],
      ['7 ngày qua', [1]],
    ]);
  });
});

const ok = (data: unknown) => ({ success: true, data });

describe('readConversationsPage', () => {
  it('reads a valid page', () => {
    const item = { ...conversation(4, '2026-12-08T10:00:00Z'), kind: 'coach' };
    expect(readConversationsPage(ok({ items: [item], nextCursor: 4 }))).toEqual(
      { items: [item], nextCursor: 4 },
    );
  });

  it.each([
    ['a failure', { success: false, error: {} }],
    [
      'an unknown kind',
      ok({ items: [{ ...conversation(1, 'x'), kind: 'x' }], nextCursor: null }),
    ],
    ['a bad cursor', ok({ items: [], nextCursor: 0 })],
    [
      'a numeric title',
      ok({ items: [{ ...conversation(1, 'x'), title: 1 }], nextCursor: null }),
    ],
  ])('refuses %s', (_name, body) => {
    expect(readConversationsPage(body)).toBeNull();
  });
});

describe('readMessagesPage citations', () => {
  const message = (citations: unknown[], role = 'model', extra = {}) =>
    ok({
      items: [
        {
          id: 1,
          role,
          text: 'a',
          citations,
          incomplete: false,
          refused: false,
          outOfCurriculum: true,
          createdAt: '2026-12-08T10:00:00Z',
          feedbackRating: null,
          ...extra,
        },
      ],
      nextCursor: null,
    });

  it('keeps labelled sources, links them from ids, never from the label', () => {
    const page = readMessagesPage(
      message([
        { type: 'word', label: 'https://evil.example', wordId: 7 },
        { type: 'lesson', label: 'Bài 2', lessonId: 2 },
        { type: 'topic', label: 'Chủ đề', lessonId: 3, topicId: 9 },
        { type: 'grammar', label: '把', code: 'G/1' },
        { type: 'word', label: ' ', wordId: 8 },
        { type: 'video', label: 'V', id: 1 },
      ]),
    );
    expect(page?.items[0]?.sources).toEqual([
      { label: 'https://evil.example', href: '/learn/dictionary/7' },
      { label: 'Bài 2', href: '/learn/lessons/2' },
      { label: 'Chủ đề', href: '/learn/lessons/3' },
      { label: '把', href: null },
    ]);
    expect(page?.items[0]?.outOfCurriculum).toBe(true);
  });

  it.each([
    ['helpful', 'helpful'],
    ['report', 'report'],
    ['great', null],
    [null, null],
  ])('reads the saved rating %s as %s', (feedbackRating, rating) => {
    const body = message([], 'model', { feedbackRating });
    expect(readMessagesPage(body)?.items[0]?.rating).toBe(rating);
  });

  it('refuses a message with an unknown role', () => {
    expect(readMessagesPage(message([], 'system'))).toBeNull();
  });
});

const FINE =
  'Khi AI tạm tắt hoặc hết hạn mức, các phần khác của app (học bài, tra từ, ôn tập) vẫn hoạt động bình thường.';
const QUOTA = {
  kind: 'quota',
  title: 'Đã hết hạn mức hôm nay',
  button: 'Về danh sách hội thoại',
  fine: FINE,
};
const FAILED = {
  kind: 'retry',
  text: 'Chưa gửi được câu hỏi. Thử lại sau ít phút.',
};
const retry = (text: string) => ({ kind: 'retry', text });

describe('refusalOf (mobile refusalOf, chat-spec §6.1)', () => {
  it.each([
    ['AI_CHAT_NOT_AVAILABLE', {}, { kind: 'leave' }],
    ['AI_CONVERSATION_NOT_FOUND', {}, { kind: 'missing' }],
    [
      'AI_CONTEXT_NOT_FOUND',
      {},
      {
        kind: 'note',
        text: 'Không tìm thấy câu hỏi này. Hãy quay lại và thử lại.',
      },
    ],
    [
      'AI_CONTEXT_NOT_ALLOWED',
      {},
      { kind: 'note', text: 'Chưa thể hỏi về câu này.' },
    ],
    [
      'AI_DAILY_QUOTA_EXCEEDED',
      { resetsAt: '2026-12-09T17:00:00Z' },
      {
        ...QUOTA,
        text: 'Bạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.',
      },
    ],
    [
      'AI_DAILY_QUOTA_EXCEEDED',
      {},
      { ...QUOTA, text: 'Đã hết hạn mức hôm nay' },
    ],
    [
      'AI_DISABLED',
      {},
      {
        kind: 'off',
        title: 'Trợ lý AI đang tạm tắt',
        text: 'Trợ lý AI đang tạm tắt để bảo trì.',
        button: 'Thử lại',
        home: 'Về Trang chủ',
        fine: FINE,
      },
    ],
    [
      'AI_PROVIDER_BUSY',
      { retryAt: '2026-12-08T18:15:00Z' },
      retry(
        'Trợ lý đang tạm nghỉ vì hết lượt dùng chung. Thử lại sau 01:15. Lượt của bạn không bị trừ.',
      ),
    ],
    [
      'AI_PROVIDER_BUSY',
      { retryAfterSeconds: 30 },
      retry('Trợ lý đang bận. Thử lại sau ít phút. Lượt của bạn không bị trừ.'),
    ],
    ['AI_RATE_LIMITED', {}, retry('Bạn gửi quá nhanh. Thử lại sau một phút.')],
    [
      'AI_CHAT_BLOCKED_DURING_EXAM',
      {},
      retry(
        'Bạn đang có bài thi chưa nộp. Nộp bài rồi quay lại hỏi trợ lý nhé.',
      ),
    ],
    [
      'AI_TURN_IN_PROGRESS',
      {},
      retry('Câu hỏi này đang được trả lời. Chờ một chút rồi thử lại.'),
    ],
    [
      'AI_EVENT_REUSED',
      {},
      {
        kind: 'again',
        text: 'Câu hỏi này đã được gửi trước đó nhưng không còn câu trả lời. Hãy gửi lại như một câu hỏi mới.',
      },
    ],
    [
      'AI_TUTOR_DISABLED',
      {},
      {
        kind: 'tutor',
        text: 'Giảng viên AI đang tắt. Bật lại ở Hồ sơ để nhận nhận xét.',
        button: 'Mở Hồ sơ',
      },
    ],
    ['REQUEST_VALIDATION_FAILED', {}, FAILED],
    [undefined, {}, FAILED],
  ])('maps %s %j', (code, details, refusal) => {
    expect(refusalOf(code, details, 10, NOW)).toEqual(refusal);
  });

  it('writes the quota with the limit it is given', () => {
    expect(
      refusalOf(
        'AI_DAILY_QUOTA_EXCEEDED',
        { resetsAt: NOW.toISOString() },
        7,
        NOW,
      ),
    ).toMatchObject({
      text: 'Bạn đã dùng hết 7 câu hỏi hôm nay. Hạn mức làm mới lúc 00:30.',
    });
  });

  it('has the network sentence with a retry', () => {
    expect(NETWORK_REFUSAL).toEqual(
      retry('Không kết nối được. Kiểm tra mạng rồi thử lại.'),
    );
  });
});

describe('pausedText and turnsText (Việt Nam time)', () => {
  it.each([
    ['2026-12-08T18:15:00Z', '01:15'],
    ['2026-12-09T18:15:00Z', '01:15 10/12'],
  ])('ends a pause at %s as %s', (until, hour) => {
    expect(pausedText(until, NOW)).toBe(
      `Trợ lý đang tạm nghỉ vì hết lượt dùng chung. Thử lại sau ${hour}. Lượt của bạn không bị trừ.`,
    );
  });

  it('writes the quota line of Q404', () => {
    expect(turnsText(3, 10, '2026-12-09T17:00:00Z')).toBe(
      'Còn 3/10 lượt hôm nay. Làm mới lúc 00:00.',
    );
  });
});

describe('sourcesOf (citations event)', () => {
  it('keeps labelled known citations with links from ids', () => {
    expect(
      sourcesOf([
        { type: 'word', label: '学 xué', wordId: 9 },
        { type: 'grammar', label: 'Câu chữ 把', code: 'g1' },
        { type: 'video', label: 'x', id: 1 },
        { type: 'lesson', label: '', lessonId: 2 },
      ]),
    ).toEqual([
      { label: '学 xué', href: '/learn/dictionary/9' },
      { label: 'Câu chữ 把', href: null },
    ]);
  });

  it('reads nothing from a value that is not a list', () => {
    expect(sourcesOf({ items: [] })).toEqual([]);
  });
});

describe('actionsOf (done.nextActions, Q399)', () => {
  it('keeps labelled review actions on the fixed review path, nothing else', () => {
    expect(
      actionsOf([
        { label: 'Ôn 2 thẻ đến hạn', target: { type: 'review' } },
        { label: 'Mở', target: { type: 'url', href: 'https://evil.test' } },
        { label: 'x', target: { type: 'review', href: 'https://evil.test' } },
        { label: '', target: { type: 'review' } },
        { label: 1, target: { type: 'review' } },
        { label: 'y', target: 'review' },
        null,
      ]),
    ).toEqual([
      { label: 'Ôn 2 thẻ đến hạn', href: '/learn/review' },
      { label: 'x', href: '/learn/review' },
    ]);
  });

  it.each([undefined, null, {}, 'review'])('reads nothing from %j', (v) => {
    expect(actionsOf(v)).toEqual([]);
  });
});

describe('readStatus tutorEnabled', () => {
  const body = (tutorEnabled: unknown) => ({
    success: true,
    data: { available: true, tutorEnabled },
  });
  it.each([
    [true, true],
    [false, false],
    ['true', undefined],
    [undefined, undefined],
  ])('reads %j as %j', (value, read) => {
    expect(readStatus(body(value)).tutorEnabled).toBe(read);
  });
});
