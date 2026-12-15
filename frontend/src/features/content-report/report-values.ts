/**
 * M5.6, M5.7 (Q519): what a learner sees and sends. No Zod: the dialog and the
 * profile list import this file (frontend/AGENTS.md). Copy: approved draft §7.
 */
export const REPORT_CATEGORIES = [
  'wrong_meaning',
  'wrong_pinyin',
  'audio_problem',
  'wrong_answer',
  'inappropriate',
  'copyright',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_TARGET_TYPES = [
  'word',
  'lesson',
  'question',
  'video',
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

/**
 * Copy of the backend table (`x-categories-by-target` in openapi.json):
 * report-values.spec.ts fails when the two differ.
 */
export const CATEGORIES_BY_TARGET: Record<
  ReportTargetType,
  readonly ReportCategory[]
> = {
  word: [
    'wrong_meaning',
    'wrong_pinyin',
    'audio_problem',
    'inappropriate',
    'copyright',
    'other',
  ],
  lesson: REPORT_CATEGORIES,
  question: [
    'wrong_meaning',
    'audio_problem',
    'wrong_answer',
    'inappropriate',
    'copyright',
    'other',
  ],
  video: ['audio_problem', 'inappropriate', 'copyright', 'other'],
};

export const REPORT_CATEGORY_LABEL: Record<ReportCategory, string> = {
  wrong_meaning: 'Sai nghĩa / dịch sai',
  wrong_pinyin: 'Sai pinyin / thanh điệu',
  audio_problem: 'Âm thanh lỗi',
  wrong_answer: 'Đáp án sai',
  inappropriate: 'Nội dung không phù hợp',
  copyright: 'Vi phạm bản quyền',
  other: 'Lỗi khác',
};

export const REPORT_STATUSES = [
  'new',
  'in_progress',
  'resolved',
  'rejected',
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** What the learner reads; `api.md` A.16 holds the same table. */
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  new: 'Đã nhận',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  rejected: 'Không phải lỗi',
};

export const REPORT_TEXT_MAX = 1_000;
export const MY_REPORTS_LIMIT = 10;

/** A question is named by its attempt and key: its id is never public. */
export type ReportTarget =
  | { targetType: 'word' | 'lesson' | 'video'; targetId: number }
  | { targetType: 'question'; attemptId: number; questionKey: string };

type Progress = {
  status: ReportStatus;
  reply: string | null;
  createdAt: string;
  closedAt: string | null;
};
export type MyReport = Progress & {
  id: number;
  targetLabel: string;
  category: ReportCategory;
  description: string | null;
  /** Last change of the report or of its appeal. */
  updatedAt: string;
  canAppeal: boolean;
  appeal: (Progress & { reason: string | null }) | null;
};
export type MyReportsPage = { items: MyReport[]; total: number };

/** Backend codes the BFF lets through, with their status. */
export const REPORT_CODES: ReadonlyMap<string, number> = new Map([
  ['CONTENT_REPORT_DAILY_LIMIT', 429],
  ['CONTENT_REPORT_ALREADY_APPEALED', 409],
  ['CONTENT_REPORT_APPEAL_EXPIRED', 409],
  ['CONTENT_REPORT_STATE_CONFLICT', 409],
]);

export const REPORT_COPY = {
  button: 'Báo lỗi nội dung',
  title: 'Báo lỗi nội dung',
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

export const MY_REPORTS_COPY = {
  title: 'Yêu cầu hỗ trợ của bạn',
  empty: 'Bạn chưa gửi báo lỗi nào.',
  more: 'Xem thêm',
  moreFailed: 'Chưa tải thêm được. Hãy thử lại.',
  reply: 'Trả lời',
  appealReply: 'Trả lời khiếu nại',
  yourText: 'Bạn viết',
  disagree: 'Không đồng ý với kết quả?',
  appeal: 'Gửi khiếu nại',
  reason: 'Lý do khiếu nại',
  reasonMissing: 'Hãy nêu lý do khiếu nại.',
  appealSent: 'Đã gửi khiếu nại. Chúng tôi sẽ xem lại trong 5 ngày làm việc.',
  expired: 'Đã quá 30 ngày nên không gửi khiếu nại được nữa.',
  alreadyAppealed: 'Bạn đã khiếu nại báo lỗi này rồi. Hãy tải lại trang.',
} as const;

const WHEN = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** "15/12/2026 10:30", as the mockup; the parts avoid the locale's order. */
export function reportWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const part = Object.fromEntries(
    WHEN.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`;
}

/** `error.code` of a BFF failure body. */
export async function failureCode(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch(() => null);
  return typeof body === 'object' && body !== null && 'error' in body
    ? (body as { error?: { code?: unknown } }).error?.code
    : undefined;
}
