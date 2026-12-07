/** Pure rules and copy of the exam result (web exam-result-model.ts and the result page), M7.7c Pha E. */
import { vietnamDate } from '../learn/format';
import { formatSpan } from './exam-list-model';

export const EXAM_RESULT = {
  title: 'Kết quả bài thi',
  back: 'Quay lại giới thiệu đề',
  timedOut: 'Hết giờ · tự nộp',
  skills: 'Kết quả theo kỹ năng',
  skillsNote: 'Điểm kỹ năng là tổng điểm các phần của kỹ năng đó; mỗi phần tối đa 100 điểm.',
  weakAreas: 'Điểm yếu cần cải thiện',
  noWeakAreas: 'Chưa đủ dữ liệu để xác định điểm yếu.',
  retake: 'Làm lại đề này',
  /** Q14: a mock exam never grants XP or a badge. */
  noXp: 'Kết quả thi thử không cộng XP hay huy hiệu.',
  closedTitle: 'Không có kết quả',
  closedText: 'Bài thi đã bị huỷ, không có kết quả.',
  toIntro: 'Về màn giới thiệu đề',
  unavailableTitle: 'Chưa tải được kết quả',
  unavailableText: 'Vui lòng thử lại sau ít phút.',
  retry: 'Thử lại',
  missingTitle: 'Không tìm thấy bài thi',
  missingText: 'Bài thi này không tồn tại hoặc không thuộc tài khoản của bạn.',
  toHome: 'Về trang học',
} as const;

/** Q168: the exam date is the day it was handed in, in Vietnam time. */
export function formatExamDate(submittedAt: string): string {
  const { day, month, year } = vietnamDate(new Date(submittedAt));
  return `${day}/${month}/${year}`;
}

/** Q168: `submittedAt` minus `startedAt`; an invalid or negative pair reads 00:00. */
export const formatExamDuration = (startedAt: string, submittedAt: string) => formatSpan(Math.round((Date.parse(submittedAt) - Date.parse(startedAt)) / 1000));

/** Q165; `null`: the test has no pass score. */
export function passHeadline(passed: boolean | null): string {
  if (passed === null) return 'Đề này chưa đặt điểm đạt';
  return passed ? 'Đạt' : 'Bạn chưa đạt';
}

export function passBadgeLabel(passed: boolean | null): 'Đạt' | 'Chưa đạt' | null {
  if (passed === null) return null;
  return passed ? 'Đạt' : 'Chưa đạt';
}

export const weakAreaLevelLabel = (level: 'weak' | 'medium') => (level === 'weak' ? 'Yếu' : 'Trung bình');
