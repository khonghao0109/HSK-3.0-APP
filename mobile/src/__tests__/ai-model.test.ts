/** Chat AI on mobile: times, the list groups and what each refusal means (chat-spec §6.1). */
import { AiChatError } from '../ai/ai-api';
import { CHAT, conversationRows, hourOf, refusalOf, namedSources } from '../ai/ai-model';
import { ApiError, NetworkError } from '../auth/session';

// 10:00 on 7/12 in Việt Nam.
const NOW = new Date('2026-12-07T03:00:00.000Z');

describe('hourOf', () => {
  it('writes the hour in Việt Nam, with the date only when it is another day', () => {
    expect(hourOf('2026-12-07T08:00:00.000Z', NOW)).toBe('15:00');
    expect(hourOf('2026-12-08T08:00:00.000Z', NOW)).toBe('15:00 8/12');
    expect(hourOf('2026-12-07T17:00:00.000Z', NOW)).toBe('00:00 8/12');
  });
});

describe('conversationRows', () => {
  const made = (id: number, createdAt: string) => ({ id, kind: 'assistant' as const, createdAt, title: null, preview: null });

  it('groups by day as the mockup: today with the hour, the last 7 days, then the rest with the date', () => {
    const rows = conversationRows(
      [
        made(9, '2026-12-07T02:30:00.000Z'),
        made(8, '2026-12-06T17:05:00.000Z'), // 00:05 on 7/12 in Việt Nam
        made(7, '2026-12-06T16:55:00.000Z'), // 23:55 on 6/12
        made(6, '2026-12-02T03:00:00.000Z'),
        made(5, '2026-11-30T03:00:00.000Z'),
        made(4, '2026-11-29T03:00:00.000Z'),
      ],
      NOW,
    );
    expect(rows.map((row) => (row.type === 'label' ? row.text : `${row.conversation.id} ${row.when}`))).toEqual([
      'Hôm nay',
      '9 09:30',
      '8 00:05',
      '7 ngày qua',
      '7 Hôm qua',
      '6 5 ngày trước',
      '5 7 ngày trước',
      'Trước đó',
      '4 29/11',
    ]);
  });

  it('has no rows without conversations', () => {
    expect(conversationRows([], NOW)).toEqual([]);
  });
});

describe('refusalOf', () => {
  it.each([
    [new NetworkError(), { kind: 'retry', text: 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.' }],
    [new AiChatError(404, 'AI_CHAT_NOT_AVAILABLE'), { kind: 'leave' }],
    [new AiChatError(401, null), { kind: 'silent' }],
    [new AiChatError(429, 'AI_DAILY_QUOTA_EXCEEDED', { resetsAt: 'T' }), { kind: 'quota', resetsAt: 'T' }],
    [new AiChatError(429, 'AI_DAILY_QUOTA_EXCEEDED'), { kind: 'quota', resetsAt: null }],
    [new AiChatError(503, 'AI_DISABLED'), { kind: 'off', text: CHAT.off }],
    [new AiChatError(409, 'AI_EVENT_REUSED'), { kind: 'again', text: CHAT.reused }],
    [new AiChatError(404, 'AI_CONVERSATION_NOT_FOUND'), { kind: 'missing' }],
    [new ApiError(403, 'CONSENT_REQUIRED'), { kind: 'retry', text: CHAT.failed }],
    [new AiChatError(404, 'AI_CONTEXT_NOT_FOUND'), { kind: 'note', text: CHAT.contextMissing }],
    [new AiChatError(422, 'AI_CONTEXT_NOT_ALLOWED'), { kind: 'note', text: CHAT.contextRefused }],
    [new AiChatError(422, 'AI_TUTOR_DISABLED'), { kind: 'tutor', text: CHAT.tutorOff }],
    [new Error('contract'), { kind: 'retry', text: CHAT.failed }],
  ])('%p', (error, refusal) => {
    expect(refusalOf(error)).toEqual(refusal);
  });
});

describe('namedSources', () => {
  it('keeps only the sources that have a label, in order', () => {
    expect(namedSources([{ type: 'word', wordId: 1 }, { type: 'topic', lessonId: 2, topicId: 3, label: 'Ngữ pháp: 也 và 都' }, { type: 'grammar', code: 'G1', label: 'Câu chữ 是' }])).toEqual([
      { type: 'topic', lessonId: 2, topicId: 3, label: 'Ngữ pháp: 也 và 都' },
      { type: 'grammar', code: 'G1', label: 'Câu chữ 是' },
    ]);
  });
});
