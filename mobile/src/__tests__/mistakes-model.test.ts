/** Sổ lỗi (M3.6, mobile Pha 5a): the same decisions as web learner-mistakes/mistakes-values. */
import {
  buildSessionQueue,
  filterChips,
  listPath,
  mistakeRowLabel,
  mistakeTarget,
  parseSessionParams,
  sessionPath,
  sessionTally,
  summaryPath,
  type MistakeItem,
} from '../mistakes/mistakes-model';

const item = (id: number, extra: Partial<MistakeItem> = {}): MistakeItem => ({
  source: 'lesson',
  id,
  type: 'fill_blank',
  skill: null,
  preview: `我${id}＿＿。`,
  wrongCount: 1,
  lastWrongAt: '2026-10-18T08:00:00.000Z',
  fixed: false,
  levelCode: 'HSK3',
  lesson: { id: 7, title: 'Mua sắm', orderIndex: 4 },
  test: null,
  ai: { attemptId: 900 + id, questionKey: null },
  ...extra,
});
const exam = (id: number, questionKey: string | null): MistakeItem =>
  item(id, { source: 'exam', type: 'single_choice', skill: 'reading', lesson: null, test: { id: 3, title: 'HSK 3 – Đề 04' }, ai: { attemptId: 31, questionKey } });

describe('reads of the list (A.7d)', () => {
  it('asks for open items by default, with the chosen lesson or level and the page', () => {
    expect(listPath({ kind: 'all' }, 'open', 1)).toBe('/learning/mistakes?page=1&limit=20&status=open');
    expect(listPath({ kind: 'lesson', lessonId: 7 }, 'open', 2)).toBe('/learning/mistakes?page=2&limit=20&status=open&lessonId=7');
    expect(listPath({ kind: 'level', levelCode: 'HSK7_9' }, 'fixed', 1)).toBe('/learning/mistakes?page=1&limit=20&status=fixed&levelCode=HSK7_9');
    expect(summaryPath('fixed')).toBe('/learning/mistakes/summary?status=fixed');
  });

  it('offers Tất cả, then each lesson as "Bài n · title", then each level', () => {
    const chips = filterChips({ total: 5, lessons: [{ id: 7, title: 'Mua sắm', orderIndex: 4, count: 3 }], levels: [{ levelCode: 'HSK3', count: 5 }, { levelCode: 'HSK7_9', count: 1 }] });
    expect(chips.map((chip) => chip.label)).toEqual(['Tất cả', 'Bài 4 · Mua sắm', 'HSK 3', 'HSK 7–9']);
    expect(chips.map((chip) => chip.key)).toEqual(['all', 'lesson:7', 'level:HSK3', 'level:HSK7_9']);
  });
});

describe('what a row opens (Q454)', () => {
  it('an open lesson row starts the session on that item, an exam row opens the review of its attempt, a fixed lesson row nothing', () => {
    expect(mistakeTarget(item(42))).toEqual({ kind: 'session', start: 42 });
    expect(mistakeTarget(item(42, { fixed: true }))).toBeNull();
    // Q476: the question goes along, so the review opens on it.
    expect(mistakeTarget(exam(5, 'q12'))).toEqual({ kind: 'exam', attemptId: 31, questionKey: 'q12' });
    expect(mistakeTarget(exam(5, null))).toBeNull();
  });

  it('speaks the verb, the question, where it came from, the date and the count', () => {
    expect(mistakeRowLabel(item(1, { wrongCount: 3 }), '18/10/2026')).toBe('Ôn câu sai: 我1＿＿。 Bài 4 · Mua sắm, ngày 18/10/2026, sai 3 lần');
    expect(mistakeRowLabel(exam(5, 'q1'), '18/10/2026')).toBe('Xem lại câu sai: 我5＿＿。 HSK 3 – Đề 04, ngày 18/10/2026, sai 1 lần');
    expect(mistakeRowLabel({ ...exam(5, 'q1'), fixed: true }, '18/10/2026')).toMatch(/, Đã sửa$/u);
  });
});

describe('the review session', () => {
  it('passes the filter and the start item on, and reads back only valid ids and levels', () => {
    expect(sessionPath({ kind: 'all' })).toEqual({ pathname: '/review/mistakes-session', params: {} });
    expect(sessionPath({ kind: 'lesson', lessonId: 7 }, 42)).toEqual({ pathname: '/review/mistakes-session', params: { lessonId: '7', start: '42' } });
    expect(sessionPath({ kind: 'level', levelCode: 'HSK3' })).toEqual({ pathname: '/review/mistakes-session', params: { levelCode: 'HSK3' } });
    expect(parseSessionParams({ start: '42', lessonId: '7', levelCode: 'HSK3' })).toEqual({ start: 42, lessonId: 7, levelCode: 'HSK3' });
    expect(parseSessionParams({ start: '0', lessonId: '1e3', levelCode: 'HSK8' })).toEqual({ start: null, lessonId: null, levelCode: null });
    expect(parseSessionParams({ start: '9999999999', lessonId: ['7', '8'] })).toEqual({ start: null, lessonId: null, levelCode: null });
  });

  it('queues open lesson items in list order, the start item first, at most ten', () => {
    const items = [exam(1, 'q1'), item(2), item(3, { fixed: true }), ...Array.from({ length: 12 }, (_, i) => item(10 + i))];
    expect(buildSessionQueue(items, null).map((entry) => entry.id)).toEqual([2, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(buildSessionQueue(items, 21).map((entry) => entry.id)).toEqual([21, 2, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(buildSessionQueue(items, 3)[0]?.id).toBe(2);
  });

  it('counts right and wrong from the answers, the rest as skipped', () => {
    expect(sessionTally(5, new Map([[1, true], [2, false], [3, true]]))).toEqual({ right: 2, wrong: 1, skipped: 2 });
    expect(sessionTally(0, new Map())).toEqual({ right: 0, wrong: 0, skipped: 0 });
  });
});
