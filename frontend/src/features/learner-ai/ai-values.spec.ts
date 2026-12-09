import { describe, expect, it } from 'vitest';

import {
  conversationGroups,
  readConversationsPage,
  readMessagesPage,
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
  const message = (citations: unknown[], role = 'model') =>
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

  it('refuses a message with an unknown role', () => {
    expect(readMessagesPage(message([], 'system'))).toBeNull();
  });
});
