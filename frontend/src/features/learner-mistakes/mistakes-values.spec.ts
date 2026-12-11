import { describe, expect, it } from 'vitest';

import {
  buildSessionQueue,
  filterChips,
  listQuery,
  mistakeHref,
  exerciseTypeLabel,
  mistakeRowLabel,
  parseSessionParams,
  sessionHref,
  sourceLabel,
  summaryQuery,
  wrongBadgeTone,
  type MistakeItem,
} from './mistakes-values';

function lessonItem(id: number, extra: Partial<MistakeItem> = {}): MistakeItem {
  return {
    source: 'lesson',
    id,
    type: 'fill_blank',
    skill: null,
    preview: '我昨天在＿＿买了一件衣服。',
    wrongCount: 3,
    lastWrongAt: '2026-10-18T08:00:00.000Z',
    fixed: false,
    levelCode: 'HSK3',
    lesson: { id: 7, title: 'Mua sắm', orderIndex: 4 },
    test: null,
    ai: { attemptId: 913, questionKey: null },
    ...extra,
  };
}

const examItem: MistakeItem = {
  source: 'exam',
  id: 55,
  type: 'mcq',
  skill: 'reading',
  preview: '他在哪儿？',
  wrongCount: 1,
  lastWrongAt: '2026-10-15T08:00:00.000Z',
  fixed: false,
  levelCode: 'HSK3',
  lesson: null,
  test: { id: 3, title: 'Đề HSK 3 số 1' },
  ai: { attemptId: 81, questionKey: 'q12' },
};

describe('mistakes list query (A.7d)', () => {
  it('sends page, limit 20 and the open status by default', () => {
    expect(listQuery({ kind: 'all' }, 'open', 1)).toBe(
      'page=1&limit=20&status=open',
    );
  });

  it('adds the lesson or level filter and the fixed status (Q454)', () => {
    expect(listQuery({ kind: 'lesson', lessonId: 7 }, 'fixed', 2)).toBe(
      'page=2&limit=20&status=fixed&lessonId=7',
    );
    expect(listQuery({ kind: 'level', levelCode: 'HSK7_9' }, 'open', 1)).toBe(
      'page=1&limit=20&status=open&levelCode=HSK7_9',
    );
    expect(summaryQuery('fixed')).toBe('status=fixed');
  });
});

describe('filter chips from the summary', () => {
  it('lists Tất cả, then "Bài n · title" per lesson, then the level labels', () => {
    const chips = filterChips({
      total: 6,
      lessons: [
        { id: 7, title: 'Mua sắm', orderIndex: 4, count: 3 },
        { id: 5, title: 'Ăn uống', orderIndex: 3, count: 2 },
      ],
      levels: [
        { levelCode: 'HSK3', count: 5 },
        { levelCode: 'HSK7_9', count: 1 },
      ],
    });
    expect(chips.map((chip) => chip.label)).toEqual([
      'Tất cả',
      'Bài 4 · Mua sắm',
      'Bài 3 · Ăn uống',
      'HSK 3',
      'HSK 7–9',
    ]);
    expect(chips[1]?.filter).toEqual({ kind: 'lesson', lessonId: 7 });
    expect(chips[4]?.filter).toEqual({ kind: 'level', levelCode: 'HSK7_9' });
  });
});

describe('row target', () => {
  it('opens the session at an open lesson exercise', () => {
    expect(mistakeHref(lessonItem(42))).toBe(
      '/learn/review/mistakes/session?start=42',
    );
  });

  it('opens the exam review at that question: review only (Q454)', () => {
    expect(mistakeHref(examItem)).toBe(
      '/learn/exam/attempts/81/review?q=12#q-12',
    );
  });

  it('has no target for a fixed lesson exercise or a malformed exam key', () => {
    expect(mistakeHref(lessonItem(42, { fixed: true }))).toBeNull();
    expect(
      mistakeHref({ ...examItem, ai: { attemptId: 81, questionKey: null } }),
    ).toBeNull();
  });

  it('keeps the list filter in the session link', () => {
    expect(sessionHref({ kind: 'all' })).toBe('/learn/review/mistakes/session');
    expect(sessionHref({ kind: 'lesson', lessonId: 7 })).toBe(
      '/learn/review/mistakes/session?lessonId=7',
    );
    expect(sessionHref({ kind: 'level', levelCode: 'HSK3' }, 42)).toBe(
      '/learn/review/mistakes/session?levelCode=HSK3&start=42',
    );
  });
});

describe('row text', () => {
  it('names every exercise type in the kicker, dictation included', () => {
    expect(exerciseTypeLabel('dictation')).toBe('Nghe chép');
    expect(exerciseTypeLabel('fill_blank')).toBe('Điền từ');
    expect(exerciseTypeLabel('speaking_repeat')).toBeNull();
  });

  it('reads like the mockup label', () => {
    expect(sourceLabel(lessonItem(42))).toBe('Bài 4 · Mua sắm');
    expect(sourceLabel(examItem)).toBe('Đề HSK 3 số 1');
    expect(mistakeRowLabel(lessonItem(42), '18/10/2026')).toBe(
      'Ôn câu sai: 我昨天在＿＿买了一件衣服。 Bài 4 · Mua sắm, ngày 18/10/2026, sai 3 lần',
    );
    expect(mistakeRowLabel({ ...examItem, fixed: true }, '15/10/2026')).toMatch(
      /, Đã sửa$/u,
    );
    expect(mistakeRowLabel(examItem, '15/10/2026')).toBe(
      'Xem lại câu sai: 他在哪儿？ Đề HSK 3 số 1, ngày 15/10/2026, sai 1 lần',
    );
  });

  it('tones the badge like the mockup: one miss neutral, more danger', () => {
    expect(wrongBadgeTone(1)).toBe('neutral');
    expect(wrongBadgeTone(2)).toBe('danger');
  });
});

describe('session queue', () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((id) =>
    lessonItem(id),
  );

  it('keeps list order, lesson items only, at most 10', () => {
    const queue = buildSessionQueue([examItem, ...items], null);
    expect(queue.map((item) => item.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('puts the start item first', () => {
    const queue = buildSessionQueue(items, 12);
    expect(queue.map((item) => item.id)).toEqual([
      12, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it('skips fixed items and ignores an unknown start', () => {
    const queue = buildSessionQueue(
      [lessonItem(1, { fixed: true }), lessonItem(2)],
      99,
    );
    expect(queue.map((item) => item.id)).toEqual([2]);
  });
});

describe('session params', () => {
  it('reads valid ids and level codes, drops the rest', () => {
    expect(
      parseSessionParams({ start: '42', lessonId: '7', levelCode: 'HSK7_9' }),
    ).toEqual({ start: 42, lessonId: 7, levelCode: 'HSK7_9' });
    expect(
      parseSessionParams({ start: '0', lessonId: 'x', levelCode: 'HSK10' }),
    ).toEqual({ start: null, lessonId: null, levelCode: null });
    expect(parseSessionParams({ start: ['1', '2'] })).toEqual({
      start: null,
      lessonId: null,
      levelCode: null,
    });
  });
});
