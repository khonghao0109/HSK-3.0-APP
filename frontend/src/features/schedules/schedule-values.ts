import type { AdminBadgeTone } from '@/features/admin-shell/admin-labels';
import { FORBIDDEN_MESSAGE } from '@/features/content/content-values';

/**
 * M5.4 — hẹn giờ xuất bản (api.md A.8h). Module thuần, không kéo Zod
 * (client-bundle-guard); Zod ở schedules-contract.ts. Không có mockup (Q461):
 * mọi câu chữ ở đây tự viết theo khuôn các màn admin.
 */

export const SCHEDULE_ENTITY_TYPES = [
  'lesson',
  'topic',
  'lesson_exercise',
  'question',
  'story',
  'word',
  'test',
] as const;
export type ScheduleEntityType = (typeof SCHEDULE_ENTITY_TYPES)[number];

export const SCHEDULE_STATUSES = [
  'pending',
  'done',
  'failed',
  'cancelled',
] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export type ScheduleRow = {
  id: number;
  entityType: ScheduleEntityType;
  entityId: number;
  revisionId: number | null;
  publishAt: string;
  status: ScheduleStatus;
  requestedById: number;
  lastError: { status: number; code: string | null; message: string } | null;
  attempts: number;
  updatedAt: string;
};

export type ScheduleQuery = {
  entityType?: ScheduleEntityType;
  entityId?: number;
  status?: ScheduleStatus;
};

export const SCHEDULE_TEXT = {
  heading: 'Lịch xuất bản',
  intro: 'Các nội dung được hẹn giờ xuất bản tự động.',
  filterForm: 'Lọc lịch xuất bản',
  filterLabel: 'Trạng thái',
  filterAll: 'Tất cả trạng thái',
  filter: 'Lọc',
  clearFilter: 'Xoá lọc',
  listCaption: 'Danh sách lịch xuất bản',
  listEmpty: 'Chưa có lịch xuất bản nào.',
  listLimit:
    'Hiển thị tối đa 200 lịch: lịch đang chờ trước, sau đó lịch đã kết thúc gần nhất.',
  columnType: 'Loại nội dung',
  columnEntity: 'Mã nội dung',
  columnPublishAt: 'Giờ xuất bản',
  columnStatus: 'Trạng thái',
  columnRequester: 'Người hẹn',
  columnError: 'Lỗi',
  columnActions: 'Thao tác',
  schedule: 'Hẹn giờ xuất bản',
  reschedule: 'Đổi giờ',
  cancel: 'Huỷ hẹn giờ',
  cancelShort: 'Huỷ',
  pendingAt: 'Sẽ xuất bản lúc',
  dialogCreateTitle: 'Hẹn giờ xuất bản',
  dialogRescheduleTitle: 'Đổi giờ xuất bản',
  dialogHelp:
    'Giờ Việt Nam (UTC+7). Nội dung tự xuất bản bản sửa đã duyệt vào giờ đã chọn.',
  fieldLabel: 'Ngày giờ xuất bản',
  save: 'Lưu lịch',
  saving: 'Đang lưu…',
  close: 'Đóng',
  cancelTitle: 'Huỷ hẹn giờ xuất bản?',
  cancelHelp: 'Nội dung sẽ không tự xuất bản. Bạn có thể hẹn giờ lại sau.',
  cancelConfirm: 'Xác nhận huỷ',
  cancelling: 'Đang huỷ…',
  failedPrefix: 'Lần hẹn giờ gần nhất không xuất bản được:',
  requiredTime: 'Vui lòng chọn ngày giờ xuất bản.',
} as const;

const STATUS_LABEL: Record<ScheduleStatus, string> = {
  pending: 'Chờ',
  done: 'Đã xuất bản',
  failed: 'Lỗi',
  cancelled: 'Đã huỷ',
};
const STATUS_TONE: Record<ScheduleStatus, AdminBadgeTone> = {
  pending: 'info',
  done: 'ok',
  failed: 'danger',
  cancelled: 'muted',
};
export const scheduleStatusLabel = (status: ScheduleStatus) =>
  STATUS_LABEL[status];
export const scheduleStatusTone = (status: ScheduleStatus) =>
  STATUS_TONE[status];

const TYPE_LABEL: Record<ScheduleEntityType, string> = {
  lesson: 'Bài học',
  topic: 'Chủ đề',
  lesson_exercise: 'Bài tập',
  question: 'Câu hỏi',
  story: 'Truyện',
  word: 'Từ vựng',
  test: 'Đề thi',
};
export const scheduleTypeLabel = (type: ScheduleEntityType) => TYPE_LABEL[type];

/** Trang sửa admin đã có cho từng loại nội dung. */
export function scheduleEntityHref(
  type: ScheduleEntityType,
  id: number,
): string {
  const base: Record<ScheduleEntityType, string> = {
    lesson: '/admin/content/lessons',
    topic: '/admin/content/topics',
    lesson_exercise: '/admin/exercises',
    question: '/admin/questions',
    story: '/admin/content/stories',
    word: '/admin/words',
    test: '/admin/tests',
  };
  return `${base[type]}/${id}`;
}

export function parseScheduleStatus(
  value: unknown,
): ScheduleStatus | undefined {
  return SCHEDULE_STATUSES.find((status) => status === value);
}

// Asia/Ho_Chi_Minh cố định UTC+7, không có giờ mùa hè (Q95).
const VN_OFFSET_MS = 7 * 3_600_000;
const MINUTE_MS = 60_000;
const MAX_AHEAD_MS = 366 * 24 * 3_600_000;

/** `YYYY-MM-DDTHH:mm` của input datetime-local (giờ VN) → ISO UTC; sai → null. */
export function vnLocalToUtcIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u.exec(value);
  if (!match) return null;
  // Regex bắt đủ 5 nhóm; mặc định 0 chỉ để thoả kiểu.
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = match
    .slice(1)
    .map(Number);
  const local = new Date(Date.UTC(year, month - 1, day, hour, minute));
  // Date.UTC tự tràn (31/02 → 03/03): tràn là ngày không có thật.
  if (
    local.getUTCFullYear() !== year ||
    local.getUTCMonth() !== month - 1 ||
    local.getUTCDate() !== day ||
    local.getUTCHours() !== hour ||
    local.getUTCMinutes() !== minute
  ) {
    return null;
  }
  return new Date(local.getTime() - VN_OFFSET_MS).toISOString();
}

/** ISO UTC → giá trị input datetime-local theo giờ VN. */
export function utcIsoToVnLocal(iso: string): string {
  return new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString().slice(0, 16);
}

/** Cùng khoảng backend kiểm (1 phút..366 ngày); null là hợp lệ. */
export function publishAtRangeError(iso: string, now: number): string | null {
  const ahead = Date.parse(iso) - now;
  if (ahead < MINUTE_MS) {
    return 'Giờ xuất bản phải sau hiện tại ít nhất 1 phút.';
  }
  if (ahead > MAX_AHEAD_MS) {
    return 'Giờ xuất bản không được quá 366 ngày kể từ bây giờ.';
  }
  return null;
}

/** Lỗi khi tạo/đổi giờ/huỷ (409/400 của A.8h) → câu tiếng Việt. */
export function scheduleActionError(status: number, code?: string): string {
  switch (code) {
    case 'PUBLISH_AT_OUT_OF_RANGE':
      return 'Giờ xuất bản phải trong khoảng 1 phút đến 366 ngày kể từ bây giờ.';
    case 'SCHEDULE_ALREADY_PENDING':
      return 'Nội dung này đã có lịch xuất bản đang chờ. Hãy tải lại trang.';
    case 'SCHEDULE_NOT_PENDING':
      return 'Lịch này không còn ở trạng thái chờ. Hãy tải lại trang.';
    case 'REVISION_NOT_LATEST':
      return 'Đã có bản sửa mới hơn. Hãy duyệt bản sửa mới nhất rồi hẹn giờ lại.';
    case 'REVIEW_NOT_APPROVED':
      return 'Bản sửa mới nhất chưa được duyệt.';
    case 'TEST_CONCURRENT_UPDATE':
      return 'Đề thi vừa thay đổi. Hãy tải lại trang rồi hẹn giờ lại.';
  }
  if (status === 403) return FORBIDDEN_MESSAGE;
  if (status === 404) return 'Không tìm thấy nội dung hoặc lịch xuất bản.';
  return 'Thao tác tạm thời không khả dụng. Hãy thử lại.';
}

/** `lastError` của lịch `failed` → câu tiếng Việt ngắn. */
export function scheduleFailureReason(
  lastError: ScheduleRow['lastError'],
): string {
  if (!lastError) return 'Không rõ lỗi.';
  if (lastError.status === 401)
    return 'Người hẹn giờ không còn quyền xuất bản.';
  switch (lastError.code) {
    case 'REVISION_NOT_LATEST':
      return 'Nội dung đã có bản sửa mới hơn sau khi hẹn giờ.';
    case 'REVIEW_NOT_APPROVED':
      return 'Bản sửa được hẹn chưa được duyệt.';
    case 'TEST_CONCURRENT_UPDATE':
      return 'Đề thi đã thay đổi sau khi hẹn giờ.';
    case 'SCHEDULE_PUBLISH_ERROR':
      return 'Hệ thống không xuất bản được sau nhiều lần thử.';
  }
  return `Không xuất bản được (mã ${lastError.code ?? lastError.status}).`;
}

/** Lịch `pending` và lịch `failed` gần nhất (nếu là lịch kết thúc mới nhất). */
export function scheduleSummary(rows: ScheduleRow[]): {
  pending: ScheduleRow | null;
  failed: ScheduleRow | null;
} {
  const pending = rows.find((row) => row.status === 'pending') ?? null;
  const latestClosed = rows
    .filter((row) => row.status !== 'pending')
    .reduce<ScheduleRow | null>(
      (latest, row) =>
        latest === null || row.updatedAt > latest.updatedAt ? row : latest,
      null,
    );
  return {
    pending,
    failed:
      pending === null && latestClosed?.status === 'failed'
        ? latestClosed
        : null,
  };
}
