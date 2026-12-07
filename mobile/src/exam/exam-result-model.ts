/** Pure rules and copy of the exam result (web exam-result-model.ts and the result page), M7.7c Pha E; review parts Pha F. */
import type { ExamReviewQuestion } from '../api/exam-contract';
import { vietnamDate } from '../learn/format';
import { formatSpan } from './exam-list-model';
import { correctAnswerText, learnerAnswerText, REVIEW_STATUS_LABELS } from './exam-review-model';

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
  history: 'Lịch sử thi',
  byType: 'Kết quả theo dạng câu',
  explanations: 'Giải thích chi tiết',
  viewAll: 'Xem tất cả',
  review: 'Xem lại bài',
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

const QUESTION_TYPE_LABELS: Partial<Record<ExamReviewQuestion['type'], string>> = {
  mcq: 'Trắc nghiệm',
  true_false: 'Đúng/Sai',
  fill_blank: 'Điền chỗ trống',
  arrange_sentence: 'Sắp xếp câu',
};

/** Q220, Q237: right answers out of all questions per graded type, in first-appearance order; an unanswered question counts in the total. */
export function questionTypeBreakdown(questions: readonly ExamReviewQuestion[]) {
  const rows = new Map<string, { label: string; correct: number; total: number }>();
  for (const question of questions) {
    const label = QUESTION_TYPE_LABELS[question.type];
    if (!label) continue;
    const row = rows.get(label) ?? { label, correct: 0, total: 0 };
    rows.set(label, { label, correct: row.correct + (question.isCorrect ? 1 : 0), total: row.total + 1 });
  }
  return [...rows.values()];
}

/** Q219: the one line of the preview of a wrong question. */
export function wrongPreviewLine(question: ExamReviewQuestion): string {
  const correct = correctAnswerText(question);
  return `Bạn chọn: ${learnerAnswerText(question) || REVIEW_STATUS_LABELS.blank}${correct ? ` · Đáp án đúng: ${correct}` : ''}`;
}
