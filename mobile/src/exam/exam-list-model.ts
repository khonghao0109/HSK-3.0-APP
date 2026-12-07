/**
 * Pure rules and copy of the exam list and intro (web learn/exam/page.tsx, [testId]/page.tsx,
 * exam-labels.ts, exam-start-button.tsx), M7.7c Pha E.
 */
import type { ExamSkill, ExamTestIntro, ExamTestListItem } from '../api/exam-contract';
import type { IconName } from '../ui/icon';
import { EXAM_SKILL_LABELS } from './exam-model';

export type ExamSort = 'newest' | 'oldest' | 'score';
export const EXAM_SORTS: readonly ExamSort[] = ['newest', 'oldest', 'score'];
export const EXAM_SORT_LABELS: Record<ExamSort, string> = { newest: 'Mới nhất', oldest: 'Cũ nhất', score: 'Điểm cao' };

/** Q210: the chip order of the web (Nghe · Đọc · Viết · Nói). */
const SKILL_ORDER: readonly ExamSkill[] = ['listening', 'reading', 'writing', 'speaking'];
// The mobile sprite has no headphones: the result page of the web uses the speaker for Nghe too.
export const EXAM_SKILL_ICONS: Record<ExamSkill, IconName> = { listening: 'volume', reading: 'book-open', writing: 'pen-line', speaking: 'mic' };

type Status = ExamTestListItem['status'];
export const EXAM_STATUS_LABELS: Record<Status, string> = { not_started: 'Chưa làm', in_progress: 'Đang làm', done: 'Đã làm' };
export const EXAM_STATUS_HINTS: Record<Status, string | null> = { not_started: 'Bắt đầu thi', in_progress: 'Làm tiếp', done: null };
export const EXAM_STATUS_ICONS: Record<Status, IconName> = { not_started: 'file-text', in_progress: 'clock', done: 'check-circle' };

export const EXAM_LIST = {
  title: 'Thi thử',
  back: 'Quay lại Trang chủ',
  trophy: 'Thành tích thi thử',
  heading: 'Danh sách đề thi',
  history: 'Lịch sử thi',
  level: 'Chọn cấp độ HSK',
  skill: 'Chọn kỹ năng',
  allSkills: 'Tất cả',
  sort: 'Sắp xếp:',
  noScore: 'Chưa có điểm',
  noScoreHistory: 'Chưa có điểm thi thử',
  emptyTitle: 'Chưa có đề ở cấp này',
  emptyText: 'Cấp đã chọn chưa có bộ đề đã xuất bản. Chọn cấp khác hoặc quay lại sau.',
  emptyAction: 'Xem tất cả đề',
  errorTitle: 'Chưa tải được danh sách đề',
  errorText: 'Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.',
  retry: 'Thử lại',
  pager: 'Phân trang danh sách đề',
  previous: 'Trang trước',
  next: 'Trang sau',
} as const;

export const EXAM_INTRO = {
  title: 'Giới thiệu đề',
  back: 'Quay lại',
  structure: 'Cấu trúc đề',
  total: 'Tổng cộng',
  rulesTitle: 'Quy định khi thi',
  rules: [
    'Bài làm được lưu tự động sau mỗi câu.',
    'Hết giờ hệ thống tự nộp bài, kể cả khi bạn chưa làm hết câu.',
    'Kết quả và giải thích chi tiết có sau khi nộp bài.',
  ],
  resumeTitle: 'Bài đang làm',
  resume: 'Làm tiếp',
  start: 'Bắt đầu thi',
  startFailed: 'Chưa bắt đầu được bài thi. Vui lòng thử lại.',
  rateLimited: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
  unavailable: 'Đề thi tạm thời không làm được. Vui lòng thử lại sau.',
  missingTitle: 'Không tìm thấy đề thi',
  missingText: 'Đề thi này không tồn tại hoặc chưa mở.',
  toList: 'Về danh sách đề',
} as const;

/** C16: the level of the learner's goal when it is published, else the first level, else HSK1. */
export function defaultLevelCode(levelCodes: readonly string[], goalLevelCode: string | null): string {
  if (goalLevelCode !== null && levelCodes.includes(goalLevelCode)) return goalLevelCode;
  return levelCodes[0] ?? 'HSK1';
}

/** Q210: the skills at least one test of the level carries. */
export const availableSkills = (items: readonly ExamTestListItem[]) => SKILL_ORDER.filter((skill) => items.some((item) => item.skills.includes(skill)));

export const skillsLabel = (item: ExamTestListItem) => (item.skills.length > 0 ? item.skills.map((skill) => EXAM_SKILL_LABELS[skill]).join(', ') : 'Đề tổng hợp');

/**
 * Q212: a live attempt opens the room and a finished one the result, even without a result yet (that
 * read grades lazily, Q214); only a test never taken opens the intro.
 */
export function cardTarget(item: ExamTestListItem): { screen: 'room' | 'result' | 'intro'; id: number } {
  if (item.status === 'in_progress' && item.activeAttempt !== null) return { screen: 'room', id: item.activeAttempt.attemptId };
  if (item.status === 'done' && item.latestAttempt !== null) return { screen: 'result', id: item.latestAttempt.attemptId };
  return { screen: 'intro', id: item.testId };
}

export function cardLabel(item: ExamTestListItem): string {
  const parts = [item.title, skillsLabel(item), `${item.questionCount} câu`, `${item.duration} phút`, EXAM_STATUS_LABELS[item.status]];
  if (item.latestAttempt?.resultAvailable) parts.push(`${item.latestAttempt.score} trên ${item.latestAttempt.maxScore} điểm`);
  return parts.join(', ');
}

/** Q226: the best finished score among the tests of the level. */
export function bestScoreToast(items: readonly ExamTestListItem[]): string {
  let best: { score: number; maxScore: number | null; title: string } | null = null;
  for (const { latestAttempt, title } of items) {
    if (!latestAttempt?.resultAvailable || latestAttempt.score === null) continue;
    if (best === null || latestAttempt.score > best.score) best = { score: latestAttempt.score, maxScore: latestAttempt.maxScore, title };
  }
  if (best === null) return EXAM_LIST.noScoreHistory;
  return `Điểm cao nhất: ${best.maxScore === null ? best.score : `${best.score}/${best.maxScore}`} — ${best.title}`;
}

/** `mm:ss`, and `h:mm:ss` from one hour (Q168). */
export function formatSpan(totalSeconds: number): string {
  const total = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const two = (value: number) => String(value).padStart(2, '0');
  const tail = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return total >= 3600 ? `${Math.floor(total / 3600)}:${tail}` : tail;
}

/**
 * The line of the resume card; `at` is the server time of the intro reply. What is left is shown as
 * the web does (`expiresAt` minus the time of the request, not ticking), and both ends of that are
 * server times: the device clock is not asked.
 */
export function resumeLine(active: ExamTestIntro['activeAttempt'], at: string): string | null {
  if (active === null) return null;
  return `Đã làm ${active.answeredCount}/${active.questionCount} câu · còn ${formatSpan((Date.parse(active.expiresAt) - Date.parse(at)) / 1000)}`;
}
