/** Copy and rules of "Báo lỗi nội dung" (Q519): the words of the web (frontend features/content-report/report-values.ts). */
import type { ReportCategory, ReportStatus, ReportTargetType } from '../api/content-report-contract';
import { ApiError } from '../auth/session';

/** Copy of the backend table (`x-categories-by-target` in openapi.json); report-model.test.js compares them. */
export const CATEGORIES_BY_TARGET: Record<Exclude<ReportTargetType, 'question'>, readonly ReportCategory[]> = {
  word: ['wrong_meaning', 'wrong_pinyin', 'audio_problem', 'inappropriate', 'copyright', 'other'],
  lesson: ['wrong_meaning', 'wrong_pinyin', 'audio_problem', 'wrong_answer', 'inappropriate', 'copyright', 'other'],
  video: ['audio_problem', 'inappropriate', 'copyright', 'other'],
};

/** No question: the exam review of the app has no report button (TL 15/12). */
export type ReportTarget = { targetType: keyof typeof CATEGORIES_BY_TARGET; targetId: number };

export const CATEGORY_LABEL: Record<ReportCategory, string> = {
  wrong_meaning: 'Sai nghĩa / dịch sai',
  wrong_pinyin: 'Sai pinyin / thanh điệu',
  audio_problem: 'Âm thanh lỗi',
  wrong_answer: 'Đáp án sai',
  inappropriate: 'Nội dung không phù hợp',
  copyright: 'Vi phạm bản quyền',
  other: 'Lỗi khác',
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  new: 'Đã nhận',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  rejected: 'Không phải lỗi',
};

export const REPORT_TEXT_MAX = 1000;
export const REPORTS_LIMIT = 10;

export const REPORT = {
  button: 'Báo lỗi nội dung',
  target: 'Nội dung bị lỗi',
  category: 'Loại lỗi',
  description: 'Mô tả (không bắt buộc)',
  descriptionRequired: 'Mô tả',
  descriptionMissing: 'Hãy mô tả lỗi bạn gặp.',
  placeholder: 'Ví dụ: nghĩa đúng phải là "mượn"',
  submit: 'Gửi báo lỗi',
  cancel: 'Huỷ',
  sent: 'Đã gửi báo lỗi. Chúng tôi sẽ phản hồi trong 2 ngày làm việc.',
  already: 'Bạn đã báo lỗi này rồi và chúng tôi đang xử lý.',
  limit: 'Bạn đã gửi 10 báo lỗi hôm nay. Hãy gửi tiếp vào ngày mai.',
  failed: 'Chưa gửi được. Nội dung bạn viết vẫn còn, hãy thử lại.',
  gone: 'Nội dung này không còn nữa nên không báo lỗi được.',
} as const;

export const MY_REPORTS = {
  title: 'Yêu cầu hỗ trợ của bạn',
  empty: 'Bạn chưa gửi báo lỗi nào.',
  more: 'Xem thêm',
  moreFailed: 'Chưa tải thêm được. Hãy thử lại.',
  yourText: 'Bạn viết',
  reply: 'Trả lời',
  appealReply: 'Trả lời khiếu nại',
  disagree: 'Không đồng ý với kết quả?',
  appeal: 'Gửi khiếu nại',
  reason: 'Lý do khiếu nại',
  reasonMissing: 'Hãy nêu lý do khiếu nại.',
  appealSent: 'Đã gửi khiếu nại. Chúng tôi sẽ xem lại trong 5 ngày làm việc.',
  expired: 'Đã quá 30 ngày nên không gửi khiếu nại được nữa.',
  alreadyAppealed: 'Bạn đã khiếu nại báo lỗi này rồi.',
} as const;

/** `null` on 401: the session screen takes over. */
export function reportError(error: unknown): string | null {
  if (!(error instanceof ApiError)) return REPORT.failed;
  if (error.status === 401) return null;
  if (error.code === 'CONTENT_REPORT_DAILY_LIMIT') return REPORT.limit;
  if (error.code === 'CONTENT_REPORT_APPEAL_EXPIRED') return MY_REPORTS.expired;
  if (error.code === 'CONTENT_REPORT_ALREADY_APPEALED') return MY_REPORTS.alreadyAppealed;
  return error.status === 404 ? REPORT.gone : REPORT.failed;
}

/** "15/12/2026 10:30" in Viet Nam (+07:00, no daylight saving), without Intl: Hermes has no full time-zone data. */
export function reportWhen(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const [day, clock] = new Date(time + 7 * 3_600_000).toISOString().split('T') as [string, string];
  return `${day.split('-').reverse().join('/')} ${clock.slice(0, 5)}`;
}
