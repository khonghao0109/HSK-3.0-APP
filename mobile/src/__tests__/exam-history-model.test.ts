/** Pure rules of "Lịch sử thi" (web exam-history-model.ts; Q213, Q214, Q224), M7.7c Pha F. */
import { parseExamAttempts } from '../api/exam-contract';
import { examHistoryPassNote, historyRowLabel, toExamHistoryRow } from '../exam/exam-history-model';
import { historyItem, meta, type HistoryItem } from '../../test-support/exam-fixtures';

const parsed = (items: HistoryItem[]) => parseExamAttempts({ success: true, data: items, meta: { ...meta, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } } }).items;
const row = (over: Partial<HistoryItem> = {}) => toExamHistoryRow(parsed([historyItem(over)])[0]);

describe('a row of the history', () => {
  it('shows the test, the day in Vietnam time, the total and the three skills', () => {
    // 18:00 UTC is 01:00 of the next day in Vietnam.
    const skills = [{ skill: 'listening' as const, score: 86, maxScore: 100 }, { skill: 'writing' as const, score: 70, maxScore: 100 }, { skill: 'speaking' as const, score: 50, maxScore: 100 }];
    expect(row({ attemptId: 9, testTitle: 'HSK 3 – Đề 04', finishedAt: '2026-05-18T18:00:00.000Z', score: 248, maxScore: 300, skills })).toEqual({
      attemptId: 9,
      title: 'HSK 3 – Đề 04',
      date: '19/05/2026',
      total: 'Tổng 248/300',
      listening: '86',
      reading: '—',
      writing: '70',
      status: 'Đạt',
      tone: 'success',
    });
  });

  it.each([
    [{ passed: true }, 'Đạt', 'success'],
    [{ passed: false }, 'Chưa đạt', 'danger'],
    [{ passed: null }, '—', 'neutral'],
    [{ passed: null, score: null, maxScore: null, skills: [] }, 'Đang chấm', 'pending'],
    // The badge follows the score, never `status`.
    [{ status: 'timed_out' as const, passed: true }, 'Đạt', 'success'],
  ])('%j reads "%s"', (over, status, tone) => {
    expect(row(over)).toMatchObject({ status, tone });
  });

  it('writes a dash for a missing score and no denominator for a missing maximum', () => {
    expect(row({ score: null, maxScore: null, passed: null, skills: [] })).toMatchObject({ total: 'Tổng —', listening: '—', reading: '—', writing: '—' });
    expect(row({ score: 120, maxScore: null }).total).toBe('Tổng 120');
  });

  it('says everything on the card in one label', () => {
    expect(historyRowLabel(row())).toBe('Đề thi thử HSK 1 - số 1, 07/12/2026, Nghe 100, Đọc 60, Viết —, Tổng 160/200, Đạt');
  });
});

describe('the pass-score note', () => {
  const same = () => parsed([historyItem(), historyItem({ attemptId: 40, score: 90, passed: false }), historyItem({ attemptId: 39, score: null, maxScore: null, passed: null, skills: [] })]);

  it('states the threshold when every attempt of the learner is on screen and shares it', () => {
    expect(examHistoryPassNote(same(), 3)).toBe('Điểm đạt HSK 1 là từ 120/200.');
    expect(examHistoryPassNote(parsed([historyItem({ levelCode: 'HSK7_9', passScore: 180, maxScore: 300 })]), 1)).toBe('Điểm đạt HSK 7–9 là từ 180/300.');
  });

  it.each([
    ['another threshold', [historyItem(), historyItem({ passScore: 100 })], 2],
    ['another level', [historyItem(), historyItem({ levelCode: 'HSK2' })], 2],
    ['another maximum', [historyItem(), historyItem({ maxScore: 300 })], 2],
    ['no threshold', [historyItem({ passScore: null })], 1],
    ['no graded attempt', [historyItem({ score: null, maxScore: null })], 1],
    ['attempts on other pages', [historyItem()], 21],
    ['nothing', [], 0],
  ])('stays silent with %s', (_name, items, total) => {
    expect(examHistoryPassNote(parsed(items), total)).toBeNull();
  });
});
