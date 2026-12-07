/** Pure rules and copy of "Lịch sử thi" (web learn/exam/history/page.tsx, exam-history-model.ts; Q213, Q214, Q224), M7.7c Pha F. */
import type { ExamHistoryItem, ExamSkill } from '../api/exam-contract';
import { levelLabel } from '../learn/format';
import { formatExamDate } from './exam-result-model';

export const EXAM_HISTORY = {
  title: 'Lịch sử thi',
  back: 'Quay lại danh sách đề thi',
  levels: 'Lọc lịch sử thi theo cấp HSK',
  allLevels: 'Tất cả',
  listening: 'Nghe',
  reading: 'Đọc',
  writing: 'Viết',
  emptyTitle: 'Chưa có lần thi nào',
  emptyText: 'Các lần thi thử của bạn sẽ được lưu tại đây kèm điểm từng phần.',
  emptyAction: 'Chọn đề thi',
  emptyLevelTitle: 'Chưa có lần thi nào ở cấp này',
  emptyLevelText: 'Xem tất cả các lần thi của bạn ở mọi cấp HSK.',
  emptyLevelAction: 'Xem tất cả',
  errorTitle: 'Chưa tải được lịch sử thi',
  errorText: 'Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.',
  retry: 'Thử lại',
  pager: 'Phân trang lịch sử thi',
  previous: 'Trang trước',
  next: 'Trang sau',
} as const;

const NO_VALUE = '—';

export type ExamHistoryTone = 'success' | 'danger' | 'neutral' | 'pending';
export type ExamHistoryRow = ReturnType<typeof toExamHistoryRow>;

/** The badge follows the score and the pass state, never `status`: "Hết giờ" has no label here. */
function badge(item: ExamHistoryItem): { status: string; tone: ExamHistoryTone } {
  if (item.score === null) return { status: 'Đang chấm', tone: 'pending' };
  if (item.passed === null) return { status: NO_VALUE, tone: 'neutral' };
  return item.passed ? { status: 'Đạt', tone: 'success' } : { status: 'Chưa đạt', tone: 'danger' };
}

export function toExamHistoryRow(item: ExamHistoryItem) {
  const of = (skill: ExamSkill) => String(item.skills.find((entry) => entry.skill === skill)?.score ?? NO_VALUE);
  return {
    attemptId: item.attemptId,
    title: item.testTitle,
    date: formatExamDate(item.finishedAt),
    total: `Tổng ${item.score ?? NO_VALUE}${item.maxScore === null ? '' : `/${item.maxScore}`}`,
    // Nói is not shown, as on the web.
    listening: of('listening'),
    reading: of('reading'),
    writing: of('writing'),
    ...badge(item),
  };
}

export const historyRowLabel = (row: ExamHistoryRow) =>
  [row.title, row.date, `${EXAM_HISTORY.listening} ${row.listening}`, `${EXAM_HISTORY.reading} ${row.reading}`, `${EXAM_HISTORY.writing} ${row.writing}`, row.total, row.status].join(', ');

/** Only when it is true of every attempt of the learner: all on this page, one level, one threshold, one maximum. */
export function examHistoryPassNote(items: readonly ExamHistoryItem[], total: number): string | null {
  const first = items[0];
  if (!first || items.length !== total || first.passScore === null) return null;
  const maxScores = new Set(items.flatMap((item) => (item.maxScore === null ? [] : [item.maxScore])));
  if (maxScores.size !== 1 || items.some((item) => item.levelCode !== first.levelCode || item.passScore !== first.passScore)) return null;
  return `Điểm đạt ${levelLabel(first.levelCode)} là từ ${first.passScore}/${[...maxScores][0]}.`;
}
