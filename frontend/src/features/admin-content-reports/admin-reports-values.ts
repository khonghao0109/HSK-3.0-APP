import { adminDateTime } from '@/features/admin-shell/admin-labels';
import {
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  REPORT_TEXT_MAX,
  type ReportCategory,
  type ReportStatus,
  type ReportTargetType,
} from '@/features/content-report/report-values';

/** M5.6, M5.7 (Q519): admin side. No Zod: client components import this. */
export const REPORT_OUTCOMES = [
  'fixed',
  'not_an_error',
  'duplicate',
  'cannot_reproduce',
  'removed',
] as const;
export type ReportOutcome = (typeof REPORT_OUTCOMES)[number];

export const OUTCOME_LABEL: Record<ReportOutcome, string> = {
  fixed: 'Đã sửa',
  removed: 'Đã gỡ nội dung',
  duplicate: 'Trùng báo lỗi khác',
  not_an_error: 'Không phải lỗi',
  cannot_reproduce: 'Không tìm thấy lỗi',
};
/** api.md A.16, "Trạng thái". */
export const OUTCOMES_OF = {
  resolved: ['fixed', 'removed', 'duplicate'],
  rejected: ['not_an_error', 'cannot_reproduce'],
} as const satisfies Record<string, readonly ReportOutcome[]>;

export const ADMIN_STATUS_LABEL: Record<ReportStatus, string> = {
  new: 'Mới',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  rejected: 'Từ chối',
};
export const TARGET_LABEL: Record<ReportTargetType, string> = {
  word: 'Từ vựng',
  lesson: 'Bài học',
  question: 'Câu hỏi',
  video: 'Video',
};

export type AdminReportRow = {
  kind: 'report' | 'appeal';
  reportId: number;
  targetType: ReportTargetType;
  targetId: number;
  targetLabel: string;
  category: ReportCategory;
  priority: 'high' | 'normal';
  status: ReportStatus;
  reporterCount: number;
  createdAt: string;
  dueAt: string | null;
  overdue: boolean;
};

type Progress = {
  status: ReportStatus;
  outcome: ReportOutcome | null;
  reply: string | null;
  createdAt: string;
  closedAt: string | null;
  handledBy: { id: number; name: string | null } | null;
  firstResponseDueAt: string;
  resolveDueAt: string;
  overdue: boolean;
};
export type AdminReportAppeal = Progress & {
  reason: string | null;
  sameReviewer: boolean | null;
};
export type AdminReportItem = Progress & {
  id: number;
  description: string | null;
  contentVersion: number;
  appeal: AdminReportAppeal | null;
};
export type AdminReportDetail = Pick<
  AdminReportRow,
  | 'targetType'
  | 'targetId'
  | 'targetLabel'
  | 'category'
  | 'priority'
  | 'reporterCount'
> & { reports: AdminReportItem[] };

/**
 * A deadline is the first late instant, 00:00 in Viet Nam: shown as the day it
 * ends with, because "30/12 00:00" reads as one day too many.
 */
export function deadlineLabel(iso: string | null): string {
  if (iso === null) return '—';
  return `Hết ${adminDateTime(new Date(Date.parse(iso) - 1).toISOString()).slice(0, 10)}`;
}

/** The CMS page of the reported content. */
export function contentHref(
  targetType: ReportTargetType,
  targetId: number,
): string {
  const base = {
    word: '/admin/words',
    lesson: '/admin/content/lessons',
    question: '/admin/questions',
    video: '/admin/videos',
  }[targetType];
  return `${base}/${String(targetId)}`;
}

export const REPORTS_PAGE_LIMIT = 20;
export type AdminReportsQuery = {
  page: number;
  status?: ReportStatus;
  category?: ReportCategory;
  overdue: boolean;
};
type SearchInput = Record<string, string | string[] | undefined>;

/** A bad value is dropped, never sent on. */
export function parseReportsQuery(input: SearchInput): AdminReportsQuery {
  const page = typeof input.page === 'string' ? input.page : '';
  return {
    page: /^[1-9]\d{0,5}$/u.test(page) ? Number(page) : 1,
    status: REPORT_STATUSES.find((value) => value === input.status),
    category: REPORT_CATEGORIES.find((value) => value === input.category),
    overdue: input.overdue === 'true',
  };
}

export function serializeReportsQuery(
  query: AdminReportsQuery,
): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page) });
  if (query.status) params.set('status', query.status);
  if (query.category) params.set('category', query.category);
  if (query.overdue) params.set('overdue', 'true');
  return params;
}

export type ReportAction = 'in_progress' | 'resolved' | 'rejected';
export type ReportTransition = {
  status: ReportAction;
  outcome?: ReportOutcome;
  reply?: string;
};

/** The BFF's check of a body; the backend has the last word. */
export function parseTransition(body: unknown): ReportTransition | null {
  if (typeof body !== 'object' || body === null) return null;
  const { status, outcome, reply } = body as Record<string, unknown>;
  if (status === 'in_progress') {
    return outcome === undefined && reply === undefined ? { status } : null;
  }
  if (status !== 'resolved' && status !== 'rejected') return null;
  const known = OUTCOMES_OF[status].find((value) => value === outcome);
  if (known === undefined) return null;
  if (reply === undefined) {
    return status === 'resolved' ? { status, outcome: known } : null;
  }
  if (typeof reply !== 'string') return null;
  const text = reply.trim();
  return text.length === 0 || text.length > REPORT_TEXT_MAX
    ? null
    : { status, outcome: known, reply: text };
}

export const ADMIN_REPORTS_COPY = {
  heading: 'Báo lỗi nội dung từ người học',
  intro:
    'Mỗi dòng là một nội dung và một loại lỗi, kèm số người báo. Hạn tính theo ngày làm việc, chưa trừ ngày lễ.',
  empty: 'Không có báo lỗi nào khớp bộ lọc.',
  openOnly: 'Đang mở',
  claim: 'Nhận xử lý',
  resolve: 'Giải quyết',
  reject: 'Từ chối',
  openContent: 'Mở nội dung',
  overdue: 'Quá hạn',
  outcome: 'Kết quả',
  reply: 'Trả lời người học',
  rejectHint: 'Ghi lý do để người học hiểu vì sao đây không phải lỗi.',
  replyMissing: 'Hãy ghi câu trả lời cho người học.',
  conflict:
    'Báo lỗi này vừa được người khác xử lý. Tải lại trang để xem trạng thái mới.',
  failed: 'Chưa lưu được. Nội dung bạn viết vẫn còn, hãy thử lại.',
  sameReviewer: 'Người xem lại cũng là người đã xử lý lần đầu.',
  youReviewed: 'Bạn là người đã xử lý báo lỗi này lần đầu.',
} as const;
